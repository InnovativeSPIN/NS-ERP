// The college's internal mark rules for Regulation 2021 and 2025.
// Every mark is entered out of 100; `to` is what it counts for.

const field = (key, label, to) => ({ key, label, to });
const exam = (n, to) => field('exam', `Internal ${n} exam`, to);
const assignment = (n, to) => field('assignment', `Assignment ${n}`, to);
const model = (to) => field('modelLab', 'Model lab', to);
const total = (n, label, fields) => ({ n, label, fields });

const lab = (n) => total(n, 'Lab', [field('experiments', 'Experiments', 75), model(25)]);
const project = total(1, 'Project reviews', [1, 2, 3].map((i) => field(`review${i}`, `Review ${i}`, 100 / 3)));
// 2025: exam and assignment stay separate marks; the assignment is 95 + 5 for attendance
const internal2025 = (n) => ({ n, label: `Internal ${n}`, fields: [exam(n, 100), assignment(n, 95)], attendance: { field: 'assignment', marks: 5 }, separate: true });

const SCHEMES = {
  '2021-theory': [1, 2].map((n) => total(n, `Internal ${n}`, [exam(n, 60), assignment(n, 40)])),
  '2021-theorylab': [total(1, 'Internal 1', [exam(1, 50), assignment(1, 50)]), total(2, 'Internal 2', [exam(2, 50), model(50)])],
  '2021-lab': [lab(1)],
  '2021-project': [project],
  '2025-theory': [internal2025(1), internal2025(2)],
  '2025-theorylab': [internal2025(1), internal2025(2), lab(3)],
  '2025-lab': [lab(1)],
  '2025-project': [project],
};

export const REGULATIONS = ['2021', '2025'];
const KINDS = { 'Theory+Practical': 'theorylab', Practical: 'lab', Project: 'project' };
export const schemeKey = (regulation, subjectType) =>
  `${REGULATIONS.includes(regulation) ? regulation : '2021'}-${KINDS[subjectType] || 'theory'}`;
export const sheetsOf = (key) => SCHEMES[key] || [];
export const sheetOf = (key, n) => sheetsOf(key).find((s) => s.n === Number(n));

const round = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

/** Attended / total hours as the mark sheet shows them: 2025 always out of 45. */
export const hoursFor = (key, attended, conducted) => {
  if (!conducted) return { attended: null, total: null, percentage: null };
  const share = attended / conducted;
  return key.startsWith('2025')
    ? { attended: round(share * 45), total: 45, percentage: round(share * 100) }
    : { attended, total: conducted, percentage: round(share * 100) };
};

const entered = (v) => v !== '' && v !== null && v !== undefined;

/** parts: {key: mark out of 100}. Returns the converted marks; throws on a mark outside 0..100. */
export const compute = (sheet, parts, attended, conducted) => {
  const attendanceMark = sheet.attendance && conducted ? round((attended / conducted) * sheet.attendance.marks) : null;
  const clean = {};
  const converted = {};
  let sum = 0;
  let complete = true;
  for (const f of sheet.fields) {
    const raw = parts?.[f.key];
    const needsAttendance = sheet.attendance?.field === f.key;
    if (entered(raw)) {
      const v = Number(raw);
      if (!Number.isFinite(v) || v < 0 || v > 100) throw new Error(`${f.label} must be between 0 and 100`);
      clean[f.key] = v;
    }
    if (clean[f.key] === undefined || (needsAttendance && attendanceMark === null)) { converted[f.key] = null; complete = false; continue; }
    const value = (clean[f.key] * f.to) / 100 + (needsAttendance ? attendanceMark : 0);
    converted[f.key] = round(value);
    sum += value;
  }
  return { parts: clean, converted, attendanceMark, total: complete && !sheet.separate ? round(sum) : null, complete };
};

const read = (parts) => (typeof parts === 'string' ? JSON.parse(parts) : parts) || {}; // MariaDB returns JSON as text

/** How a saved row reads to the exam cell and the student. null: a row saved in the earlier format. */
export const viewOf = (row) => {
  const sheet = row.scheme && sheetOf(row.scheme, row.internalNumber);
  if (!sheet) return null;
  const parts = read(row.parts);
  const { converted } = compute(sheet, parts, row.presentHours, row.workHours);
  return {
    regulation: row.scheme.slice(0, 4),
    sheetLabel: sheet.label,
    // project reviews are shown as entered; everything else as what it counts for
    columns: sheet.fields.map((f) => (sheet.label === 'Project reviews'
      ? { label: f.label, outOf: 100, value: parts[f.key] ?? null }
      : { label: f.label, outOf: sheet.attendance?.field === f.key ? f.to + sheet.attendance.marks : f.to, value: converted[f.key] })),
    total: sheet.separate || row.totalScore == null ? null : Number(row.totalScore),
  };
};
