// The college's period times (same table as backend/utils/periodTimes.js).
// Semesters 1-4 break at periods 3, 6 and 9; semesters 5-8 at periods 3, 5 and 8.
const table = (marks: string[]): Record<number, [string, string]> =>
  Object.fromEntries(marks.map((range, i) => [i + 1, range.split('-') as [string, string]]));

const JUNIOR = table(['09:30-10:25', '10:25-11:20', '11:20-11:40', '11:40-12:30', '12:30-13:20',
  '13:20-14:05', '14:05-14:55', '14:55-15:40', '15:40-16:00', '16:00-16:45']);
const SENIOR = table(['09:30-10:20', '10:20-11:10', '11:10-11:30', '11:30-12:25', '12:25-13:10',
  '13:10-14:00', '14:00-14:50', '14:50-15:10', '15:10-16:00', '16:00-16:45']);

export const scheduleFor = (semester?: number | string) => (Number(semester) >= 1 && Number(semester) <= 4 ? JUNIOR : SENIOR);
