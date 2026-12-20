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
  signatures: { applicant: string | null; hod: string | null; vice: string | null; principal: string | null };
};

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

function drawSignature(doc: jsPDF, image: string | null, cell: { x: number; y: number; width: number; height: number }) {
  if (!image) return;
  const p = doc.getImageProperties(image);
  const scale = Math.min((cell.width - 6) / p.width, (cell.height - 8) / p.height);
  const w = p.width * scale;
  const h = p.height * scale;
  doc.addImage(image, p.fileType, cell.x + (cell.width - w) / 2, cell.y + 1, w, h);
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

/** Boxes with a label at the bottom and, where there is one, the signature above it. */
function signatureRows(doc: jsPDF, startY: number, rows: [string, string | null][][], height: number) {
  autoTable(doc, {
    ...base,
    startY,
    body: rows.map((r) => r.map(([label]) => b(label, { halign: 'center', valign: 'bottom', minCellHeight: height }))),
    columnStyles: { 0: { cellWidth: 62 }, 1: { cellWidth: 62 }, 2: { cellWidth: 62 } },
    didDrawCell: (d) => { if (d.section === 'body') drawSignature(doc, rows[d.row.index][d.column.index][1], d.cell); },
  });
}

const lastY = (doc: jsPDF) => (doc as any).lastAutoTable.finalY as number;

async function build({ form, applicant, summary, signatures: s, byPrincipal }: StaffFormData) {
  const principalRow: [string, string | null][] = [['Signature of the Applicant', s.applicant], ['Principal', s.principal], ['Secretary', null]];
  const doc = new jsPDF();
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
      styles: { ...base.styles, minCellHeight: 9 },
      // the covering staff sign beside their names
      didDrawCell: (c) => { const sign = c.section === 'body' && c.column.index === 3 && alternates[c.row.index]?.signature; if (sign) drawSignature(doc, sign, { x: c.cell.x + c.cell.width * 0.6, y: c.cell.y, width: c.cell.width * 0.4, height: c.cell.height + 6 }); },
    });
    workTable(doc, d.departmentWork);
    signatureRows(doc, lastY(doc), [byPrincipal ? principalRow : [['Staff Signature', s.applicant], ['HOD', s.hod], ['Principal', s.principal]]], 28);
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
          [b('Casual Leave (CL)'), String(summary.clYear), String(summary.clThisMonth + summary.overallCl), part(form.split?.cl)],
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
      styles: { ...base.styles, fontSize: 9, minCellHeight: 9 },
      didDrawCell: (c) => { const sign = c.section === 'body' && c.column.index === 4 && rows[c.row.index]?.signature; if (sign) drawSignature(doc, sign, { x: c.cell.x, y: c.cell.y, width: c.cell.width, height: c.cell.height + 6 }); },
    });
    workTable(doc, d.departmentWork);
    signatureRows(doc, lastY(doc), byPrincipal ? [principalRow] : [
      [['Signature of the Applicant', s.applicant], ['HOD', s.hod], ['Vice Principal', s.vice]],
      [['Principal', s.principal], ['Joint Secretary', null], ['Secretary', null]],
    ], d.departmentWork?.length ? 18 : 23);
  }
  return doc;
}

export async function downloadStaffForm(id: number, print = false) {
  const res = await fetch(`/api/v1/staff-leave/forms/${id}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || 'The form could not be downloaded');
  const data = json.data as StaffFormData;
  const doc = await build(data);
  if (print) printPdf(doc);
  else doc.save(`${FORMS[data.form.kind].title} - ${data.applicant.name} - ${data.form.from_date}.pdf`);
}
