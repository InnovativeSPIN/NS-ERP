// The unique key uq_active_class_sem was meant to allow one ACTIVE timetable per class and semester,
// but MySQL has no partial index: it also allowed only one INACTIVE one, so deactivating a newer
// timetable failed with a duplicate entry. The new key is filled for active timetables only.
// Run once for each database:  node scripts/fix-active-timetable-index.js
import { sequelize } from '../config/db.js';

const select = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT });
const indexes = new Set((await select('SHOW INDEX FROM timetable_master')).map((i) => i.Key_name));
const [column] = await select("SHOW COLUMNS FROM timetable_master LIKE 'active_key'");

const changes = [];
if (!column) {
  changes.push(`ADD COLUMN active_key VARCHAR(64) GENERATED ALWAYS AS
    (IF(status = 'active', CONCAT(class_id, '|', academic_year, '|', semester), NULL)) VIRTUAL`);
}
if (!indexes.has('uq_one_active_timetable')) changes.push('ADD UNIQUE KEY uq_one_active_timetable (active_key)');
// The foreign key on class_id needs an index of its own once the old one is gone.
if (!indexes.has('idx_timetable_class')) changes.push('ADD KEY idx_timetable_class (class_id, academic_year, semester)');
if (indexes.has('uq_active_class_sem')) changes.push('DROP INDEX uq_active_class_sem');
if (changes.length) await sequelize.query(`ALTER TABLE timetable_master ${changes.join(', ')}`);

const [{ db }] = await select('SELECT DATABASE() AS db');
console.log(`timetable_master now limits only active timetables in ${db}`);
await sequelize.close();
