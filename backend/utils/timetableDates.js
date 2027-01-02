// A timetable goes live on its "effective from" date. Activated earlier than that, it waits here (still a draft) and the
// one in use stays in use; the minute timer switches them over on the day.
import { sequelize } from '../config/db.js';

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const run = (sql, replacements) => sequelize.query(sql, { replacements });

export const ensureScheduledTable = () => run('CREATE TABLE IF NOT EXISTS timetable_scheduled (master_id INT PRIMARY KEY)');

/** The date the timetable starts on when that is still ahead, else null. */
export const startsLater = async (masterId) => (await select(
  "SELECT DATE_FORMAT(effective_from, '%d-%m-%Y') AS day FROM timetable_master WHERE id = :masterId AND effective_from >= CURDATE() + INTERVAL 1 DAY", { masterId }))[0]?.day || null;

export const schedule = (masterId) => run('REPLACE INTO timetable_scheduled (master_id) VALUES (:masterId)', { masterId });

/** Switches over every waiting timetable whose day has come; returns their ids. */
export async function activateDue() {
  const due = await select(
    `SELECT m.id, m.class_id AS classId, m.semester FROM timetable_scheduled s JOIN timetable_master m ON m.id = s.master_id
      JOIN classes c ON c.id = m.class_id AND c.status = 'active'
      WHERE m.status = 'draft' AND m.effective_from < CURDATE() + INTERVAL 1 DAY AND m.id NOT IN (SELECT master_id FROM deleted_timetables)
      ORDER BY m.effective_from, m.id`);
  for (const { id, classId, semester } of due) {
    await sequelize.transaction(async (transaction) => {
      await sequelize.query("UPDATE timetable_master SET status = 'inactive', updated_at = CURRENT_TIMESTAMP WHERE class_id = :classId AND semester = :semester AND status = 'active'",
        { replacements: { classId, semester }, transaction });
      await sequelize.query("UPDATE timetable_master SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE id = :id", { replacements: { id }, transaction });
      await sequelize.query('DELETE FROM timetable_scheduled WHERE master_id = :id', { replacements: { id }, transaction });
    });
    console.log(`Timetable ${id} is now in use (its effective date has come)`);
  }
  return due.map((d) => d.id);
}
