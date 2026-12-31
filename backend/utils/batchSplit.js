// Reads a lab batch typed as roll numbers: "1-30", "31,32,40" or full register numbers.
// A short number is the roll number at the end of the register number (…001 is 1).
const digits = (s) => String(s ?? '').replace(/\s+/g, '');

export function readBatch(text, students) {
  const ids = new Set();
  const unknown = [];
  const find = (token) => {
    const full = students.filter((s) => [s.rollNumber, s.studentId].some((v) => digits(v).toUpperCase() === token.toUpperCase()));
    if (full.length || !/^\d{1,3}$/.test(token)) return full;
    return students.filter((s) => /\d$/.test(digits(s.rollNumber)) && Number(digits(s.rollNumber).slice(-3)) === Number(token));
  };
  for (const part of String(text ?? '').replace(/\s*(-|to)\s*/gi, '-').split(/[,;\s]+/).filter(Boolean)) {
    const [from, to] = part.split('-');
    const a = find(from);
    const b = to === undefined ? a : find(to);
    if (to === undefined) {
      if (!a.length) unknown.push(part);
      a.forEach((s) => ids.add(s.id));
      continue;
    }
    // a range takes every student between the two numbers; a missing number inside it is skipped
    const short = /^\d{1,3}$/.test(from) && /^\d{1,3}$/.test(to);
    const value = short ? (s) => Number(digits(s.rollNumber).slice(-3)) : (s) => Number(digits(s.rollNumber));
    const low = short ? Number(from) : a.length && value(a[0]);
    const high = short ? Number(to) : b.length && value(b[0]);
    const inside = low && high && low <= high ? students.filter((s) => value(s) >= low && value(s) <= high) : [];
    if (!inside.length) unknown.push(part);
    inside.forEach((s) => ids.add(s.id));
  }
  return { ids, unknown };
}

/** Both batches together: every student of the class in exactly one, or the reason why not. */
export function splitBatches(batchA, batchB, students) {
  const a = readBatch(batchA, students);
  const b = readBatch(batchB, students);
  const names = (list) => list.slice(0, 10).map((s) => digits(s.rollNumber) || `#${s.id}`).join(', ') + (list.length > 10 ? ` and ${list.length - 10} more` : '');
  const unknown = [...a.unknown, ...b.unknown];
  const both = students.filter((s) => a.ids.has(s.id) && b.ids.has(s.id));
  const neither = students.filter((s) => !a.ids.has(s.id) && !b.ids.has(s.id));
  const error = unknown.length ? `No such roll number in this class: ${unknown.join(', ')}`
    : !a.ids.size || !b.ids.size ? 'Type the roll numbers of both batches'
    : both.length ? `In both batches: ${names(both)}`
    : neither.length ? `In neither batch: ${names(neither)}`
    : null;
  return { error, a: [...a.ids], b: [...b.ids] };
}
