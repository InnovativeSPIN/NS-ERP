// A new timetable is saved as a draft and staff see only active ones. When the class has no active timetable for
// its current semester, a draft that has lessons goes live by itself. An active one is never replaced this way.
import { sequelize, models } from '../models/index.js';
import { startsLater, schedule } from './timetableDates.js';

/** Publishes the newest such draft of each class (or just `masterId`). Returns the ids that went live. */
export async function publishTimetables(masterId = 0) {
  const rows = await sequelize.query(
    `SELECT MAX(m.id) id FROM timetable_master m JOIN classes c ON c.id = m.class_id AND c.status = 'active' AND c.semester = m.semester
      WHERE m.status = 'draft' AND (:masterId = 0 OR m.id = :masterId)
        AND EXISTS (SELECT 1 FROM timetable_master_slots s WHERE s.master_id = m.id AND s.subject_id IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM timetable_master a WHERE a.class_id = m.class_id AND a.semester = m.semester AND a.status = 'active')
      GROUP BY m.class_id`,
    { replacements: { masterId: Number(masterId) || 0 }, type: sequelize.QueryTypes.SELECT });
  const ids = [];
  for (const { id } of rows) {
    if (await startsLater(id)) await schedule(id); else ids.push(id);
  }
  if (ids.length) await sequelize.query("UPDATE timetable_master SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE id IN (:ids)", { replacements: { ids } });
  return ids;
}

/** Once, at the update: the drafts that were filled in but never activated. */
export async function publishWaitingTimetables() {
  const KEY = 'publish_draft_timetables_2026';
  if (await models.SystemSetting.findByPk(KEY)) return;
  const ids = await publishTimetables();
  await models.SystemSetting.create({ key: KEY, value: { ids } });
  if (ids.length) console.log(`${ids.length} filled-in draft timetable(s) made active: ${ids.join(', ')}`);
}
