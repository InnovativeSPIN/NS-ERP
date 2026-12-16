// A retry after a lost reply must not add the same record twice.
const norm = (v) => {
  if (v === undefined || v === null) return '';
  if (v instanceof Date) return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const s = String(v).trim().toLowerCase();
  if (s === 'true') return '1';
  if (s === 'false') return '0';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (s !== '' && !Number.isNaN(Number(s))) return String(Number(s));
  return s;
};

// An uploaded file gets a new name each try, so it is not part of the comparison.
export const sameRecord = (row, data) =>
  Object.keys(data).every((key) => key === 'document_url' || norm(row[key]) === norm(data[key]));

// ponytail: compares against one staff member's own rows; a unique index if that list ever gets large.
// A date box left empty (To Date of a current job) arrives as '', which MySQL refuses.
export const blankDatesToNull = (data) => {
  for (const key of Object.keys(data)) if (/date/i.test(key) && data[key] === '') data[key] = null;
  return data;
};

export const createOnce = async (Model, data) => {
  blankDatesToNull(data);
  const rows = await Model.findAll({ where: { faculty_id: data.faculty_id } });
  const found = rows.find((row) => sameRecord(row, data));
  if (!found) return Model.create(data);
  return data.document_url ? found.update({ document_url: data.document_url }) : found;
};
