// Class and faculty timetables as Word files, laid out like the college sheet NAC/TLP-06a under the new header.
import {
  AlignmentType, BorderStyle, Document, ImageRun, Packer, Paragraph, Table, TableCell, TableRow, TextRun,
  VerticalAlign, VerticalMergeType, WidthType,
} from 'docx';
import { HEADER_URL } from '@/utils/collegeHeader';

type Slot = {
  day: string; period: number; hour: number; type: string | null; notes: string | null; room: string | null;
  start: string | null; end: string | null; code: string | null; subject: string | null;
  faculty: string | null; designation: string | null; className?: string;
};

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const WIDTH = 10466; // A4 less 12.7 mm margins, in twentieths of a point
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };

const titleCase = (s: string) => s.trim();
// "TOC - Theory of Computation - ..." in the notes names the hour; otherwise the subject's initials do
const fromNotes = (notes: string | null) => /^([A-Z][A-Z0-9&./ -]{0,14}?)\s+-\s+(.+)$/.exec(notes || '');
const initials = (name: string) => {
  const words = name.replace(/\(.*?\)/g, '').split(/[^A-Za-z&]+/).filter((w) => w && !/^(and|of|for|in|the|to|with|on)$/i.test(w));
  return words.length === 1 ? words[0].slice(0, 8).toUpperCase() : words.map((w) => w[0].toUpperCase()).join('');
};
const isLab = (s: Slot) => s.type === 'lab';
const acronym = (s: Slot) => {
  if (s.subject) {
    if (s.code && /^[A-Z]{2,5}\d?$/.test(s.code)) return s.code; // LIB, FC, MP
    const noted = fromNotes(s.notes);
    return noted && !isLab(s) ? noted[1] : initials(s.subject);
  }
  return fromNotes(s.notes)?.[1] || (s.notes ? s.notes.split(' - ')[0] : '');
};
const title = (s: Slot) => titleCase(s.subject || fromNotes(s.notes)?.[2] || s.notes || '');

const time = (value: string | null) => {
  if (!value) return '';
  const [h, m] = value.split(':').map(Number);
  return `${h % 12 || 12}.${String(m).padStart(2, '0')}${h < 12 ? 'AM' : 'PM'}`;
};

const para = (text: string, { bold = false, size = 18, align = AlignmentType.CENTER as (typeof AlignmentType)[keyof typeof AlignmentType], after = 0 } = {}) =>
  new Paragraph({ alignment: align, spacing: { after }, children: [new TextRun({ text, bold, size })] });

const cell = (lines: string[], width: number, o: { bold?: boolean; span?: number; merge?: 'restart' | 'continue'; size?: number; left?: boolean; borderless?: boolean } = {}) =>
  new TableCell({
    width: { size: width, type: WidthType.DXA },
    columnSpan: o.span,
    verticalMerge: o.merge === 'restart' ? VerticalMergeType.RESTART : o.merge === 'continue' ? VerticalMergeType.CONTINUE : undefined,
    verticalAlign: VerticalAlign.CENTER,
    borders: o.borderless ? NO_BORDERS : undefined,
    margins: { top: 40, bottom: 40, left: 60, right: 60 },
    children: (lines.length ? lines : ['']).map((t) => para(t, { bold: o.bold, size: o.size, align: o.left ? AlignmentType.LEFT : AlignmentType.CENTER })),
  });

async function letterhead(): Promise<(Paragraph | Table)[]> {
  const data = new Uint8Array(await (await fetch(HEADER_URL)).arrayBuffer());
  const bitmap = await createImageBitmap(new Blob([data], { type: 'image/jpeg' }));
  const width = 690;
  const third = Math.floor(WIDTH / 4);
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: 'jpg', data, transformation: { width, height: (width * bitmap.height) / bitmap.width } })] }),
    new Table({
      width: { size: WIDTH, type: WidthType.DXA }, columnWidths: [third, third, third, third],
      rows: [new TableRow({ children: ['Format No. NAC/TLP-06a', 'Rev. No. 01', 'Date 01-07-2024', 'Page 7 of 13'].map((t) => cell([t], third, { size: 16 })) })],
    }),
  ];
}

type Column = { label: string; time: string; period?: number; hour?: number; gap?: string };

