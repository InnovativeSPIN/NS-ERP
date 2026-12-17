// One casual leave and one hour of permission a month. A CL day beyond the month's one is loss of pay,
// and a month that ends with its CL unused adds one to the overall CL balance.
export const START_MONTH = '2026-12'; // the month this began; nothing before it is counted
export const SLOTS = { morning: ['09:30', '10:30'], evening: ['15:30', '16:45'] };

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

/** `entries`: approved { kind: 'cl'|'od'|'permission', from, to } of one person. `today`: YYYY-MM-DD. */
export function summarise(entries, today) {
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);
  const cl = new Map();
  const od = new Set();
  const permission = new Set();
  for (const e of entries) {
    if (e.kind === 'permission') { permission.add(e.from.slice(0, 7)); continue; }
    for (const date of workingDates(e.from, e.to)) {
      if (date.slice(0, 7) < START_MONTH) continue;
      if (e.kind === 'od') od.add(date);
      else {
        const m = date.slice(0, 7);
        if (!cl.has(m)) cl.set(m, new Set());
        cl.get(m).add(date);
      }
    }
  }
  const taken = (m) => cl.get(m)?.size || 0;
  let overallCl = 0;
  for (let m = START_MONTH; m < month; m = nextMonth(m)) if (!taken(m)) overallCl++;
  let lopYear = 0;
  let clYear = 0;
  for (const [m, dates] of cl) {
    if (!m.startsWith(year)) continue;
    clYear += Math.min(1, dates.size);
    lopYear += Math.max(0, dates.size - 1);
  }
  return {
    month,
    clThisMonth: taken(month) ? 0 : 1,
    overallCl,
    lopThisMonth: Math.max(0, taken(month) - 1),
    lopYear,
    clYear,
    odThisMonth: [...od].filter((d) => d.startsWith(month)).length,
    odYear: [...od].filter((d) => d.startsWith(year)).length,
    permissionThisMonth: permission.has(month) ? 0 : 1,
  };
}
