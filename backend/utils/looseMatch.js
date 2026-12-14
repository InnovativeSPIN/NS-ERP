// Bulk entry forgives how a name was typed: "II-IT", "ii it" and "II IT" are the same class.
export const loose = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const findLoose = (rows, fields, value) =>
  rows.find((r) => fields.some((f) => String(r[f] ?? '').trim().toLowerCase() === String(value).trim().toLowerCase()))
  || rows.find((r) => fields.some((f) => loose(r[f]) === loose(value)));
export const choices = (rows, field) => rows.map((r) => r[field]).filter(Boolean).slice(0, 12).join(', ') || 'none yet';

// "2026-27", "2026 - 2027" and "2026/2027" all mean 2026-2027
export const normalYear = (value) => {
  const match = String(value ?? '').trim().match(/^(\d{4})\s*[-–/]\s*(\d{2}|\d{4})$/);
  if (!match) return null;
  const from = Number(match[1]);
  const to = match[2].length === 2 ? Math.floor(from / 100) * 100 + Number(match[2]) : Number(match[2]);
  return to === from + 1 ? `${from}-${to}` : null;
};
