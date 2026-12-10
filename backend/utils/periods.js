// Breaks are configured per timetable (timetable_master.break_period_ids)
import { sequelize } from '../config/db.js';

export const getBreakPeriodIds = async (classId) => {
  const rows = await sequelize.query(
    "SELECT break_period_ids AS ids FROM timetable_master WHERE class_id = :classId AND status = 'active'",
    { replacements: { classId }, type: sequelize.QueryTypes.SELECT }
  );
  const breaks = new Set();
  for (const { ids } of rows) {
    try {
      const list = typeof ids === 'string' ? JSON.parse(ids) : ids;
      if (Array.isArray(list)) list.forEach((id) => breaks.add(Number(id)));
    } catch { /* unreadable break config: ignore */ }
  }
  return breaks;
};
