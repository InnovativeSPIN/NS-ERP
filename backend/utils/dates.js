// Calendar dates as YYYY-MM-DD in the server's local time zone
const pad = (n) => String(n).padStart(2, '0');

export const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// null when the value is not a real calendar date
export const parseDateOnly = (value) => {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value ?? ''));
  if (!match) return null;
  const date = new Date(`${match[1]}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === match[1] ? match[1] : null;
};

export const weekdayOf = (dateStr) =>
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(`${dateStr}T00:00:00Z`).getUTCDay()];
