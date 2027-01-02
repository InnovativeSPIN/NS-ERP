// The college's staff leave, on-duty and permission forms, filled in, as a PDF.
import { printPdf } from '@/utils/printPdf';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { addCollegeHeader } from '@/utils/collegeHeader';

type Part = { days: number; dates: string[] };
type StaffFormData = {
  form: { id: number; kind: 'cl' | 'od' | 'permission'; from_date: string; to_date: string; status: string; createdAt: string; details: any; split?: { cl: Part; lop: Part } };
  applicant: { code: string | null; name: string; designation: string | null; department: string | null };
  summary: { clYear: number; overallCl: number; clThisMonth: number; lopYear: number; odYear: number };
  byPrincipal?: boolean;
  signed: Record<'applicant' | 'hod' | 'vice' | 'principal', Signed | null> & { fcse?: Signed | null };
  signatures?: Partial<Record<'hod' | 'fcse' | 'vice' | 'principal', string | null>>;
  hasProof?: boolean;
  office?: { by: string; at: string } | null;
  earlyReturn?: { from: string; to: string; by: string; at: string } | null;
};
type Signed = { at: string | null; by: string };
type Cell = { x: number; y: number; width: number; height: number };

const day = (iso: string) => iso.split('-').reverse().join('-');
const FORMS = {
  cl: { title: 'STAFF LEAVE FORM', no: 'NSP / LF - 01', date: '01.07.2024' },
  od: { title: 'STAFF ON-DUTY FORM', no: 'NSP / ON - 01', date: '01.07.2024' },
  permission: { title: 'Staff Permission Form', no: 'NSP / MPF - 01', date: '11.07.2024' },
};
const BLUE: [number, number, number] = [30, 80, 160];
const base = {
  theme: 'grid' as const,
  styles: { font: 'times', fontSize: 10, textColor: 20, lineColor: BLUE, lineWidth: 0.25, valign: 'middle' as const },
  margin: { left: 12, right: 12 },
  // a split row has no index, so its signature box cannot be drawn
  rowPageBreak: 'avoid' as const,
};
const b = (content: string, extra: object = {}) => ({ content, styles: { fontStyle: 'bold' as const, textColor: BLUE, ...extra } });

/** The signature picture where there is one, then who approved and when. `foot` is the room the label under it takes. */
function drawSigned(doc: jsPDF, cell: Cell, signed?: Signed | null, image?: string | null, foot = 8) {
  if (!signed?.at) return;
  const bottom = cell.y + cell.height - foot + 2;
  // a damaged picture is left out; it must not stop the whole form
  if (image) try {
    const p = doc.getImageProperties(image);
    const scale = Math.min((cell.width - 6) / p.width, (cell.height - foot - 6) / p.height);
    doc.addImage(image, p.fileType, cell.x + (cell.width - p.width * scale) / 2, bottom - 6 - p.height * scale, p.width * scale, p.height * scale);
  } catch { /* the name and time still print */ }
  const before = { size: doc.getFontSize(), color: doc.getTextColor() };
  doc.setFontSize(6.5).setTextColor(20);
  if (signed.by) doc.text(signed.by, cell.x + cell.width / 2, bottom - 3, { align: 'center', maxWidth: cell.width - 2 });
  doc.text(signed.at, cell.x + cell.width / 2, bottom, { align: 'center' });
  doc.setFontSize(before.size).setTextColor(before.color);
}

/** A covering colleague's line: only that they agreed. */
function drawApprovedBy(doc: jsPDF, cell: Cell, name: string) {
  const before = { size: doc.getFontSize(), color: doc.getTextColor() };
  doc.setFontSize(8).setTextColor(20);
  doc.text(`Approved by ${name}`, cell.x + cell.width / 2, cell.y + cell.height / 2, { align: 'center', baseline: 'middle', maxWidth: cell.width - 2 });
  doc.setFontSize(before.size).setTextColor(before.color);
}

