// The college timetable sheet NAC/TLP-06a (sample: docs/reference/NAC-TLP-06a-timetable-format-sample.pdf).
// buildSheet() turns a class or faculty timetable into one plain model; the website and the app draw the PDF from
// that model, and toDocx() / toXlsx() make the Word and Excel files here, so all three show the same sheet.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';
import { scheduleFor } from './periodTimes.js';
import { usualBreakIds } from './hourLabels.js';
import {
  AlignmentType, BorderStyle, Document, ImageRun, Packer, Paragraph, Table, TableCell, TableRow, TextDirection, TextRun,
  VerticalAlign, VerticalMergeType, WidthType,
} from 'docx';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
// the header box of the sheet, as on the college's form: logo, these lines, the format table, then the title
const LOGO = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/college-logo.jpg');
const LETTERHEAD = [
  'Theni Melapatti Hindu Nadargal Uravinmurai',
  'Nadar Saraswathi College of Engineering and Technology', // printed bold and larger
  'Approved by AICTE, New Delhi & Affiliated to Anna University, Chennai',
  "Accredited by NAAC with 'A' Grade; An ISO 9001: 2015 Certified Institution",
  'Vadapudupatti, Annanji (po), Theni - 625 531.',
];
const FORM_BOX = [['Format No.', 'NAC/TLP-06a'], ['Rev. No.', '01'], ['Date', '01-07-2024'], ['Page', '7 of 13']];

// ---------- naming the hours ----------
const fromNotes = (notes) => /^([A-Z][A-Z0-9&./ -]{0,14}?)\s+-\s+(.+)$/.exec(notes || '');
const initials = (name) => {
  const words = name.replace(/\(.*?\)/g, '').split(/[^A-Za-z&]+/).filter((w) => w && !/^(and|of|for|in|the|to|with|on)$/i.test(w));
  return words.length === 1 ? words[0].slice(0, 8).toUpperCase() : words.map((w) => w[0].toUpperCase()).join('');
};
const isLab = (s) => s.type === 'lab';
const acronym = (s) => {
  if (s.subject) {
    if (s.code && /^[A-Z]{2,5}\d?$/.test(s.code)) return s.code; // LIB, FC, MP
    const noted = fromNotes(s.notes);
    return noted && !isLab(s) ? noted[1] : initials(s.subject);
  }
  return fromNotes(s.notes)?.[1] || (s.notes ? s.notes.split(' - ')[0] : '');
};
const titleOf = (s) => (s.subject || fromNotes(s.notes)?.[2] || s.notes || '').trim();
const person = (name, designation) => [name, designation].filter(Boolean).join(', ');

