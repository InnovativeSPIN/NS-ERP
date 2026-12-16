// The Word templates faculty fill in and upload instead of typing the course plan into the form:
// one for the course details and one for the course plan, for each subject type. Both are built from
// the same definition as the form (coursePlanTemplates.js), and read back from it.
//
// Every section of the Word file is one table: its first row is the section's title, which is how the
// reader finds it again. Staff add rows; they must not change the titles.
import {
  AlignmentType, Document, Packer, PageOrientation, Paragraph, Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx';
import JSZip from 'jszip';

export const PARTS = { details: 'Course details', syllabus: 'Syllabus', plan: 'Course plan' };

const PAGE_WIDTH = 14000; // usable width of a landscape A4 page, in twentieths of a point
const CO_ROWS = 6;

export const lessonColumns = (lessons) => (lessons.experiment ? [
  ['topic', lessons.topicLabel, 46], ['periods_required', 'Periods', 10], ['co_number', 'Course outcome', 12], ['btl', 'BTL', 8],
  ['tentative_date', 'Date (DD-MM-YYYY)', 14],
] : [
  ['unit_number', 'Unit no.', 6], ['unit_label', lessons.groupLabel, 14], ['topic', lessons.topicLabel, 34],
  ['periods_required', 'Periods', 7], ['co_number', 'CO', 7], ...(lessons.showBtl ? [['btl', 'BTL', 7]] : []),
  ['delivery_mode', 'Delivery mode', 10], ...(lessons.showReference ? [['reference_book', 'Reference', 10]] : []),
  ['tentative_date', 'Tentative date (DD-MM-YYYY)', 11],
]);

const headerOf = (col) => (col.type === 'date' ? `${col.label} (DD-MM-YYYY)` : col.label);

// ---------------------------------------------------------------------------------------------
// Writing

const paragraph = (text, { bold, size = 18, center } = {}) => new Paragraph({
  alignment: center ? AlignmentType.CENTER : undefined,
  children: [new TextRun({ text: String(text), bold, size })],
});

const cell = (text, width, { bold, shade, span } = {}) => new TableCell({
  width: { size: width, type: WidthType.DXA },
  columnSpan: span,
  shading: shade ? { fill: shade } : undefined,
  margins: { top: 40, bottom: 40, left: 80, right: 80 },
  children: String(text).split('\n').map((line) => paragraph(line, { bold })),
});

/** A section: title row, optional header row, then the rows to fill. */
function section(title, headers, rows, weights = headers?.map(() => 1) || [1]) {
  const total = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => Math.floor((PAGE_WIDTH * w) / total));
  return [
    new Table({
      width: { size: PAGE_WIDTH, type: WidthType.DXA },
      columnWidths: widths,
      rows: [
        new TableRow({ tableHeader: true, children: [cell(title, PAGE_WIDTH, { bold: true, shade: 'EADBDB', span: widths.length })] }),
        ...(headers ? [new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, widths[i], { bold: true, shade: 'F2F2F2' })) })] : []),
        ...rows.map((row) => new TableRow({ children: widths.map((w, i) => cell(row[i] ?? '', w)) })),
      ],
    }),
    paragraph(''),
  ];
}

const blank = (n) => Array.from({ length: n }, () => []);
const numbered = (n, first = []) => Array.from({ length: Math.max(n, first.length) }, (_, i) => [String(i + 1), first[i] || '']);

function fieldSection(field) {
  if (field.kind === 'list') return section(field.label, ['No.', 'Enter one per row'], numbered(Math.max(field.minItems || 1, 5)), [1, 14]);
  if (field.kind === 'table') {
    const rows = field.defaults?.map((d) => field.columns.map((c) => d[c.key]))
      || (field.key === 'outcomes' ? [1, 2, 3, 4, 5].map((n) => [`CO${n}`]) : blank(5));
    const weights = field.columns.map((c) => (c.type === 'textarea' ? 4 : c.key === 'code' ? 1 : 2));
    return section(field.label, field.columns.map(headerOf), rows, weights);
  }
  if (field.kind === 'matrix') {
    return section(field.label, ['CO', ...field.columns], Array.from({ length: CO_ROWS }, (_, i) => [`CO${i + 1}`]));
  }
  if (field.kind === 'choices') return section(field.label, ['Item', `Answer (${field.options.join(' / ')})`], field.items.map((i) => [i]), [3, 1]);
  if (field.kind === 'checklist') return section(field.label, ['Content', 'Available (Yes / No)'], field.items.map((i) => [i]), [5, 1]);
  return section(field.label, null, [[field.default || '']]);
}