/** The optional department work handed over; nothing is drawn when the form has none. */
function workTable(doc: jsPDF, works: { name: string; description: string; faculty: string }[] | undefined) {
  if (!works?.length) return;
  autoTable(doc, {
    ...base, startY: lastY(doc),
    head: [[{ content: 'Department Work Alteration', colSpan: 3, styles: { halign: 'center' } }], ['Work', 'Description', 'Allocated Staff']],
    headStyles: { fillColor: [222, 232, 248], textColor: BLUE },
    body: works.map((w) => [w.name, w.description, w.faculty]),
    styles: { ...base.styles, fontSize: 9 },
    columnStyles: { 0: { cellWidth: 50 }, 2: { cellWidth: 50 } },
  });
}

/** Boxes with a label at the bottom and, once that person has approved, their name and the time above it. */
function signatureRows(doc: jsPDF, startY: number, rows: [string, (Signed | null)?, (string | null)?][][], height: number) {
  autoTable(doc, {
    ...base,
    startY,
    body: rows.map((r) => r.map(([label]) => b(label, { halign: 'center', valign: 'bottom', minCellHeight: height }))),
    columnStyles: { 0: { cellWidth: 62 }, 1: { cellWidth: 62 }, 2: { cellWidth: 62 } },
    didDrawCell: (d) => { if (d.section === 'body') { const [, signed, image] = rows[d.row.index][d.column.index]; drawSigned(doc, d.cell, signed, image); } },
  });
}

const lastY = (doc: jsPDF) => (doc as any).lastAutoTable.finalY as number;