/** "09:30" -> "9:30 AM" (afternoon times are sometimes stored without the 12 hours) */
export const clock = (value) => {
  if (!value) return '';
  let [h, m] = String(value).split(':').map(Number);
  if (h < 7) h += 12;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

const semesterLine = (year, semester) => `For the Academic Year ${year || ''}${semester ? ` (${semester % 2 ? 'Odd' : 'Even'} Semester)` : ''}`;

// ---------- the model ----------
function subjects(slots, lastHeading, lastValue) {
  const groups = [];
  for (const [title, lab] of [['THEORY', false], ['PRACTICAL', true]]) {
    const seen = new Map();
    for (const s of slots) {
      if (s.type === 'break' || isLab(s) !== lab || !acronym(s)) continue;
      const key = `${s.code || ''}|${acronym(s)}`;
      if (!seen.has(key)) seen.set(key, { s, values: new Set() });
      const value = lastValue(s);
      if (value) seen.get(key).values.add(value);
    }
    if (!seen.size) continue;
    groups.push({
      title,
      rows: [...seen.values()].map(({ s, values }) => [s.code || '', titleOf(s) + (lab ? ' Laboratory' : ''), acronym(s) + (lab ? ' LAB' : ''), [...values].join(', ')]),
    });
  }
  return { head: ['Sub. Code', 'Sub. Title', 'Acronym', lastHeading], groups };
}

function gridRows(columns, lessons) {
  return DAYS.map((day) => {
    const cells = [];
    for (let i = 0; i < columns.length;) {
      if (columns[i].gap) { cells.push({ gap: true, span: 1 }); i += 1; continue; }
      const lines = lessons(day, columns[i]);
      let span = 1; // the same lesson in neighbouring hours is one wide cell, as on the paper sheet
      while (lines.length && i + span < columns.length && !columns[i + span].gap && lessons(day, columns[i + span]).join('|') === lines.join('|')) span += 1;
      cells.push({ text: lines.join('\n'), span });
      i += span;
    }
    return { day, cells };
  });
}

function classSheet({ master, periods, slots }) {
  // the times follow the semester, so the breaks do too: years 1-2 have lunch after the 4th hour, years 3-4 after the 3rd
  const breakIds = usualBreakIds(master.semester);
  // the whole day is always drawn, also when its last hours have no lesson yet
  const last = Math.max(...slots.map((s) => s.period), ...periods.filter((p) => p.start).map((p) => p.id));
  const columns = [];
  for (let id = 1; id <= last; id += 1) {
    const p = periods.find((x) => x.id === id) || {};
    const at = breakIds.indexOf(id);
    if (at !== -1) {
      columns.push({ gap: breakIds.length === 3 && at === 1 ? 'LUNCH' : 'BREAK', time: p.start ? `${clock(p.start)} - ${clock(p.end)}` : '' });
      continue;
    }
    const s = slots.find((x) => x.period === id && x.start);
    const hour = id - breakIds.filter((b) => b < id).length;
    columns.push({ label: ROMAN[hour] || String(hour), period: id, start: clock(s?.start || p.start), end: clock(s?.end || p.end) });
  }
  const lessons = (day, c) => {
    const here = slots.filter((s) => s.day === day && s.period === c.period && s.type !== 'break');
    // a lecture and a lab in one hour share the box: "JAVA/JAVA LAB"
    const names = [...new Set(here.filter(acronym).map((s) => acronym(s) + (isLab(s) && !/LAB$/.test(acronym(s)) ? ' LAB' : '')))];
    return names.length ? [names.join('/')] : [];
  };
  const rooms = slots.map((s) => s.room).filter(Boolean);
  const room = master.room || rooms.sort((a, b) => rooms.filter((r) => r === b).length - rooms.filter((r) => r === a).length)[0] || '';
  const from = master.effectiveFrom ? new Date(master.effectiveFrom).toISOString().slice(0, 10).split('-').reverse().join('.') : '';
  return {
    kind: 'class',
    fileName: `Class Timetable - ${master.className}`,
    title: 'Individual Time Table (Class Wise)',
    year: semesterLine(master.academicYear, master.semester),
    info: [
      [['Department', master.department || ''], ['Year/Semester', `${ROMAN[Math.ceil(master.semester / 2)] || ''}/${ROMAN[master.semester] || master.semester || ''}`]],
      [['Room No.', room], ['Effective Date /Rev. No.', `${from}/${master.revision || '00'}`]],
    ],
    columns,
    rows: gridRows(columns, lessons),
    subjects: subjects(slots, 'Faculty Name', (s) => person(s.faculty, s.designation)),
    notes: [
      `Name and Designation of the Class Coordinator: ${person(master.coordinator, master.coordinatorDesignation)}`,
      `Assistant Class Coordinator: ${person(master.assistant, master.assistantDesignation)}`,
    ],
    signs: ['Time Table In charge', 'HOD', 'Vice Principal', 'Principal'],
  };
}

function facultySheet({ faculty, academicYear, semester, slots, rooms = [] }) {
  // classes of different years have their breaks at different times, so a teacher's week is by hour number,
  // drawn with the breaks and lunch of the year the teacher teaches most
  const senior = slots.filter((s) => s.semester >= 5).length > slots.filter((s) => s.semester && s.semester < 5).length;
  const breakIds = usualBreakIds(senior ? 5 : 1);
  const times = scheduleFor(senior ? 5 : 1);
  const columns = [];
  for (let id = 1; id <= Object.keys(times).length; id += 1) {
    const [start, end] = times[id];
    const at = breakIds.indexOf(id);
    if (at !== -1) { columns.push({ gap: at === 1 ? 'LUNCH' : 'BREAK', time: `${clock(start)} - ${clock(end)}` }); continue; }
    const hour = id - breakIds.filter((b) => b < id).length;
    columns.push({ label: ROMAN[hour] || String(hour), hour, start: clock(start), end: clock(end) });
  }
  const lessons = (day, c) => {
    const here = slots.filter((s) => s.day === day && s.hour === c.hour && s.type !== 'break' && acronym(s));
    return [...new Set(here.flatMap((s) => [acronym(s) + (isLab(s) ? ' LAB' : ''), `(${s.className})`]))];
  };
  return {
    kind: 'faculty',
    fileName: `Faculty Timetable - ${faculty.name}`,
    title: 'Individual Time Table (Faculty Wise)',
    year: semesterLine(academicYear, semester),
    info: [
      [['Name', person(faculty.name, faculty.designation)], ['Department', faculty.department || '']],
      [['Hours per week', String(new Set(slots.filter((s) => s.type !== 'break').map((s) => `${s.day}|${s.hour}`)).size)], ['Room No.', rooms.join(', ')]],
    ],
    columns,
    rows: gridRows(columns, lessons),
    subjects: subjects(slots, 'Class', (s) => s.className || ''),
    notes: [],
    signs: ['Subject Faculty Incharge', 'Time Table In charge', 'HOD'],
  };
}

export const buildSheet = (kind, data) => ({ ...(kind === 'class' ? classSheet(data) : facultySheet(data)), letterhead: LETTERHEAD, formBox: FORM_BOX });

// ---------- Word ----------
const WIDTH = 10466; // A4 less the margins, in twentieths of a point
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };

const para = (text, { bold = false, size = 18, align = AlignmentType.CENTER, after = 0 } = {}) =>
  new Paragraph({ alignment: align, spacing: { after }, children: [new TextRun({ text, bold, size })] });

const cell = (lines, width, o = {}) => new TableCell({
  width: { size: width, type: WidthType.DXA },
  columnSpan: o.span,
  verticalMerge: o.merge === 'restart' ? VerticalMergeType.RESTART : o.merge === 'continue' ? VerticalMergeType.CONTINUE : undefined,
  textDirection: o.vertical ? TextDirection.BOTTOM_TO_TOP_LEFT_TO_RIGHT : undefined,
  verticalAlign: VerticalAlign.CENTER,
  borders: o.borderless ? NO_BORDERS : undefined,
  margins: { top: 40, bottom: 40, left: 60, right: 60 },
  children: (lines.length ? lines : ['']).map((t) => para(t, { bold: o.bold, size: o.size, align: o.left ? AlignmentType.LEFT : AlignmentType.CENTER })),
});

const jpegSize = (buf) => {
  for (let i = 2; i < buf.length;) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return { width: 1, height: 1 };
};

function wordGrid(sheet) {
  const { columns, rows } = sheet;
  const dayWidth = 1150;
  const gapWidth = 560;
  const gaps = columns.filter((c) => c.gap).length;
  const hourWidth = Math.floor((WIDTH - dayWidth - gaps * gapWidth) / (columns.length - gaps));
  const widths = [dayWidth, ...columns.map((c) => (c.gap ? gapWidth : hourWidth))];
  const head = new TableRow({
    tableHeader: true,
    children: [cell(['PERIOD', 'DAY'], dayWidth, { bold: true, size: 16 }),
      ...columns.map((c, i) => (c.gap ? cell([], widths[i + 1], { size: 12 }) : cell([c.label, ...(c.start ? [`${c.start} -`, c.end] : [])], widths[i + 1], { bold: true, size: 15 })))],
  });
  const body = rows.map((row, r) => {
    const cells = [cell([row.day], dayWidth, { bold: true, size: 17 })];
    let col = 0;
    for (const c of row.cells) {
      if (c.gap) {
        const g = columns[col];
        cells.push(r === 0
          ? cell([`${g.gap} ${g.time}`], gapWidth, { merge: 'restart', vertical: true, bold: true, size: 15 })
          : cell([], gapWidth, { merge: 'continue' }));
      } else {
        cells.push(cell(c.text ? c.text.split('\n') : [], hourWidth * c.span, { span: c.span, size: 17 }));
      }
      col += c.span;
    }
    return new TableRow({ cantSplit: true, children: cells });
  });
  return new Table({ width: { size: WIDTH, type: WidthType.DXA }, columnWidths: widths, rows: [head, ...body] });
}

function wordSubjects({ subjects: s }) {
  const widths = [1400, 3900, 1500, WIDTH - 6800];
  const row = (values, bold = false) => new TableRow({ cantSplit: true, children: values.map((v, i) => cell([v], widths[i], { bold, size: 17, left: i === 1 || i === 3 })) });
  const rows = [row(s.head, true)];
  for (const g of s.groups) {
    rows.push(new TableRow({ children: [cell([g.title], WIDTH, { bold: true, span: 4, size: 17 })] }));
    for (const r of g.rows) rows.push(row(r));
  }
  return new Table({ width: { size: WIDTH, type: WidthType.DXA }, columnWidths: widths, rows });
}

