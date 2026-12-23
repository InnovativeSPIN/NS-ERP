// The college timetable sheet (NAC/TLP-06a) as a PDF, drawn from the sheet the server builds.
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import logoUrl from '@/assets/college-logo.jpg';

export type Sheet = {
  kind: 'class' | 'faculty'; fileName: string; title: string; year: string;
  info: [[string, string], [string, string]][];
  columns: { label?: string; start?: string; end?: string; gap?: string; time?: string }[];
  rows: { day: string; cells: { text?: string; span: number; gap?: boolean }[] }[];
  subjects: { head: string[]; groups: { title: string; rows: string[][] }[] };
  notes: string[]; signs: string[];
  letterhead: string[]; formBox: [string, string][];
};

const M = 10; // margin, mm
const W = 210 - 2 * M;
const line = 0.25;

const loadLogo = () => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('The college logo could not be loaded'));
  img.src = logoUrl;
});

/** The header box of the college form. Returns where the content below it starts. */
async function headerBox(doc: jsPDF, sheet: Sheet, top: number) {
  const logoW = 30; const tableW = 46; const h = 28; const titleH = 7;
  const centre = M + logoW + (W - logoW - tableW) / 2;
  doc.rect(M, top, W, h + titleH);
  doc.line(M, top + h, M + W, top + h);
  doc.line(M + W - tableW, top, M + W - tableW, top + h);
  const img = await loadLogo();
  const w = logoW - 4;
  const lh = (img.naturalHeight * w) / img.naturalWidth;
  doc.addImage(img, 'JPEG', M + 2, top + (h - lh) / 2, w, lh);
  sheet.letterhead.forEach((t, i) => {
    doc.setFont('times', i === 1 ? 'bold' : 'normal');
    doc.setFontSize(i === 1 ? 12 : 9);
    // never wider than its box
    while (doc.getTextWidth(t) > W - logoW - tableW - 2 && doc.getFontSize() > 6) doc.setFontSize(doc.getFontSize() - 0.25);
    doc.text(t, centre, top + 5 + i * 5, { align: 'center' });
  });
  doc.setFont('times', 'normal'); doc.setFontSize(9);
  sheet.formBox.forEach(([label, value], i) => {
    const y = top + (i * h) / 4;
    doc.rect(M + W - tableW, y, 20, h / 4);
    doc.rect(M + W - tableW + 20, y, tableW - 20, h / 4);
    doc.text(label, M + W - tableW + 1.5, y + 4.7);
    doc.text(value, M + W - tableW + 21.5, y + 4.7);
  });
  doc.setFont('times', 'bolditalic'); doc.setFontSize(11);
  doc.text(sheet.title, 105, top + h + 4.8, { align: 'center' });
  return top + h + titleH;
}

