// staff_attendance_entry.staff_id holds a faculty_id, but older databases constrain it to users.id.
// Run once from backend:  node migrations/107-staff-attendance-faculty-key.mjs
import 'dotenv/config';
import { sequelize } from '../config/db.js';

const run = (sql) => sequelize.query(sql, { logging: false }).then(([rows]) => rows);

try {
  const keys = await run(`SELECT constraint_name name, referenced_table_name target FROM information_schema.key_column_usage
    WHERE table_schema = DATABASE() AND table_name = 'staff_attendance_entry' AND column_name = 'staff_id' AND referenced_table_name IS NOT NULL`);
  for (const key of keys.filter((k) => k.target === 'users')) {
    await run(`ALTER TABLE staff_attendance_entry DROP FOREIGN KEY \`${key.name}\``);
    console.log('Dropped', key.name, '(pointed at users)');
  }
  if (!keys.some((k) => k.target === 'faculty_profiles')) {
    const [{ n }] = await run('SELECT COUNT(*) n FROM staff_attendance_entry a LEFT JOIN faculty_profiles f ON f.faculty_id = a.staff_id WHERE f.faculty_id IS NULL');
    if (Number(n)) {
      console.warn(`${n} row(s) have a staff_id that is not a faculty member. Check them, then run this again to add the new constraint.`);
    } else {
      await run('ALTER TABLE staff_attendance_entry ADD CONSTRAINT fk_staff_attendance_faculty FOREIGN KEY (staff_id) REFERENCES faculty_profiles (faculty_id) ON UPDATE CASCADE');
      console.log('Added the constraint to faculty_profiles');
    }
  }
  console.log('Done');
} catch (error) {
  console.error('Migration failed:', error.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
