// A blank course file (Word) built from the same template the course plan form and printout use,
// handed out until the super admin uploads the college's own Word file for that kind.
import { Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, HeadingLevel, WidthType, AlignmentType } from 'docx';
import { TEMPLATES } from './coursePlanTemplates.js';

const para = (text, opts = {}) => new Paragraph({ children: [new TextRun({ text, bold: opts.bold, size: opts.size })], heading: opts.heading, alignment: opts.alignment, spacing: { before: 80, after: 40 } });
const cell = (text = '', bold = false) => new TableCell({ children: [para(text, { bold, size: 18 })] });
const grid = (headers, blankRows = 3, firstColumn = []) => new Table({
  width: { size: 100, type: WidthType.PERCENTAGE },
  rows: [
    new TableRow({ tableHeader: true, children: headers.map((h) => cell(h, true)) }),
    ...Array.from({ length: Math.max(blankRows, firstColumn.length) }, (_, i) => new TableRow({ children: headers.map((_h, c) => cell(c === 0 ? firstColumn[i] || '' : '')) })),
  ],
});

const fieldBlock = (field) => {
  const title = para(field.label, { bold: true, heading: HeadingLevel.HEADING_3 });
  if (field.kind === 'table') return [title, grid(field.columns.map((c) => c.label), 4)];
  if (field.kind === 'matrix') return [title, grid(['CO', ...field.columns], 5)];
  if (field.kind === 'choices') return [title, grid(['Item', ...field.options], field.items.length, field.items)];
  if (field.kind === 'checklist') return [title, grid(['Content', 'Available'], field.items.length, field.items)];
  if (field.kind === 'list') return [title, ...[1, 2, 3, 4, 5].map((n) => para(`${n}. `))];
  return [title, para(field.default || '_______________________________________________')];
};

const lessonTable = (lessons) => grid(['S.No', lessons.groupLabel, lessons.topicLabel, 'Periods', 'CO', ...(lessons.showBtl ? ['BTL'] : []), 'Delivery', ...(lessons.showReference ? ['Reference'] : []), 'Date'], 8);

export const blankCourseFile = async (templateKey) => {
  const t = TEMPLATES[templateKey];
  const children = [
    para('NADAR SARASWATHI COLLEGE OF ENGINEERING AND TECHNOLOGY', { bold: true, size: 26, alignment: AlignmentType.CENTER }),
    para(t.leafTitle, { bold: true, size: 24, alignment: AlignmentType.CENTER }),
    para(`Format No. ${t.formats?.leaf.number || t.format}    Rev. No. ${t.formats?.leaf.revision || t.revision}`, { alignment: AlignmentType.CENTER }),
    para('Staff name: ____________________   Course / Subject code & name: ____________________   Class: ________   Academic year: ________'),
    ...(t.syllabus ? [para('SYLLABUS', { bold: true, size: 22, alignment: AlignmentType.CENTER }), ...t.syllabus.flatMap(fieldBlock)] : []),
    ...t.details.flatMap(fieldBlock),
    ...(t.lessons ? [para(t.lessons.title, { bold: true, heading: HeadingLevel.HEADING_3 }), lessonTable(t.lessons)] : []),
    ...t.progress.flatMap(fieldBlock),
    para(' '),
    para(t.signatures.join('                    '), { bold: true }),
  ];
  return Packer.toBuffer(new Document({ sections: [{ children }] }));
};
