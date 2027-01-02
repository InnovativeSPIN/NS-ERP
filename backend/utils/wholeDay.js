// The final semester (8th) is mostly project work: attendance is taken once a day and stands for every period,
// and teaching it does not keep staff busy, so the same hour can hold another class for them.
export const WHOLE_DAY_SEMESTER = 8;
export const isWholeDay = (semester) => Number(semester) === WHOLE_DAY_SEMESTER;

/** One entry per period of the day (a period split into batches counts once), keyed by period slot. */
export const dayPeriods = (hours, breakIds = new Set()) => new Map(
  hours.filter((h) => !breakIds.has(Number(h.periodSlotId))).reverse().map((h) => [Number(h.periodSlotId), h]));
