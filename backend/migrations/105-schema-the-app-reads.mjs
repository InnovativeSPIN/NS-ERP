// Adds what the app queries but no model creates, and the leave balance triggers. Safe to run again:
// it only adds missing tables and columns, and replaces the view and the triggers.
//
// From the backend folder:   node migrations/105-schema-the-app-reads.mjs
//   new database:            after scripts/setup-local-db.js
//   existing database:       after migrations 103 and 104
// Run it again after any `sync({ alter: true })` (the setup script), which drops columns no model declares.
import 'dotenv/config';
import { sequelize } from '../config/db.js';

const run = async (sql, replacements = {}) => (await sequelize.query(sql, { replacements }))[0];

const hasColumn = async (table, column) => (await run(
  'SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = :table AND column_name = :column',
  { table, column })).length > 0;

const COLUMNS = [
  ['subjects', 'hours_per_week', "INT AS (IF(is_laboratory = 1 OR subject_category <> 'academic', 0, IF(credits >= 4, 6, 5))) VIRTUAL"],
  ['subjects', 'lab_hours_per_week', 'INT AS (IF(is_laboratory = 1, 3, 0)) VIRTUAL'],
  ['student_profile', 'Name', "VARCHAR(201) AS (CONCAT(firstName, ' ', lastName)) VIRTUAL"],
  ['student_profile', 'rollNo', 'VARCHAR(30) AS (rollNumber) VIRTUAL'],
  ['faculty_profiles', 'departmentId', 'INT AS (department_id) VIRTUAL'],
  // older databases only: new ones get this from the model
  ['timetables', 'year', 'VARCHAR(10) NULL'],
];

// the names the leave approval code looks up
const LEAVE_TYPES = ['Medical Leave', 'Casual Leave', 'Earned Leave', 'On Duty', 'Personal Leave', 'Maternity Leave', 'Compensatory Off', 'Comp-Off'];

// A missing balance row starts from the same allocations the balance screen shows by default.
const BALANCE_TRIGGER = `CREATE TRIGGER leave_balance_sync AFTER UPDATE ON leaves FOR EACH ROW
BEGIN
  IF NEW.applicantType = 'faculty' AND (NEW.status = 'approved') <> (OLD.status = 'approved')
     AND EXISTS (SELECT 1 FROM faculty_profiles WHERE faculty_id = NEW.applicantId) THEN
    IF NOT EXISTS (SELECT 1 FROM staff_leave_balance WHERE staff_id = NEW.applicantId AND leave_type = NEW.leaveType) THEN
      INSERT INTO staff_leave_balance (staff_id, leave_type, total_allowed, used_leaves, remaining_leaves)
      SELECT NEW.applicantId, NEW.leaveType, a.days, 0, a.days FROM (SELECT CASE NEW.leaveType
        WHEN 'Medical' THEN 10 WHEN 'Casual' THEN 12 WHEN 'Earned' THEN 15 WHEN 'On-Duty' THEN 10 WHEN 'Personal' THEN 5 ELSE 0 END AS days) a;
    END IF;
    UPDATE staff_leave_balance
    SET used_leaves = GREATEST(0, used_leaves + IF(NEW.status = 'approved', NEW.totalDays, -OLD.totalDays)),
        remaining_leaves = GREATEST(0, total_allowed - used_leaves)
    WHERE staff_id = NEW.applicantId AND leave_type = NEW.leaveType;
  END IF;
END`;

const DELETE_TRIGGER = `CREATE TRIGGER leave_balance_sync_delete AFTER DELETE ON leaves FOR EACH ROW
  UPDATE staff_leave_balance
  SET used_leaves = GREATEST(0, used_leaves - OLD.totalDays),
      remaining_leaves = GREATEST(0, total_allowed - used_leaves)
  WHERE OLD.applicantType = 'faculty' AND OLD.status = 'approved'
    AND staff_id = OLD.applicantId AND leave_type = OLD.leaveType`;

try {
  for (const [table, column, definition] of COLUMNS) {
    if (await hasColumn(table, column)) continue;
    await run(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    console.log(`added ${table}.${column}`);
  }

  await run('CREATE TABLE IF NOT EXISTS leave_types (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(60) NOT NULL UNIQUE)');
  await run('INSERT IGNORE INTO leave_types (name) VALUES ' + LEAVE_TYPES.map((_, i) => `(:t${i})`).join(', '),
    Object.fromEntries(LEAVE_TYPES.map((name, i) => [`t${i}`, name])));

  await run(`CREATE TABLE IF NOT EXISTS leave_balance_v2 (
    id INT AUTO_INCREMENT PRIMARY KEY,
    applicant_id INT NOT NULL,
    applicant_type VARCHAR(20) NOT NULL,
    academic_year VARCHAR(9) NOT NULL,
    leave_type_id INT NOT NULL,
    total_allocated DECIMAL(5,1) DEFAULT 0,
    total_used DECIMAL(5,1) DEFAULT 0,
    total_pending DECIMAL(5,1) DEFAULT 0
  )`);
  // the substitute-approval code names these too
  for (const [column, definition] of [
    ['total_remaining', 'DECIMAL(5,1) DEFAULT 0'],
    ['updated_at', 'DATETIME NULL'],
    ['faculty_id', "INT AS (IF(applicant_type = 'faculty', applicant_id, NULL)) VIRTUAL"],
  ]) {
    if (await hasColumn('leave_balance_v2', column)) continue;
    await run(`ALTER TABLE leave_balance_v2 ADD COLUMN ${column} ${definition}`);
    console.log(`added leave_balance_v2.${column}`);
  }

  await run(`CREATE OR REPLACE VIEW v_faculty_timetable AS
    SELECT s.faculty_id, c.name AS class_name, m.semester, sub.subject_code, sub.subject_name,
      IF(s.session_type = 'theory', 'lecture', s.session_type) AS session_type, m.batch
    FROM timetable_master_slots s
    JOIN timetable_master m ON m.id = s.master_id AND m.status = 'active'
    JOIN classes c ON c.id = m.class_id
    JOIN subjects sub ON sub.id = s.subject_id`);

  // Approvals change `leaves`, while the balance screen reads `staff_leave_balance`.
  await run('DROP TRIGGER IF EXISTS leave_balance_sync');
  await run('DROP TRIGGER IF EXISTS leave_balance_sync_delete');
  // without its table the trigger would make every approval fail
  if (await hasColumn('staff_leave_balance', 'used_leaves')) {
    await sequelize.query(BALANCE_TRIGGER);
    await sequelize.query(DELETE_TRIGGER);
  } else console.log('skipped leave balance triggers: no staff_leave_balance table');

  console.log('105: done');
  process.exit(0);
} catch (error) {
  console.error(`105 failed: ${error.message}`);
  process.exit(1);
}
