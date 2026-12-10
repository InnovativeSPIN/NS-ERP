// A college day has seven hours; intervals and lunch are not hours.
//   Semesters 1-4: I, II, interval, III, IV, lunch, V, VI, interval, VII
//   Semesters 5-8: I, II, interval, III, lunch, IV, V, interval, VI, VII
// Some timetables keep the breaks as periods of their own (listed in break_period_ids), others keep
// only the seven hours, and then the breaks are drawn from the semester.

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const HOURS_IN_A_DAY = 7;
const JUNIOR_BREAKS: Record<number, string> = { 2: 'Interval', 4: 'Lunch', 6: 'Interval' };
const SENIOR_BREAKS: Record<number, string> = { 2: 'Interval', 3: 'Lunch', 5: 'Interval' };

// A teacher's day can mix both kinds of class; only the breaks they share can be drawn then.
const usualBreaks = (semesters: number[]): Record<number, string> => {
  const senior = semesters.some((s) => s >= 5);
  const junior = !senior || semesters.some((s) => s > 0 && s < 5);
  if (senior && junior) return { 2: 'Interval' };
  return senior ? SENIOR_BREAKS : JUNIOR_BREAKS;
};

export interface Period { id: number; startTime?: string; endTime?: string }

export interface DayColumn {
  key: string;
  /** The period shown in this column; null for a break the timetable does not store. */
  periodId: number | null;
  isBreak: boolean;
  label: string;
  startTime: string;
  endTime: string;
}

export const breakIdList = (value: unknown): number[] => {
  try {
    const list = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(list) ? list.map(Number) : [];
  } catch {
    return [];
  }
};

/** "III" for the third teaching period of the day, "Break" for an interval or lunch. */
export const hourName = (breakIds: unknown, periodId: number): string => {
  const breaks = breakIdList(breakIds);
  if (breaks.includes(periodId)) return 'Break';
  const hour = periodId - breaks.filter((id) => id < periodId).length;
  return ROMAN[hour] || String(hour);
};

/**
 * The columns of a day. `periods` are the period definitions in order, `breakNames` what the
 * timetable calls its breaks, `used` the periods that hold a class, `semesters` those of the
 * classes on show.
 */
export const dayColumns = (
  periods: Period[], breakIds: unknown, breakNames: Record<number, string | undefined> = {}, used: Set<number> = new Set(),
  semesters: number[] = [],
): DayColumn[] => {
  const breaks = breakIdList(breakIds).sort((a, b) => a - b);
  const hour = (period: Period): DayColumn => ({
    key: `p${period.id}`, periodId: period.id, isBreak: false, label: hourName(breaks, period.id),
    startTime: period.startTime || '', endTime: period.endTime || '',
  });

  if (breaks.length) {
    return periods.map((period) => {
      if (!breaks.includes(period.id)) return hour(period);
      const own = breakNames[period.id];
      const lunch = own ? /lunch/i.test(own) : breaks.indexOf(period.id) === 1;
      return { ...hour(period), isBreak: true, label: lunch ? 'Lunch' : 'Interval' };
    });
  }

  const hours = periods.filter((period) => period.id <= HOURS_IN_A_DAY || used.has(period.id));
  const usual = usualBreaks(semesters);
  return hours.flatMap((period, index) => {
    const next = hours[index + 1];
    const name = usual[index + 1];
    if (!name || !next) return [hour(period)];
    const gap = !!period.endTime && !!next.startTime && period.endTime !== next.startTime;
    return [hour(period), {
      key: `b${index}`, periodId: null, isBreak: true, label: name,
      startTime: gap ? period.endTime! : '', endTime: gap ? next.startTime! : '',
    }];
  });
};