export async function toDocx(sheet) {
  const signWidth = Math.floor(WIDTH / sheet.signs.length);
  const info = sheet.info.map(([[a, b], [c, d]]) => para(`${a ? `${a} : ${b}` : ''}          ${c ? `${c} : ${d}` : ''}`, { bold: true, size: 20 }));
  const file = new Document({
    styles: { default: { document: { run: { font: 'Times New Roman' } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 500, bottom: 500, left: 720, right: 720 } } },
      children: [
        wordHeader(sheet),
        para(sheet.year, { bold: true, size: 20 }),
        ...info,
        new Paragraph({ spacing: { line: 120 } }),
        wordGrid(sheet),
        new Paragraph({ spacing: { line: 120 } }),
        wordSubjects(sheet),
        ...sheet.notes.map((n, i) => para(n, { size: 19, align: AlignmentType.LEFT, after: i === sheet.notes.length - 1 ? 700 : 60 })),
        ...(sheet.notes.length ? [] : [para('', { after: 700 })]),
        new Table({
          width: { size: WIDTH, type: WidthType.DXA }, columnWidths: sheet.signs.map(() => signWidth), borders: NO_BORDERS,
          rows: [new TableRow({ children: sheet.signs.map((n) => cell([n], signWidth, { bold: true, size: 19, borderless: true })) })],
        }),
      ],
    }],
  });
  return Packer.toBuffer(file);
}

function wordHeader(sheet) {
  const widths = [1500, WIDTH - 1500 - 2400, 1100, 1300];
  const logo = fs.readFileSync(LOGO);
  const size = jpegSize(logo);
  const picture = new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: 'jpg', data: logo, transformation: { width: 85, height: (85 * size.height) / size.width } })] });
  const rows = sheet.formBox.map(([label, value], i) => new TableRow({
    cantSplit: true,
    children: [
      ...(i ? [] : [
        new TableCell({ width: { size: widths[0], type: WidthType.DXA }, rowSpan: 4, verticalAlign: VerticalAlign.CENTER, children: [picture] }),
        new TableCell({ width: { size: widths[1], type: WidthType.DXA }, rowSpan: 4, verticalAlign: VerticalAlign.CENTER, children: sheet.letterhead.map((t, k) => para(t, { bold: k === 1, size: k === 1 ? 22 : 17 })) }),
      ]),
      cell([label], widths[2], { size: 17, left: true }),
      cell([value], widths[3], { size: 17, left: true }),
    ],
  }));
  rows.push(new TableRow({ children: [new TableCell({ width: { size: WIDTH, type: WidthType.DXA }, columnSpan: 4, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: sheet.title, bold: true, italics: true, size: 22 })] })] })] }));
  return new Table({ width: { size: WIDTH, type: WidthType.DXA }, columnWidths: widths, rows });
}

