// timetable_overlay.period_slot_id holds a period (period_slots.id), but its foreign key pointed at
// timetable_master_slots, so saving an hour transfer failed. Points the key at period_slots.
// Run once for each database:  node scripts/fix-overlay-period-key.js
import { sequelize } from '../config/db.js';

const select = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT });
const keys = await select(
  `SELECT CONSTRAINT_NAME AS name, REFERENCED_TABLE_NAME AS target FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'timetable_overlay' AND COLUMN_NAME = 'period_slot_id'
      AND REFERENCED_TABLE_NAME IS NOT NULL`);

for (const key of keys.filter((k) => k.target !== 'period_slots')) {
  await sequelize.query(`ALTER TABLE timetable_overlay DROP FOREIGN KEY \`${key.name}\``);
}
if (!keys.some((k) => k.target === 'period_slots')) {
  await sequelize.query(
    'ALTER TABLE timetable_overlay ADD CONSTRAINT timetable_overlay_period FOREIGN KEY (period_slot_id) REFERENCES period_slots (id)');
}
const [{ db }] = await select('SELECT DATABASE() AS db');
console.log(`timetable_overlay.period_slot_id now refers to period_slots in ${db}`);
await sequelize.close();