const HELP = {
  details: 'Type inside the tables, then upload this file in "Course details". Add rows with the Tab key in the last cell. Do not change the table titles.',
  syllabus: 'Type or paste the syllabus inside the tables, then upload this file in "Syllabus". One objective, outcome, experiment or book per row. Add rows with the Tab key in the last cell. Do not change the table titles.',
  plan: 'Type one topic per row, then upload this file in "Course plan". An empty unit number or heading repeats the one above. Fill the other tables only if you have them. Do not change the table titles.',
};

const fieldsOf = (template, part) => ({ details: template.details, syllabus: template.syllabus, plan: template.progress })[part];

const marker = (template, part) => `${template.title} - ${PARTS[part]} upload form`;

export function buildDocxTemplate(template, part, info = {}) {
  const fields = fieldsOf(template, part);
  const lessons = template.lessons;
  const columns = lessonColumns(lessons);
  const children = [
    paragraph('NADAR SARASWATHI COLLEGE OF ENGINEERING AND TECHNOLOGY', { bold: true, size: 26, center: true }),
    paragraph(marker(template, part), { bold: true, size: 22, center: true }),
    ...(info.subjectCode ? [paragraph(`${info.subjectCode} - ${info.subjectName}  |  ${info.className}  |  ${info.academicYear}`, { center: true })] : []),
    paragraph(HELP[part]),
    ...(part === 'plan' && lessons.deliveryHelp ? [paragraph(`Delivery mode: ${lessons.deliveryHelp}`, { size: 16 })] : []),
    paragraph(''),
    ...(part === 'plan' ? section(lessons.title, columns.map((c) => c[1]), blank(30), columns.map((c) => c[2])) : []),
    ...fields.flatMap(fieldSection),
  ];
  const page = { size: { orientation: PageOrientation.LANDSCAPE }, margin: { top: 720, bottom: 720, left: 720, right: 720 } };
  return Packer.toBuffer(new Document({ sections: [{ properties: { page }, children }] }));
}

// ---------------------------------------------------------------------------------------------
// Reading

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => {
  if (e[0] !== '#') return ENTITIES[e] ?? all;
  return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
});

/** The tables of a Word document as rows of cell texts, and all of its text. */
export function readTables(xml) {
  const tables = [];
  const open = []; // innermost table last
  const all = [];
  let inText = false;
  const add = (s) => {
    all.push(s);
    const t = open.at(-1);
    if (t?.cell !== undefined) t.cell += s;
  };
  for (const m of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>|([^<]+)/g)) {
    const [, closing, tag, selfClosed, text] = m;
    if (text !== undefined) { if (inText) add(decode(text)); continue; }
    if (tag === 'w:t') inText = !closing && !selfClosed;
    else if (tag === 'w:tab') add(' ');
    else if (tag === 'w:br' || tag === 'w:cr' || (tag === 'w:p' && (closing || selfClosed))) add('\n');
    else if (tag === 'w:tbl') {
      if (closing) tables.push(open.pop()?.rows || []);
      else if (!selfClosed) open.push({ rows: [] });
    } else if (tag === 'w:tr' && !closing && !selfClosed) open.at(-1)?.rows.push([]);
    else if (tag === 'w:tc' && !selfClosed) {
      const t = open.at(-1);
      if (!t) continue;
      if (!closing) t.cell = '';
      else { t.rows.at(-1)?.push(t.cell.trim()); delete t.cell; }
    }
  }
  return { tables, text: all.join('') };
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** DD-MM-YYYY (or with / or .) and YYYY-MM-DD to YYYY-MM-DD; anything else to ''. */
export function isoDate(value) {
  const s = String(value || '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  let parts = m && [m[1], m[2], m[3]];
  if (!parts) {
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s);
    parts = m && [m[3].length === 2 ? `20${m[3]}` : m[3], m[2], m[1]];
  }
  if (!parts) return '';
  const [y, mo, d] = parts.map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return '';
  return date.toISOString().slice(0, 10);
}

/** For each wanted column, its position in the header row (falling back to the template's order). */
const positions = (header, labels) => {
  const found = labels.map((label) => header.findIndex((h) => norm(h) === norm(label)));
  return found.map((at, i) => (at >= 0 ? at : i));
};

const filled = (row) => row.some((v) => v !== '');

