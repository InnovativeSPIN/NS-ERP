import { sequelize } from '../config/db.js';

export const ensureAttendanceStart = async () => {
  await sequelize.query('CREATE TABLE IF NOT EXISTS attendance_starts (class_id INT PRIMARY KEY, start_date DATE NOT NULL)');
  await sequelize.query('CREATE TABLE IF NOT EXISTS attendance_moved (attendance_id INT PRIMARY KEY, class_id INT NOT NULL, from_semester INT NOT NULL, KEY (class_id))');
  await restoreRefiled();
};

// The attendance restart was withdrawn: re-filed records go back to their own semester and no class has a start date.
const restoreRefiled = () => sequelize.transaction(async (transaction) => {
  const run = async (sql) => (await sequelize.query(sql, { transaction }))[0];
  await run('SET @cn_restore = 1');
  try {
    const back = await run('UPDATE student_attendance a JOIN attendance_moved m ON m.attendance_id = a.id SET a.semester = m.from_semester');
    await run('DELETE FROM attendance_moved');
    await run('DELETE FROM attendance_starts');
    if (back.affectedRows) console.log(`Attendance: ${back.affectedRows} re-filed record(s) brought back`);
  } finally {
    await run('SET @cn_restore = NULL');
  }
});

/** SQL: attendance of the class has started by that date. Both arguments are column names or placeholders. */
export const startedSql = (classColumn, date) => `NOT EXISTS (SELECT 1 FROM attendance_starts st WHERE st.class_id = ${classColumn} AND st.start_date > ${date})`;

export const startOf = async (classId) => (await sequelize.query("SELECT DATE_FORMAT(start_date, '%Y-%m-%d') d FROM attendance_starts WHERE class_id = :classId",
  { replacements: { classId }, type: sequelize.QueryTypes.SELECT }))[0]?.d;

