// One name for values that mean the same thing, so filter drop-downs do not list them twice
// ("HOD", "Head of Department", "Assistant Professor & Head (In-charge)" all become "Head of Department").
export const canon = (field: string, value: unknown): string => {
  const v = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (field === 'designation' && /\bhod\b|\bhead\b/i.test(v) && !/vice/i.test(v)) return 'Head of Department';
  return v;
};

// Drop-down options: one entry per spelling that differs only by case, spacing or punctuation.
export const options = (field: string, values: unknown[]): string[] => {
  const seen = new Map<string, string>();
  for (const raw of values) {
    const v = canon(field, raw);
    if (v) seen.set(v.toLowerCase().replace(/[^a-z0-9]/g, ''), seen.get(v.toLowerCase().replace(/[^a-z0-9]/g, '')) ?? v);
  }
  return [...seen.values()];
};

export const sameValue = (field: string, a: unknown, b: unknown) =>
  options(field, [a])[0]?.toLowerCase().replace(/[^a-z0-9]/g, '') === options(field, [b])[0]?.toLowerCase().replace(/[^a-z0-9]/g, '');