export async function sheetPdf(sheet: Sheet): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFont('times', 'normal');
  doc.setLineWidth(line);
  let y = (await headerBox(doc, sheet, 8)) + 5;

  doc.setFont('times', 'bold');
  doc.setFontSize(10.5); doc.text(sheet.year, 105, y, { align: 'center' }); y += 7;
  doc.setFontSize(10);
  for (const [[a, b], [c, d]] of sheet.info) {
    if (a) doc.text(`${a} : ${b}`, M + 4, y);
    // a teacher's list of rooms can need a second line
    const right = c ? doc.splitTextToSize(`${c} : ${d}`, W / 2 - 10) as string[] : [];
    doc.text(right, 105 + 8, y);
    y += Math.max(1, right.length) * 5.5;
  }
  y += 2;

  // the week
  const { columns, rows } = sheet;
  const dayW = 22; const gapW = 9;
  const gaps = columns.filter((c) => c.gap).length;
  const hourW = (W - dayW - gaps * gapW) / (columns.length - gaps);
  const x0 = columns.map((_, i) => M + dayW + columns.slice(0, i).reduce((s, c) => s + (c.gap ? gapW : hourW), 0));
  const headH = 15; const rowH = rows.length > 6 ? 12 : 14;
  doc.rect(M, y, dayW, headH);
  doc.line(M, y, M + dayW, y + headH);
  doc.setFontSize(7.5); doc.text('PERIOD', M + dayW - 1.5, y + 4, { align: 'right' }); doc.text('DAY', M + 1.5, y + headH - 2);
  columns.forEach((c, i) => {
    const w = c.gap ? gapW : hourW;
    doc.rect(x0[i], y, w, headH);
    if (c.gap) return;
    doc.setFont('times', 'bold'); doc.setFontSize(9); doc.text(c.label || '', x0[i] + w / 2, y + 4.5, { align: 'center' });
    if (c.start) { doc.setFontSize(7); doc.text(`${c.start} -`, x0[i] + w / 2, y + 8.5, { align: 'center' }); doc.text(c.end || '', x0[i] + w / 2, y + 12, { align: 'center' }); }
  });
  const top = y + headH;
  rows.forEach((row, r) => {
    const ry = top + r * rowH;
    doc.rect(M, ry, dayW, rowH);
    doc.setFont('times', 'bold'); doc.setFontSize(9); doc.text(row.day, M + dayW / 2, ry + rowH / 2 + 1.2, { align: 'center' });
    let col = 0;
    for (const c of row.cells) {
      if (!c.gap) {
        const w = hourW * c.span;
        doc.rect(x0[col], ry, w, rowH);
        doc.setFont('times', 'normal');
        // wrap the text to the box, and shrink it until every line fits inside
        let size = 9; let lines: string[] = []; let lh = 0;
        for (; size >= 5; size -= 0.5) {
          doc.setFontSize(size);
          lines = (c.text || '').split('\n').flatMap((t) => doc.splitTextToSize(t, w - 1.6) as string[]);
          lh = size * 0.3528 * 1.15;
          if (lines.length * lh <= rowH - 1.6) break;
        }
        const at = ry + rowH / 2 - (lines.length * lh) / 2 + lh * 0.75;
        lines.forEach((t, k) => doc.text(t, x0[col] + w / 2, at + k * lh, { align: 'center' }));
      }
      col += c.span;
    }
  });
  columns.forEach((c, i) => {
    if (!c.gap) return;
    doc.rect(x0[i], top, gapW, rows.length * rowH);
    doc.setFont('times', 'bold'); doc.setFontSize(7.5);
    const label = `${c.gap} ${c.time}`;
    // turned text starts at its bottom end and reads upwards
    doc.text(label, x0[i] + gapW / 2 + 1.1, top + (rows.length * rowH) / 2 + doc.getTextWidth(label) / 2, { angle: 90 });
  });
  y = top + rows.length * rowH + 7;

  // subjects
  const body: any[] = [];
  for (const g of sheet.subjects.groups) {
    body.push([{ content: g.title, colSpan: 4, styles: { halign: 'center', fontStyle: 'bold' } }]);
    body.push(...g.rows);
  }
  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, theme: 'grid',
    head: [sheet.subjects.head], body,
    styles: { font: 'times', fontSize: 9, textColor: 0, lineColor: 0, lineWidth: line, cellPadding: 1.2, valign: 'middle' },
    headStyles: { fillColor: 255, textColor: 0, fontStyle: 'bold', halign: 'center' },
    columnStyles: { 0: { cellWidth: 24, halign: 'center' }, 1: { cellWidth: 70 }, 2: { cellWidth: 24, halign: 'center' } },
  });
  y = ((doc as any).lastAutoTable?.finalY ?? y) + 6;

  doc.setFont('times', 'normal'); doc.setFontSize(10);
  if (y > 262) { doc.addPage(); y = 20; }
  for (const n of sheet.notes) { doc.text(n, M + 2, y); y += 5; }
  y = Math.max(y + 16, 278);
  if (y > 285) { doc.addPage(); y = 40; }
  doc.setFont('times', 'bold');
  const n = sheet.signs.length;
  sheet.signs.forEach((sign, i) => doc.text(sign, M + 4 + (i * (W - 8)) / Math.max(1, n - 1), y, { align: i === 0 ? 'left' : i === n - 1 ? 'right' : 'center' }));
  return doc;
}