function grid(columns: Column[], lessons: (day: string, column: Column) => string[]): Table {
  const dayWidth = 1150;
  const gapWidth = 560;
  const gaps = columns.filter((c) => c.gap).length;
  const hourWidth = Math.floor((WIDTH - dayWidth - gaps * gapWidth) / (columns.length - gaps));
  const widths = [dayWidth, ...columns.map((c) => (c.gap ? gapWidth : hourWidth))];
  const rows = [new TableRow({
    tableHeader: true,
    children: [cell(['PERIOD', 'DAY'], dayWidth, { bold: true, size: 16 }),
      ...columns.map((c, i) => cell(c.gap ? [c.gap] : [c.label, ...(c.time ? c.time.split('-') : [])], widths[i + 1], { bold: true, size: c.gap ? 12 : 15 }))],
  })];
  for (const day of DAYS) {
    const cells = [cell([day], dayWidth, { bold: true, size: 17 })];
    for (let i = 0; i < columns.length;) {
      if (columns[i].gap) { cells.push(cell([], gapWidth)); i++; continue; }
      const lines = lessons(day, columns[i]);
      let span = 1; // the same lesson in neighbouring hours is one wide cell, as on the paper sheet
      while (lines.length && i + span < columns.length && !columns[i + span].gap && lessons(day, columns[i + span]).join('|') === lines.join('|')) span++;
      cells.push(cell(lines, hourWidth * span, { span, size: 17 }));
      i += span;
    }
    rows.push(new TableRow({ cantSplit: true, children: cells }));
  }
  return new Table({ width: { size: WIDTH, type: WidthType.DXA }, columnWidths: widths, rows });
}

function subjectTable(slots: Slot[], last: string, lastValue: (s: Slot) => string): Table {
  const widths = [1400, 3900, 1500, WIDTH - 6800];
  const row = (values: string[], bold = false) => new TableRow({ cantSplit: true, children: values.map((v, i) => cell([v], widths[i], { bold, size: 17, left: i === 1 || i === 3 })) });
  const rows = [row(['Sub. Code', 'Sub. Title', 'Acronym', last], true)];
  for (const [heading, lab] of [['THEORY', false], ['PRACTICAL', true]] as const) {
    const seen = new Map<string, { s: Slot; values: Set<string> }>();
    for (const s of slots) {
      if (s.type === 'break' || isLab(s) !== lab || !acronym(s)) continue;
      const key = `${s.code || ''}|${acronym(s)}`;
      if (!seen.has(key)) seen.set(key, { s, values: new Set() });
      const value = lastValue(s);
      if (value) seen.get(key)!.values.add(value);
    }
    if (!seen.size) continue;
    rows.push(new TableRow({ children: [cell([heading], WIDTH, { bold: true, span: 4, size: 17 })] }));
    for (const { s, values } of seen.values()) {
      rows.push(row([s.code || '', title(s) + (lab ? ' Laboratory' : ''), acronym(s) + (lab ? ' LAB' : ''), [...values].join(', ')]));
    }
  }
  return new Table({ width: { size: WIDTH, type: WidthType.DXA }, columnWidths: widths, rows });
}

function signatures(): Table {
  const names = ['Time Table In charge', 'HOD', 'Vice Principal', 'Principal'];
  const w = Math.floor(WIDTH / 4);
  return new Table({
    width: { size: WIDTH, type: WidthType.DXA }, columnWidths: [w, w, w, w], borders: NO_BORDERS,
    rows: [new TableRow({ children: names.map((n) => cell([n], w, { bold: true, size: 19, borderless: true })) })],
  });
}

const person = (name: string | null, designation: string | null) => [name, designation].filter(Boolean).join(', ');
const semesterLine = (year: string | null, semester?: number) =>
  `For the Academic Year ${year || ''}${semester ? ` (${semester % 2 ? 'Odd' : 'Even'} Semester)` : ''}`;
const gapLine = () => new Paragraph({ spacing: { line: 120 } });

