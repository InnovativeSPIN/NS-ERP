// A day is hours I to VII with an interval, lunch and an interval between them. Intervals and lunch
// are not hours, so a period is named by its place among the teaching periods of its timetable.
// Semesters 1-4: I, II, interval, III, IV, lunch, V, VI, interval, VII.
// Semesters 5-8: I, II, interval, III, lunch, IV, V, interval, VI, VII.
import { sequelize } from '../config/db.js';

/** The periods a new timetable keeps for its intervals and lunch. */
export const usualBreakIds = (semester) => (Number(semester) >= 5 ? [3, 5, 8] : [3, 6, 9]);

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

const idList = (value) => {
  try {
    const list = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(list) ? list.map(Number) : [];
  } catch {
    return [];
  }
};

/** The hour number of a period (period ids run 1, 2, 3 through the day), or 0 for a break. */
export const hourOf = (breakIds, periodSlotId) => {
  const id = Number(periodSlotId);
  const breaks = idList(breakIds);
  return breaks.includes(id) ? 0 : id - breaks.filter((b) => b < id).length;
};

/** The period that holds an hour of the day: the opposite of hourOf. */
export const periodOfHour = (breakIds, hour) =>
  idList(breakIds).sort((a, b) => a - b).reduce((id, b) => (b <= id ? id + 1 : id), Number(hour));

export const hourName = (breakIds, periodSlotId) => {
  const hour = hourOf(breakIds, periodSlotId);
  return hour ? ROMAN[hour] || String(hour) : 'Break';
};

/** The names for many rows at once, by timetable or by class (its active timetable first). */
export const hourNames = async () => {
  const rows = await sequelize.query(
    "SELECT id, class_id AS classId, break_period_ids AS breakIds FROM timetable_master ORDER BY status = 'active', id",
    { type: sequelize.QueryTypes.SELECT });
  const byMaster = new Map(rows.map((r) => [Number(r.id), r.breakIds]));
  const byClass = new Map(rows.map((r) => [Number(r.classId), r.breakIds]));
  return {
    ofMaster: (masterId, periodSlotId) => hourName(byMaster.get(Number(masterId)), periodSlotId),
    ofClass: (classId, periodSlotId) => hourName(byClass.get(Number(classId)), periodSlotId),
  };
};
