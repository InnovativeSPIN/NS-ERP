// 1. M.E. programmes become departments (parent_id = the UG department whose staff and head they share):
//    CSE(PG) under CSE, Structural under Civil, EST under ECE, MFE under Mech. Their students, classes
//    and subjects are tagged with it. 2. Physical Education is not a department: its staff join S&H as "(PET)".
// Safe to run twice.
import 'dotenv/config';
import { sequelize } from '../config/db.js';

const run = (sql, replacements) => sequelize.query(sql, { replacements });
const rows = async (sql, replacements) => (await run(sql, replacements))[0];
const hasColumn = async (table, column) => (await rows(`SHOW COLUMNS FROM ${table} LIKE '${column}'`)).length > 0;
const idOf = async (name) => (await rows('SELECT id FROM departments WHERE short_name = ?', [name]))[0]?.id;

if (!await hasColumn('departments', 'parent_id')) await run('ALTER TABLE departments ADD parent_id INT NULL');
if (!await hasColumn('subjects', 'branch_department_id')) await run('ALTER TABLE subjects ADD branch_department_id INT NULL');

const PG = [
  { parent: 'CSE', name: 'CSE(PG)', full: 'M.E. Computer Science & Engineering' },
  { parent: 'CIVIL', name: 'STRUCTURE ENGINEERING', full: 'Structural Engineering' },
  { parent: 'ECE', name: 'EST', full: 'M.E. Embedded System Technologies' },
  { parent: 'MECH', name: 'MFE', full: 'Manufacturing Engineering' },
];
for (const pg of PG) {
  const parent = await idOf(pg.parent);
  if (!parent) continue;
  if (!await idOf(pg.name)) await run('INSERT INTO departments (short_name, full_name) VALUES (?, ?)', [pg.name, pg.full]);
  const id = await idOf(pg.name);
  await run('UPDATE departments SET parent_id = ? WHERE id = ?', [parent, id]);
  const twoYear = 'CAST(SUBSTRING(batch, 6) AS UNSIGNED) - CAST(LEFT(batch, 4) AS UNSIGNED) = 2';
  await run(`UPDATE student_profile SET branch_department_id = ? WHERE departmentId = ? AND ${twoYear}`, [id, parent]);
  await run(`UPDATE classes SET branch_department_id = ? WHERE department_id = ? AND ${twoYear}`, [id, parent]);
  await run("UPDATE subjects SET branch_department_id = ? WHERE department_id = ? AND programme = 'PG'", [id, parent]);
}

const sh = await idOf('S&H');
const pe = await idOf('PHYSICAL EDUCATION');
if (sh && pe) {
  await run("UPDATE faculty_profiles SET Name = CONCAT(Name, ' (PET)') WHERE department_id = ? AND Name NOT LIKE '%(PET)'", [pe]);
  const columns = await rows(`SELECT c.TABLE_NAME t, c.COLUMN_NAME c FROM information_schema.COLUMNS c
    JOIN information_schema.TABLES tb ON tb.TABLE_SCHEMA = c.TABLE_SCHEMA AND tb.TABLE_NAME = c.TABLE_NAME AND tb.TABLE_TYPE = 'BASE TABLE'
    WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME IN ('department_id', 'departmentId', 'branch_department_id') AND c.EXTRA NOT LIKE '%GENERATED%'`);
  for (const { t, c } of columns) await run(`UPDATE \`${t}\` SET \`${c}\` = ? WHERE \`${c}\` = ?`, [sh, pe]);
  await run('DELETE FROM departments WHERE id = ?', [pe]);
}

console.log(await rows('SELECT d.short_name, p.short_name parent, (SELECT COUNT(*) FROM student_profile s WHERE s.branch_department_id = d.id) students FROM departments d JOIN departments p ON p.id = d.parent_id'));
await sequelize.close();
