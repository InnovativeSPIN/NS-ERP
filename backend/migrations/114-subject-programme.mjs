// Subjects get a UG/PG tag, and the MFE subjects move under Mechanical so its HOD can see and use them
import 'dotenv/config';
import { sequelize } from '../config/db.js';

const columns = await sequelize.getQueryInterface().describeTable('subjects');
if (!columns.programme) await sequelize.query("ALTER TABLE subjects ADD COLUMN programme ENUM('UG','PG') NOT NULL DEFAULT 'UG'");
const [[mfe]] = await sequelize.query("SELECT id FROM departments WHERE short_name = 'MFE'");
const [[mech]] = await sequelize.query("SELECT id FROM departments WHERE short_name = 'MECH'");
if (mfe && mech) {
  // MF251xx are the first-semester core papers, MF253xx the project work; electives stay without a semester
  await sequelize.query("UPDATE subjects SET department_id = :mech, programme = 'PG', semester = CASE WHEN subject_code LIKE 'MF251%' THEN 1 WHEN subject_code LIKE 'MF253%' THEN 3 ELSE semester END WHERE department_id = :mfe", { replacements: { mech: mech.id, mfe: mfe.id } });
}
console.log('subjects: programme ready, MFE subjects under Mechanical');
await sequelize.close();
