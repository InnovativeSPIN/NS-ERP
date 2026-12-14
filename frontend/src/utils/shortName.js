// The short form of a subject shown in a timetable cell: "Data Structures Laboratory" -> "DS LAB".
const SMALL = new Set(['and', 'of', 'the', 'for', 'to', 'in', 'on', 'with', 'a', 'an']);
const LAB = /\b(laboratory|practicals?|lab)\b/gi;
const ROMAN = /^(i|ii|iii|iv|v|vi)$/i;

export const abbreviate = (name = '') => {
  const words = name.replace(LAB, ' ').split(/[^A-Za-z0-9]+/).filter((w) => w && !SMALL.has(w.toLowerCase()));
  if (!words.length) return name.trim().toUpperCase();
  const main = words.length === 1
    ? words[0].slice(0, 4)
    : words.map((w, i) => (i && ROMAN.test(w) ? ` ${w}` : w[0])).join('');
  return `${main}${name.match(LAB) ? ' LAB' : ''}`.toUpperCase();
};

// typed: {subject code: short name} set by the super admin. A code without digits (NM, LIB) is already short.
export const cellName = (entry, typed = {}) => {
  const { code, name } = entry;
  if (code && typed[code]) return typed[code];
  if (code && !/\d/.test(code)) return code;
  return (name && abbreviate(name)) || code || '•';
};

let request;
export const loadShortNames = () => {
  request ||= fetch('/api/v1/subjects/short-names', { headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } })
    .then((r) => r.json())
    .then((body) => body?.data || {})
    .catch(() => { request = undefined; return {}; });
  return request;
};
