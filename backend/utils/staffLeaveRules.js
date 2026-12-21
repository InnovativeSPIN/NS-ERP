// One casual leave and one hour of permission a month. A CL day beyond the month's one is loss of pay,
// and a month that ends with its CL unused adds one to the overall CL balance.
export const START_MONTH = '2026-12'; // the month this began; nothing before it is counted
export const SLOTS = { morning: ['09:30', '10:30'], evening: ['15:45', '16:45'] };
/** The permission times of `date` that are already over at `now` (HH:MM), when `date` is today. */
export const passedSlots = (date, today, now) => (date === today ? Object.keys(SLOTS).filter((k) => SLOTS[k][1] <= now) : []);

const iso = (d) => d.toISOString().slice(0, 10);
/** The working dates (Sundays left out) from one YYYY-MM-DD to another, both included. */
export function workingDates(from, to) {
  const out = [];
  const end = new Date(`${to}T00:00:00Z`);
  for (const d = new Date(`${from}T00:00:00Z`); d <= end && out.length < 400; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() !== 0) out.push(iso(d));
  }
  return out;
}

const nextMonth = (m) => {
  const [y, n] = m.split('-').map(Number);
  return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`;
};

/** Whether a timetable hour ({ start, end: 'HH:MM', period_slot_id, break_period_ids }) falls in the form's part of the day. */
export function inWindow(hour, { half, slot }) {
  if (slot) return hour.start < SLOTS[slot][1] && hour.end > SLOTS[slot][0];
  if (!half) return true;
  let breaks = hour.break_period_ids;
  try { if (typeof breaks === 'string') breaks = JSON.parse(breaks); } catch { breaks = null; }
  // lunch is the second of the day's three breaks
  const lunch = Array.isArray(breaks) && breaks.length > 1 ? [...breaks].map(Number).sort((a, b) => a - b)[1] : null;
  const morning = lunch ? Number(hour.period_slot_id) < lunch : hour.start < '12:30';
  return half === 'morning' ? morning : !morning;
}

/**
 * `entries`: approved { kind: 'cl'|'lop'|'od'|'permission', from, to, half? } of one person. `today`: YYYY-MM-DD.
 * A staff member earns one CL a month (12 a year); a half day uses 0.5.
 */
export function summarise(entries, today, adjustments = []) {
  // the Super Admin's manual credits (+) and deductions (-), each against one month
  const changed = (field, prefix = '') => adjustments.filter((a) => a.field === field && a.month.startsWith(prefix)).reduce((n, a) => n + Number(a.days), 0);
  const allowance = (m) => 1 + changed('cl', m);
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);
  const cl = new Map(); // month -> CL days taken
  const od = new Set();
  const permission = new Set();
  const lop = []; // [date, days] chosen as loss of pay
  for (const e of entries) {
    if (e.kind === 'permission') { permission.add(e.from.slice(0, 7)); continue; }
    for (const date of workingDates(e.from, e.to)) {
      if (date.slice(0, 7) < START_MONTH) continue;
      const days = e.half ? 0.5 : 1;
      if (e.kind === 'od') od.add(date);
      else if (e.kind === 'lop') lop.push([date, days]);
      else cl.set(date.slice(0, 7), (cl.get(date.slice(0, 7)) || 0) + days);
    }
  }
  const taken = (m) => cl.get(m) || 0;
  const chosen = (prefix) => lop.filter(([d]) => d.startsWith(prefix)).reduce((n, [, days]) => n + days, 0);
  let overallCl = 0;
  for (let m = START_MONTH; m < month; m = nextMonth(m)) overallCl += Math.max(0, allowance(m) - taken(m));
  let lopYear = chosen(year);
  let clYear = 0;
  for (const [m, days] of cl) {
    if (!m.startsWith(year)) continue;
    clYear += Math.max(0, Math.min(allowance(m), days));
    lopYear += Math.max(0, days - Math.max(0, allowance(m)));
  }
  return {
    month,
    clThisMonth: Math.max(0, allowance(month) - taken(month)),
    overallCl: Math.max(0, overallCl + changed('overall_cl')),
    lopThisMonth: Math.max(0, taken(month) - Math.max(0, allowance(month))) + chosen(month) + changed('lop', month),
    lopYear: lopYear + changed('lop', year),
    clYear,
    odThisMonth: [...od].filter((d) => d.startsWith(month)).length + changed('od', month),
    odYear: [...od].filter((d) => d.startsWith(year)).length + changed('od', year),
    permissionThisMonth: Math.max(0, (permission.has(month) ? 0 : 1) + changed('permission', month)),
  };
}

/** Forms that no longer count for anything. */
export const DEAD = ['rejected', 'cancelled', 'reversed'];
/** Approved leave stays in force until the Super Admin agrees to reverse it. */
export const IN_FORCE = ['approved', 'cancel_requested'];

/** Which of the leave's days are casual leave and which are loss of pay, in date order. `left`: CL still free per month (YYYY-MM). */
export function splitCl(dates, half, left) {
  const free = { ...left };
  const cl = { days: 0, dates: [] };
  const lop = { days: 0, dates: [] };
  const put = (row, date, days) => { if (days > 0) { row.days += days; row.dates.push(date); } };
  for (const date of dates) {
    const want = half ? 0.5 : 1;
    const month = date.slice(0, 7);
    const take = Math.min(want, free[month] || 0);
    free[month] = (free[month] || 0) - take;
    put(cl, date, take);
    put(lop, date, want - take);
  }
  return { cl, lop };
}

/** Casual leave still free in one month (YYYY-MM), for that month's `entries` of every live request. */
export function clLeft(entries, month, adjustments = []) {
  const taken = entries.filter((e) => e.kind === 'cl').reduce((n, e) => n + workingDates(e.from, e.to).filter((d) => d.startsWith(month)).length * (e.half ? 0.5 : 1), 0);
  const credit = adjustments.filter((a) => a.field === 'cl' && a.month === month).reduce((n, a) => n + Number(a.days), 0);
  return Math.max(0, 1 + credit - taken);
}