async function build({ form, applicant, summary, signed: t, signatures: s = {}, byPrincipal, office, earlyReturn }: StaffFormData, doc = new jsPDF()) {
  const principalRow: [string, (Signed | null)?, (string | null)?][] = [['Signature of the Applicant', t.applicant], ['Principal', t.principal, s.principal], ['Secretary']];
  const meta = FORMS[form.kind];
  const d = form.details;
  let y = await addCollegeHeader(doc, 6);
  doc.setFont('times', 'bold').setFontSize(15).setTextColor(...BLUE);
  doc.text(meta.title, 105, y, { align: 'center' });
  const made = new Date(form.createdAt);
  autoTable(doc, {
    ...base, startY: y + 3,
    styles: { ...base.styles, fontSize: 8.5 },
    body: [
      [b('Format No.'), meta.no, b('Rev. No.'), '01', b('Date'), meta.date],
      [b('Form No.'), String(form.id), b('Submitted on'), made.toLocaleDateString('en-GB').replace(/\//g, '-'), b('Time of Submission'), made.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })],
    ],
  });
  y = lastY(doc);
  const alternates: any[] = d.alternates || [];
  const dates = form.from_date === form.to_date ? day(form.from_date) : `${day(form.from_date)} to ${day(form.to_date)}`;

  if (form.kind === 'permission') {
    const [out, back] = d.slot === 'morning' ? ['9.30 AM', '10.30 AM'] : ['3.45 PM', '4.45 PM'];
    autoTable(doc, {
      ...base, startY: y,
      body: [
        [b('Name'), applicant.name, b('Date'), day(form.from_date)],
        [b('Designation'), applicant.designation || '', b('Time Out'), out],
        [b('Department'), applicant.department || '', b('Time In'), back],
        [b('Purpose'), { content: d.purpose, colSpan: 3, styles: { minCellHeight: 20, valign: 'top' } }],
      ],
      columnStyles: { 0: { cellWidth: 32 }, 2: { cellWidth: 28 }, 3: { cellWidth: 38 } },
    });
    autoTable(doc, {
      ...base, startY: lastY(doc),
      head: [[{ content: 'Class Alteration Details', colSpan: 4, styles: { halign: 'center' } }], ['Class', 'Period', 'Subject', 'Altered Staff']],
      headStyles: { fillColor: [222, 232, 248], textColor: BLUE },
      body: (alternates.length ? alternates : [{}]).map((a: any) => [a.className || '', a.period || '', a.subject || '', a.faculty || '']),
      styles: { ...base.styles, minCellHeight: 13 },
      // beside each name, that the colleague agreed
      didDrawCell: (c) => {
        const a = c.section === 'body' && c.column.index === 3 ? alternates[c.row.index] : null;
        if (a?.faculty && (a.accepted || a.signedAt)) drawApprovedBy(doc, { x: c.cell.x + c.cell.width * 0.6, y: c.cell.y, width: c.cell.width * 0.4, height: c.cell.height }, a.faculty);
      },
    });
    workTable(doc, d.departmentWork);
    signatureRows(doc, lastY(doc), [byPrincipal ? principalRow : [['Staff Signature', t.applicant], ['HOD', t.hod, s.hod], ...(t.fcse ? [['Head / FCSE', t.fcse, s.fcse] as (typeof principalRow)[number]] : []), ...(t.vice ? [['Vice Principal', t.vice, s.vice] as (typeof principalRow)[number]] : []), ['Principal', t.principal, s.principal]]], 28);
  } else {
    autoTable(doc, {
      ...base, startY: y,
      body: [
        [b('Faculty Code'), applicant.code || '', b('Faculty Name'), applicant.name],
        [b('Department'), applicant.department || '', b('Designation'), applicant.designation || ''],
      ],
      columnStyles: { 0: { cellWidth: 30 }, 1: { cellWidth: 40 }, 2: { cellWidth: 32 } },
    });
    if (form.kind === 'cl') {
      const need = (type: string) => (d.leaveType === type ? `${d.days} day${d.days > 1 ? 's' : ''}: ${dates}` : '');
      // casual leave runs out into loss of pay: each row lists its own dates
      const part = (p?: Part) => (p?.days ? `${p.days} day${p.days > 1 ? 's' : ''}: ${p.dates.map(day).join(', ')}` : '');
      autoTable(doc, {
        ...base, startY: lastY(doc),
        head: [['', 'Leave availed this year (Days)', 'Leave in credit (Days)', 'Leave required (No. of days with date)']],
        headStyles: { fillColor: [255, 255, 255], textColor: BLUE, lineColor: BLUE, lineWidth: 0.25, halign: 'center' },
        body: [
          [b('Casual Leave (CL)'), String(summary.clYear), String(summary.overallCl), part(form.split?.cl)],
          [b('Special Leave / Vacation Leave'), '', '', need('Special')],
          [b('Medical Leave (ML)'), '', '', need('ML')],
          [b('Loss of Pay (LOP)'), String(summary.lopYear), '', part(form.split?.lop)],
        ],
        columnStyles: { 0: { cellWidth: 52 }, 1: { cellWidth: 36, halign: 'center' }, 2: { cellWidth: 32, halign: 'center' } },
      });
      autoTable(doc, {
        ...base, startY: lastY(doc),
        body: [
          [{ content: `Reason for Leave : ${d.purpose}`, styles: { minCellHeight: 17, valign: 'top' } }],
          [{ content: `Address with Phone No. While on Leave : ${d.address || ''}`, styles: { minCellHeight: 19, valign: 'top' } }],
        ],
      });
    } else {
      autoTable(doc, {
        ...base, startY: lastY(doc),
        body: [
          [{ content: 'Details of ON-DUTY', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold', textColor: BLUE } }],
          [`Date : ${dates}  (${d.days} day${d.days > 1 ? 's' : ''})`, `Place : ${d.place || ''}`],
          [{ content: `Purpose : ${d.purpose}`, colSpan: 2, styles: { minCellHeight: 24, valign: 'top' } }],
          [{ content: `(For office use Only)\nOD Availed during this Calendar year (Days) : ${summary.odYear}\nOD in Credit (Days) :`, colSpan: 2 }],
        ],
        columnStyles: { 0: { cellWidth: 93 } },
      });
    }
    const rows = [...alternates, ...Array(Math.max(0, (d.departmentWork?.length ? 2 : 5) - alternates.length)).fill({})];
    autoTable(doc, {
      ...base, startY: lastY(doc),
      head: [[{ content: 'Alternate Arrangement for Classes', colSpan: 5, styles: { halign: 'center' } }], ['Date', 'Period', 'Class', 'Alternate Faculty Name', 'Signature of Alternate Faculty']],
      headStyles: { fillColor: [222, 232, 248], textColor: BLUE },
      body: rows.map((a: any) => [a.date ? day(a.date) : '', a.period || '', a.className || '', a.faculty || '', '']),
      styles: { ...base.styles, fontSize: 9, minCellHeight: alternates.length ? 11 : 9 },
      didDrawCell: (c) => {
        const a = c.section === 'body' && c.column.index === 4 ? rows[c.row.index] : null;
        if (a?.faculty && (a.accepted || a.signedAt)) drawApprovedBy(doc, c.cell, a.faculty);
      },
    });
    workTable(doc, d.departmentWork);
    // the two rows give up a little height rather than drop the Principal's box onto a second page
    const room = (doc.internal.pageSize.getHeight() - 14.5 - lastY(doc)) / 2;
    signatureRows(doc, lastY(doc), byPrincipal ? [principalRow] : [
      [['Signature of the Applicant', t.applicant], ['HOD', t.hod, s.hod], ...(t.fcse ? [['Head / FCSE', t.fcse, s.fcse] as (typeof principalRow)[number]] : []), ['Vice Principal', t.vice, s.vice]],
      [['Principal', t.principal, s.principal], ['Joint Secretary'], ['Secretary']],
    ], room >= 18 ? Math.min(23, room) : 23);
  }
  // the leave office's approval, and any days given back afterwards
  const dmy = (iso: string) => iso.split('-').reverse().join('-');
  const notes = [
    office && `Approved by the Leave Office: ${office.by}, ${office.at}`,
    earlyReturn && `Leave from ${dmy(earlyReturn.from)} to ${dmy(earlyReturn.to)} cancelled. Approved by ${earlyReturn.by}, ${earlyReturn.at}`,
  ].filter(Boolean) as string[];
  let at = lastY(doc) + 6;
  for (const note of notes) {
    if (at > 290) { doc.addPage(); at = 20; }
    doc.setFont('times', 'bold').setFontSize(9).setTextColor(20).text(note, 12, at);
    at += 5;
  }
  return doc;
}

async function formData(id: number) {
  const res = await fetch(`/api/v1/staff-leave/forms/${id}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || 'The form could not be downloaded');
  return json.data as StaffFormData;
}

/** The server's copy of a drawn PDF with the proofs joined in. */
async function joined(path: string, doc: jsPDF) {
  const res = await fetch(`/api/v1/staff-leave/forms/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: doc.output('arraybuffer') });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'The proof could not be added to the form');
  return res.blob();
}

function saveBlob(file: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Many approved forms in one file: each starts on its own page and is followed by its proof. */
export async function downloadStaffForms(ids: number[], print = false) {
  const doc = new jsPDF();
  const parts: string[] = [];
  let proofs = false;
  for (const [i, id] of ids.entries()) {
    const data = await formData(id);
    const before = i ? doc.getNumberOfPages() : 0;
    if (i) doc.addPage();
    await build(data, doc);
    parts.push(`${id}:${doc.getNumberOfPages() - before}`);
    proofs = proofs || !!data.hasProof;
  }
  const file = proofs ? await joined(`pdf?forms=${parts.join(',')}`, doc) : doc.output('blob');
  if (print) return printPdf(file);
  saveBlob(file, 'approved-leave-forms.pdf');
}

export async function downloadStaffForm(id: number, print = false) {
  const data = await formData(id);
  const doc = await build(data);
  const name = `${FORMS[data.form.kind].title} - ${data.applicant.name} - ${data.form.from_date}.pdf`;
  // a form with a proof comes back from the server as one PDF: the form, then the proof
  const file = data.hasProof ? await joined(`${id}/pdf`, doc) : doc.output('blob');
  if (print) return printPdf(file);
  saveBlob(file, name);
}
