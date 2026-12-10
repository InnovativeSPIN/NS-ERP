/**
 * A period time for the screen: "14:05:00" and "14:05" become "02:05 PM". Some timetables keep
 * afternoon times without the 12 hours ("03:40"), and no class starts before 7, so those are PM.
 */
export const formatPeriodTime = (time: string | null | undefined): string => {
  const value = (time || '').trim();
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value);
  if (!match) return value;
  const hours = Number(match[1]);
  const suffix = hours >= 12 || hours < 7 ? 'PM' : 'AM';
  return `${String(hours % 12 || 12).padStart(2, '0')}:${match[2]} ${suffix}`;
};
