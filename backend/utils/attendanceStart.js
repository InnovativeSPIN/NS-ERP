// Where a class's attendance starts, set when its timetable's "effective from" date is changed (years 2 to 4).
// Nothing is deleted: attendance before that date is re-filed under the previous semester, so it is read as old
// semester data, and hours before it are neither asked for nor shown as pending. Setting an earlier date brings
// the re-filed records back.
import { sequelize } from '../config/db.js';

export const ensureAttendanceStart = async () => {
  await sequelize.query('CREATE TABLE IF NOT EXISTS attendance_starts (class_id INT PRIMARY KEY, start_date DATE NOT NULL)');
  await sequelize.query('CREATE TABLE IF NOT EXISTS attendance_moved (attendance_id INT PRIMARY KEY, class_id INT NOT NULL, from_semester INT NOT NULL, KEY (class_id))');
};

/** SQL: attendance of the class has started by that date. Both arguments are column names or placeholders. */
export const startedSql = (classColumn, date) => `NOT EXISTS (SELECT 1 FROM attendance_starts st WHERE st.class_id = ${classColumn} AND st.start_date > ${date})`;

export const startOf = async (classId) => (await sequelize.query("SELECT DATE_FORMAT(start_date, '%Y-%m-%d') d FROM attendance_starts WHERE class_id = :classId",
  { replacements: { classId }, type: sequelize.QueryTypes.SELECT }))[0]?.d;

/** Starts the class's attendance from `date`. Returns how many records were re-filed and brought back, or null for a first-year class. */
export const setAttendanceStart = (classId, date) => sequelize.transaction(async (transaction) => {
  const run = async (sql) => (await sequelize.query(sql, { replacements: { classId, date }, transaction }))[0];
  const [cls] = await run('SELECT semester FROM classes WHERE id = :classId');
  if (!(Number(cls?.semester) >= 3)) return null; // first years are left alone
  // the promotion lock guards finished semesters; this is the one screen that files records there on purpose
  await run('SET @cn_restore = 1');
  try {
    const back = await run(`UPDATE student_attendance a JOIN attendance_moved m ON m.attendance_id = a.id
      SET a.semester = m.from_semester WHERE m.class_id = :classId AND a.attendance_date >= :date`);
    await run(`DELETE m FROM attendance_moved m LEFT JOIN student_attendance a ON a.id = m.attendance_id
      WHERE m.class_id = :classId AND (a.id IS NULL OR a.attendance_date >= :date)`);
    const old = `a.class_id = :classId AND a.attendance_date < :date AND a.semester >= ${Number(cls.semester)}`;
    await run(`INSERT IGNORE INTO attendance_moved (attendance_id, class_id, from_semester) SELECT a.id, a.class_id, a.semester FROM student_attendance a WHERE ${old}`);
    const moved = await run(`UPDATE student_attendance a SET a.semester = ${Number(cls.semester) - 1} WHERE ${old}`);
    await run('INSERT INTO attendance_starts (class_id, start_date) VALUES (:classId, :date) ON DUPLICATE KEY UPDATE start_date = VALUES(start_date)');
    return { moved: moved.affectedRows, restored: back.affectedRows };
  } finally {
    await run('SET @cn_restore = NULL');
  }
});