function classBody({ master, periods, slots }: any): { name: string; body: (Paragraph | Table)[] } {
  const all = slots as Slot[];
  let breakIds: number[] = [];
  try { breakIds = (typeof master.breakIds === 'string' ? JSON.parse(master.breakIds) : master.breakIds || []).map(Number).sort((a: number, b: number) => a - b); } catch { /* no breaks saved */ }
  const last = Math.max(...all.map((s) => s.period));
  const columns: Column[] = [];
  for (let id = 1; id <= last; id++) {
    const at = breakIds.indexOf(id);
    if (at !== -1) { columns.push({ label: '', time: '', gap: breakIds.length === 3 && at === 1 ? 'LUNCH' : 'BREAK' }); continue; }
    const s = all.find((x) => x.period === id && x.start) || (periods as { id: number; start: string; end: string }[]).find((p) => p.id === id);
    const hour = id - breakIds.filter((b) => b < id).length;
    columns.push({ label: ROMAN[hour] || String(hour), time: s?.start ? `${time(s.start)}-${time(s.end)}` : '', period: id });
  }
  const lessons = (day: string, c: Column) => {
    const here = all.filter((s) => s.day === day && s.period === c.period && s.type !== 'break');
    const names = [...new Set(here.map(acronym).filter(Boolean))];
    return names.length ? [names.join('/') + (here.some(isLab) ? ' LAB' : '')] : [];
  };
  const rooms = all.map((s) => s.room).filter(Boolean) as string[];
  const room = master.room || rooms.sort((a, b) => rooms.filter((r) => r === b).length - rooms.filter((r) => r === a).length)[0] || '';
  const from = master.effectiveFrom ? String(master.effectiveFrom).slice(0, 10).split('-').reverse().join('.') : '';
  return {
    name: `Class Timetable - ${master.className}`,
    body: [
      para('Individual Time Table (Class Wise)', { bold: true, size: 24 }),
      para(semesterLine(master.academicYear, master.semester), { bold: true, size: 20 }),
      para(`Department : ${master.department || ''}          Year/Semester : ${ROMAN[Math.ceil(master.semester / 2)] || ''}/${ROMAN[master.semester] || master.semester || ''}`, { bold: true, size: 20 }),
      para(`Room No. : ${room}          Effective Date/Rev. No. : ${from}/${master.revision || '00'}`, { bold: true, size: 20, after: 100 }),
      grid(columns, lessons),
      gapLine(),
      subjectTable(all, 'Faculty Name', (s) => person(s.faculty, s.designation)),
      para(`Name and Designation of the Class Coordinator: ${person(master.coordinator, master.coordinatorDesignation)}`, { size: 19, align: AlignmentType.LEFT, after: 60 }),
      para(`Assistant Class Coordinator: ${person(master.assistant, master.assistantDesignation)}`, { size: 19, align: AlignmentType.LEFT, after: 700 }),
      signatures(),
    ],
  };
}

function facultyBody({ faculty, academicYear, semester, slots }: any): { name: string; body: (Paragraph | Table)[] } {
  const all = slots as Slot[];
  const last = Math.max(7, ...all.map((s) => s.hour));
  // classes of different years have their breaks at different times, so a teacher's week is by hour number
  const columns: Column[] = Array.from({ length: last }, (_, i) => ({ label: ROMAN[i + 1] || String(i + 1), time: '', hour: i + 1 }));
  const lessons = (day: string, c: Column) => {
    const here = all.filter((s) => s.day === day && s.hour === c.hour && s.type !== 'break' && acronym(s));
    return [...new Set(here.flatMap((s) => [acronym(s) + (isLab(s) ? ' LAB' : ''), `(${s.className})`]))];
  };
  return {
    name: `Faculty Timetable - ${faculty.name}`,
    body: [
      para('Individual Time Table (Faculty Wise)', { bold: true, size: 24 }),
      para(semesterLine(academicYear, semester), { bold: true, size: 20 }),
      para(`Name : ${person(faculty.name, faculty.designation)}`, { bold: true, size: 20 }),
      para(`Department : ${faculty.department || ''}          Hours per week : ${new Set(all.filter((s) => s.type !== 'break').map((s) => `${s.day}|${s.hour}`)).size}`, { bold: true, size: 20, after: 100 }),
      grid(columns, lessons),
      gapLine(),
      subjectTable(all, 'Class', (s) => s.className || ''),
      para('', { after: 700 }),
      signatures(),
    ],
  };
}

export async function buildTimetable(kind: 'class' | 'faculty', data: unknown) {
  const { name, body } = kind === 'class' ? classBody(data) : facultyBody(data);
  const file = new Document({
    styles: { default: { document: { run: { font: 'Times New Roman' } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 500, bottom: 500, left: 720, right: 720 } } },
      children: [...(await letterhead()), ...body],
    }],
  });
  return { name: `${name.replace(/[^\w .()-]+/g, '_')}.docx`, blob: await Packer.toBlob(file) };
}

export async function downloadTimetable(kind: 'class' | 'faculty', data: unknown) {
  const { name, blob } = await buildTimetable(kind, data);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