// ---------- Excel (written by hand so the borders, merges and vertical text are kept) ----------
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const letters = (n) => { let s = ''; for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

// styles: 1 boxed centre, 2 boxed centre bold, 3 boxed left, 4 boxed vertical bold, 5 plain bold centre, 6 plain left, 7 plain bold left, 8 boxed left bold
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Times New Roman"/></font><font><b/><sz val="11"/><name val="Times New Roman"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyBorder="1" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyBorder="1" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" textRotation="90" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyBorder="1" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
</cellXfs>
</styleSheet>`;

export async function toXlsx(sheet) {
  const { columns, rows } = sheet;
  const total = columns.length + 1;
  const sheetRows = []; // [{ cells: Map(col -> [text, style]), height }]
  const merges = [];
  const put = (r, c, text, style, rowHeight) => {
    sheetRows[r] ||= { cells: new Map(), height: 0 };
    sheetRows[r].cells.set(c, [text, style]);
    if (rowHeight) sheetRows[r].height = Math.max(sheetRows[r].height, rowHeight);
  };
  const box = (r, c1, c2, text, style, height) => {
    for (let c = c1; c <= c2; c += 1) put(r, c, c === c1 ? text : '', style, height);
    if (c2 > c1) merges.push(`${letters(c1)}${r + 1}:${letters(c2)}${r + 1}`);
  };
  let r = 0;
  // the header box: the college lines on the left, the format table on the last two columns, the title below
  const textTo = total - 2;
  sheet.letterhead.forEach((t, i) => {
    const row = r + i;
    box(row, 1, textTo, t, i === 1 ? 2 : 1, 18);
    const [label, value] = sheet.formBox[i] || ['', ''];
    put(row, total - 1, label, 3);
    put(row, total, value, 3);
  });
  // the Page row also covers the fifth line
  merges.push(`${letters(total - 1)}${r + 4}:${letters(total - 1)}${r + 5}`, `${letters(total)}${r + 4}:${letters(total)}${r + 5}`);
  r += sheet.letterhead.length;
  box(r, 1, total, sheet.title, 2, 22); r += 1;
  box(r, 1, total, sheet.year, 5, 18); r += 1;
  const half = Math.ceil(total / 2);
  for (const [[a, b], [c, d]] of sheet.info) {
    box(r, 1, half, a ? `${a} : ${b}` : '', 7, 16);
    box(r, half + 1, total, c ? `${c} : ${d}` : '', 7, String(d).length > 40 ? 32 : 16);
    r += 1;
  }
  r += 1;
  // the week
  put(r, 1, 'PERIOD / DAY', 2, 54);
  columns.forEach((c, i) => put(r, i + 2, c.gap ? '' : [c.label, ...(c.start ? [`${c.start} -`, c.end] : [])].join('\n'), 2));
  r += 1;
  const first = r;
  rows.forEach((row) => {
    put(r, 1, row.day, 2, 50);
    let col = 2;
    for (const c of row.cells) {
      if (c.gap) put(r, col, '', 4);
      else {
        for (let k = 0; k < c.span; k += 1) put(r, col + k, k === 0 ? c.text : '', 1, 50);
        if (c.span > 1) merges.push(`${letters(col)}${r + 1}:${letters(col + c.span - 1)}${r + 1}`);
      }
      col += c.span;
    }
    r += 1;
  });
  columns.forEach((c, i) => {
    if (!c.gap) return;
    put(first, i + 2, `${c.gap} ${c.time}`, 4);
    for (let k = first + 1; k < r; k += 1) put(k, i + 2, '', 4);
    merges.push(`${letters(i + 2)}${first + 1}:${letters(i + 2)}${r}`);
  });
  r += 1;
  // subjects: code | title | acronym | last column, over the grid's columns
  const t1 = Math.max(2, Math.round(total * 0.4));
  const a1 = Math.min(total - 1, t1 + 2);
  const span = [[1, 1], [2, t1], [t1 + 1, a1], [a1 + 1, total]];
  sheet.subjects.head.forEach((h, i) => box(r, span[i][0], span[i][1], h, 2, 18));
  r += 1;
  // Excel does not grow merged cells by itself, so a long list of names gets its lines here
  const room = span.map(([from, to]) => { let w = 0; for (let c = from; c <= to; c += 1) w += columns[c - 2]?.gap ? 5 : 15; return w * 1.1; });
  for (const g of sheet.subjects.groups) {
    box(r, 1, total, g.title, 2, 18); r += 1;
    for (const row of g.rows) {
      const lines = Math.max(...row.map((v, i) => Math.ceil(String(v ?? '').length / room[i])), 1);
      row.forEach((v, i) => box(r, span[i][0], span[i][1], v, i === 1 || i === 3 ? 3 : 1, 18 * lines));
      r += 1;
    }
  }
  r += 1;
  for (const n of sheet.notes) { box(r, 1, total, n, 6, 18); r += 1; }
  r += 2;
  const per = Math.floor(total / sheet.signs.length);
  sheet.signs.forEach((n, i) => box(r, i * per + 1, i === sheet.signs.length - 1 ? total : (i + 1) * per, n, 5, 20));

  const xml = sheetRows.map((row, i) => (row ? `<row r="${i + 1}"${row.height ? ` ht="${row.height}" customHeight="1"` : ''}>${
    [...row.cells.entries()].sort((a, b) => a[0] - b[0]).map(([c, [text, style]]) => `<c r="${letters(c)}${i + 1}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>`).join('')
  }</row>` : '')).join('');
  const cols = `<cols><col min="1" max="1" width="16" customWidth="1"/>${columns.map((c, i) => `<col min="${i + 2}" max="${i + 2}" width="${c.gap ? 5 : 15}" customWidth="1"/>`).join('')}</cols>`;
  const worksheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>${cols}<sheetData>${xml}</sheetData><mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells><pageMargins left="0.4" right="0.4" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="1"/></worksheet>`;
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Timetable" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  zip.file('xl/styles.xml', STYLES);
  zip.file('xl/worksheets/sheet1.xml', worksheet);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
