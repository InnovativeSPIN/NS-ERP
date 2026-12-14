// Is this staff member unavailable for a substitute hour? Teaching, on leave, or already covering.
const day = (v) => {
  if (v instanceof Date) return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return String(v || '').slice(0, 10);
};

export const busyCheck = ({ slots = [], leaves = [], covers = [] }) => {
  const teaching = new Set(slots.map((s) => `${s.faculty_id}|${s.day}|${s.period_slot_id}`));
  const covering = new Set(covers.map((c) => {
    let info = {};
    try { info = JSON.parse(c.reason || '{}'); } catch { /* free-text reason */ }
    return `${c.substitute_faculty_id}|${day(c.start_date)}|${info.period_slot_id}`;
  }));
  return (facultyId, period) =>
    teaching.has(`${facultyId}|${period.day}|${period.period_slot_id}`) ||
    covering.has(`${facultyId}|${period.date}|${period.period_slot_id}`) ||
    leaves.some((l) => l.applicantId === facultyId && day(l.startDate) <= period.date && period.date <= day(l.endDate));
};
