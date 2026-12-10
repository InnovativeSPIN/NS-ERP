import 'dotenv/config';
import { sequelize } from '../config/db.js';
import initModels, { models } from '../models/index.js';
import { ATTENDANCE_WORKFLOW_MODELS } from '../models/AttendanceWorkflow.model.js';

const run = (sql, replacements = {}) => sequelize.query(sql, { replacements }).then(([r]) => r);
const hasColumn = async (table, column) => (await run(
  'SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = :table AND column_name = :column',
  { table, column }
)).length > 0;

try {
  await sequelize.authenticate();
  initModels();

  if (!(await hasColumn('student_profile', 'lab_group'))) {
    await run('ALTER TABLE `student_profile` ADD COLUMN `lab_group` VARCHAR(10) NULL AFTER `classId`');
    console.log('Added student_profile.lab_group');
  }

  if (!(await hasColumn('student_attendance', 'approval_status'))) {
    await run("ALTER TABLE `student_attendance` ADD COLUMN `approval_status` ENUM('draft','submitted','approved','correction_requested','rejected') NOT NULL DEFAULT 'submitted'");
    console.log('Added student_attendance.approval_status');
  }
  if (!(await hasColumn('student_attendance', 'approved_by'))) {
    await run('ALTER TABLE `student_attendance` ADD COLUMN `approved_by` INT NULL');
    console.log('Added student_attendance.approved_by');
  }
  if (!(await hasColumn('student_attendance', 'approved_at'))) {
    await run('ALTER TABLE `student_attendance` ADD COLUMN `approved_at` DATETIME NULL');
    console.log('Added student_attendance.approved_at');
  }

  for (const name of ATTENDANCE_WORKFLOW_MODELS) {
    await models[name].sync();
  }
  console.log('Synced AttendanceWorkflow models');

  // Auto-split active students with NULL lab_group evenly into Lab Batch A and B per class
  const classes = await run("SELECT DISTINCT classId FROM student_profile WHERE classId IS NOT NULL AND lab_group IS NULL AND status = 'active'");
  for (const { classId } of classes) {
    const students = await run("SELECT id FROM student_profile WHERE classId = :classId AND status = 'active' ORDER BY rollNumber ASC", { classId });
    const half = Math.ceil(students.length / 2);
    for (let i = 0; i < students.length; i++) {
      const grp = i < half ? 'A' : 'B';
      await run('UPDATE student_profile SET lab_group = :grp WHERE id = :id AND lab_group IS NULL', { grp, id: students[i].id });
    }
  }

  // Pair consecutive lab slots in active timetables (if lab_pair_slot_id is null)
  const labSlots = await run("SELECT id, master_id, day, period_slot_id, subject_id, is_lab_session, session_type FROM timetable_master_slots WHERE is_lab_session = 1 OR session_type = 'lab' ORDER BY master_id, day, period_slot_id");
  const byGroup = new Map();
  for (const s of labSlots) {
    const key = `${s.master_id}_${s.day}_${s.subject_id}`;
    if (!byGroup.has(key)) byGroup.set(key, []);
    byGroup.get(key).push(s);
  }
  for (const group of byGroup.values()) {
    if (group.length >= 2) {
      for (let i = 0; i + 1 < group.length; i += 2) {
        const a = group[i];
        const b = group[i + 1];
        await run("UPDATE timetable_master_slots SET is_lab_session = 1, lab_group = COALESCE(lab_group, 'A'), lab_pair_slot_id = :bId WHERE id = :aId", { aId: a.id, bId: b.id });
        await run("UPDATE timetable_master_slots SET is_lab_session = 1, lab_group = COALESCE(lab_group, 'A'), lab_pair_slot_id = :aId WHERE id = :bId", { aId: a.id, bId: b.id });
      }
    }
  }

  console.log('Migration 106 completed cleanly!');
  process.exit(0);
} catch (err) {
  console.error('Migration 106 failed:', err);
  process.exit(1);
}
