// The college's period times. Ids are period_slots ids; breaks are 3,6,9 (years 1-2) and 3,5,8 (years 3-4).
// Times are applied when a timetable is read, so the times stored with old rows are never rewritten.
const table = (marks) => Object.fromEntries(marks.map((range, i) => [i + 1, range.split('-')]));

export const SCHEDULES = {
  junior: table(['09:30-10:25', '10:25-11:20', '11:20-11:40', '11:40-12:30', '12:30-13:20',
    '13:20-14:05', '14:05-14:55', '14:55-15:40', '15:40-16:00', '16:00-16:45']),
  senior: table(['09:30-10:20', '10:20-11:10', '11:10-11:30', '11:30-12:25', '12:25-13:10',
    '13:10-14:00', '14:00-14:50', '14:50-15:10', '15:10-16:00', '16:00-16:45']),
};

export const scheduleFor = (semester) => (Number(semester) <= 4 ? SCHEDULES.junior : SCHEDULES.senior);

/** 'HH:MM:SS' of a period for a class in this semester; `fallback` for an id outside the schedule. */
export const periodStart = (semester, id, fallback) => time(semester, id, 0, fallback);
export const periodEnd = (semester, id, fallback) => time(semester, id, 1, fallback);
const time = (semester, id, side, fallback) => {
  const range = semester ? scheduleFor(semester)[id] : null;
  return range ? `${range[side]}:00` : fallback;
};

const elt = (group, column, side) =>
  `ELT(${column}, ${Object.values(SCHEDULES[group]).map((r) => `'${r[side]}:00'`).join(', ')})`;
/** The same as an SQL expression over a semester column and a period_slots id column. */
export const sqlTime = (semester, slot, side) => {
  const i = side === 'end' ? 1 : 0;
  return `TIME(IF(${semester} <= 4, ${elt('junior', slot, i)}, ${elt('senior', slot, i)}))`;
};