function readField(field, rows, problems) {
  if (field.kind === 'list') {
    return rows.slice(1).flatMap((r) => (r.at(-1) || '').split('\n'))
      .map((v) => v.replace(/^\s*(\d+[.)]|[-•*])\s+/, '').trim()).filter(Boolean);
  }
  if (field.kind === 'table') {
    const at = positions(rows[0] || [], field.columns.map(headerOf));
    return rows.slice(1).map((r) => at.map((i) => r[i] || ''))
      // the CO numbers already printed in the template are not an entry by themselves
      .filter((r) => filled(field.key === 'outcomes' ? r.slice(1) : r))
      .map((r) => Object.fromEntries(field.columns.map((c, i) => {
        if (c.type !== 'date' || !r[i]) return [c.key, r[i]];
        const date = isoDate(r[i]);
        if (!date) problems.push(`${field.label}: "${r[i]}" is not a date (use DD-MM-YYYY)`);
        return [c.key, date];
      })));
  }
  if (field.kind === 'matrix') {
    const at = positions(rows[0] || [], ['CO', ...field.columns]).slice(1);
    return rows.slice(1).map((r) => Object.fromEntries(field.columns.map((c, i) => {
      const value = (r[at[i]] || '').replace(/[–—]/g, '-');
      return [c, value];
    })));
  }
  if (field.kind === 'choices') {
    const answers = {};
    for (const r of rows.slice(1)) {
      const item = field.items.find((i) => norm(i) === norm(r[0]));
      const answer = field.options.find((o) => norm(o) === norm(r[1]));
      if (item && answer) answers[item] = answer;
      else if (item && r[1]) problems.push(`${field.label}: answer "${r[1]}" for "${item}" must be ${field.options.join(' / ')}`);
    }
    return answers;
  }
  if (field.kind === 'checklist') {
    return rows.slice(1).filter((r) => /^(y|yes|✓|✔|x)$/i.test((r[1] || '').trim()))
      .map((r) => field.items.find((i) => norm(i) === norm(r[0]))).filter(Boolean);
  }
  return rows.map((r) => r[0] || '').join('\n').trim();
}

const isEmpty = (value) => {
  if (Array.isArray(value)) return !value.some((v) => (typeof v === 'object' ? Object.values(v).some(Boolean) : v));
  if (value && typeof value === 'object') return !Object.keys(value).length;
  return !value;
};

function readLessons(lessons, rows, problems) {
  const columns = lessonColumns(lessons);
  const at = positions(rows[0] || [], columns.map((c) => c[1]));
  const out = [];
  let unit = { unit_number: '1', unit_label: '' };
  rows.slice(1).forEach((row, i) => {
    const entry = Object.fromEntries(columns.map(([key], c) => [key, row[at[c]] || '']));
    if (!filled(Object.values(entry))) return;
    const where = `${lessons.title}, row ${i + 1}`;
    // "UNIT II" or "2" both mean unit 2
    const written = (entry.unit_number || '').replace(/unit/i, '').trim();
    const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'].indexOf(written.toUpperCase()) + 1;
    const number = roman || parseInt(written, 10);
    if (number) unit = { unit_number: String(number), unit_label: entry.unit_label };
    else if (entry.unit_label) unit = { ...unit, unit_label: entry.unit_label };
    // a row carrying only the unit is a unit heading
    if (!entry.topic && !entry.periods_required) return;
    if (!entry.topic) problems.push(`${where}: the ${lessons.topicLabel.toLowerCase()} is missing`);
    const periods = Number(entry.periods_required);
    if (!Number.isInteger(periods) || periods < 1 || periods > 127) problems.push(`${where}: periods must be a number from 1 to 127`);
    const date = entry.tentative_date ? isoDate(entry.tentative_date) : '';
    if (entry.tentative_date && !date) problems.push(`${where}: "${entry.tentative_date}" is not a date (use DD-MM-YYYY)`);
    out.push({ ...entry, ...unit, tentative_date: date });
  });
  return out;
}

/**
 * What a filled template says. `values` has only the sections that were filled in; `lessons` is the
 * course plan's topic rows. Throws with a message for the person uploading.
 */
export async function readDocxTemplate(buffer, template, part) {
  const wrongFile = (why) => Object.assign(new Error(`${why} Download the "${PARTS[part]}" template on this page, fill it in and upload that.`), { statusCode: 400 });
  let xml;
  try {
    const file = (await JSZip.loadAsync(buffer)).file('word/document.xml');
    if (!file || file._data?.uncompressedSize > 20 * 1024 * 1024) throw new Error('no document');
    xml = await file.async('string');
  } catch {
    throw wrongFile('This is not a Word (.docx) file.');
  }
  const { tables, text } = readTables(xml);
  if (!norm(text).includes(norm(marker(template, part)))) throw wrongFile(`This file is not the ${template.title} ${PARTS[part].toLowerCase()} form.`);

  const byTitle = new Map(tables.filter((t) => t.length).map((t) => [norm(t[0].join(' ')), t.slice(1)]));
  const problems = [];
  const values = {};
  for (const field of fieldsOf(template, part)) {
    const rows = byTitle.get(norm(field.label));
    if (!rows) continue;
    const value = readField(field, rows, problems);
    // untouched sections are left out, so they do not wipe what is already saved
    if (!isEmpty(value)) values[field.key] = value;
  }
  let lessons = [];
  if (part === 'plan') {
    const rows = byTitle.get(norm(template.lessons.title));
    if (rows) lessons = readLessons(template.lessons, rows, problems);
  }
  return { values, lessons, problems };
}
