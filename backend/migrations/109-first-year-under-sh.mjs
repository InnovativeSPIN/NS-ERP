// Moves first-year students under Science and Humanities, keeping their branch. Safe to run again.
// Back up the database first. Run: node migrations/109-first-year-under-sh.mjs
import 'dotenv/config';
import { sequelize } from '../config/db.js';
import initModels, { models } from '../models/index.js';
import { shDepartments, BRANCHES } from '../utils/firstYear.js';
import { undo } from '../services/promotion.js';

const run = (sql, replacements = {}, transaction) => sequelize.query(sql, { replacements, transaction }).then(([r]) => r);
const hasColumn = async (table, column) => (await run(
  'SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = :table AND column_name = :column',
  { table, column })).length > 0;

try {
  await sequelize.authenticate();
  initModels();
  for (const table of ['student_profile', 'classes']) {
    if (!(await hasColumn(table, 'branch_department_id'))) {
      await run(`ALTER TABLE \`${table}\` ADD COLUMN branch_department_id INT NULL`);
      console.log(`Added ${table}.branch_department_id`);
    }
  }
  const { sh, branches } = await shDepartments();
  const departments = await models.Department.findAll({ raw: true });
  const idOf = Object.fromEntries(departments.map((d) => [d.short_name, d.id]));

  // S&H classes carry their branch in the name ("I Year CSE A")
  for (const name of BRANCHES) {
    await run('UPDATE classes SET branch_department_id = :id WHERE department_id = :sh AND branch_department_id IS NULL AND name LIKE :like',
      { id: idOf[name], sh, like: `% ${name}%` });
  }

  const students = await run(
    `SELECT s.id, s.departmentId, s.batch, c.section FROM student_profile s LEFT JOIN classes c ON c.id = s.classId
     WHERE s.status = 'active' AND s.semester IN (1, 2) AND s.departmentId IN (:ids)`, { ids: [...branches] });
  if (!students.length) { console.log('No first years left to move'); process.exit(0); }

  // first years are in semester 1 now: undo the step that moved them to 2, with the app's own undo
  const runs = await run("SELECT id FROM promotion_runs WHERE status = 'done' AND fromSemester = 1 AND departmentId IN (:ids)", { ids: [...branches] });
  for (const { id } of runs) await undo(id, { confirm: true }, 'migration 109');
  console.log(`Undid ${runs.length} first-year promotion(s)`);

  const shClasses = await models.Class.findAll({ where: { department_id: sh }, order: [['id', 'ASC']], raw: true });
  const placed = {};
  await sequelize.transaction(async (transaction) => {
    for (const s of students) {
      const mine = shClasses.filter((c) => c.branch_department_id === s.departmentId && c.batch === s.batch && c.status === 'active');
      const klass = mine.find((c) => (c.section || '') === (s.section || '')) || mine[0];
      await run(
        "UPDATE student_profile SET departmentId = :sh, branch_department_id = :branch, classId = :classId, semester = 1, year = '1' WHERE id = :id",
        { sh, branch: s.departmentId, classId: klass?.id ?? null, id: s.id }, transaction);
      const key = klass?.name || 'no class';
      placed[key] = (placed[key] || 0) + 1;
    }
  });
  console.log(placed);

  // the branch departments' first-year classes are now empty
  await run(`UPDATE classes SET status = 'inactive' WHERE department_id IN (:ids) AND semester IN (1, 2) AND status = 'active'
             AND NOT EXISTS (SELECT 1 FROM student_profile s WHERE s.classId = classes.id AND s.status = 'active')`, { ids: [...branches] });
  console.log(`Moved ${students.length} students to Science and Humanities`);
  process.exit(0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
