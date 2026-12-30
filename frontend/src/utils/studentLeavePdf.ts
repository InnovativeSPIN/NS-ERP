// The student leave form as a PDF: the same one for the student, everyone who approves it, and the Leave Admin.
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { addCollegeHeader } from '@/utils/collegeHeader';
import { printPdf } from '@/utils/printPdf';

const BLUE: [number, number, number] = [30, 80, 160];
const day = (v: string) => String(v).slice(0, 10).split('-').reverse().join('-');
const stamp = (v?: string | null) => (v ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '');

async function draw(doc: jsPDF, id: number | string) {
  const res = await fetch(`/api/v1/student-leaves/approvals/${id}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || 'The leave form could not be downloaded');
  const d = json.data;
  if (d.overall_status !== 'approved') throw new Error('The form can be downloaded once the HOD has approved the leave');
  const student = `${d.student?.firstName || ''} ${d.student?.lastName || ''}`.trim();
  const y = await addCollegeHeader(doc);
  doc.setFont('times', 'bold').setFontSize(15).setTextColor(...BLUE);
  doc.text('STUDENT LEAVE FORM', doc.internal.pageSize.getWidth() / 2, y + 4, { align: 'center' });
  const table = { theme: 'grid' as const, styles: { font: 'times', fontSize: 11, textColor: 20, lineColor: BLUE, lineWidth: 0.25 }, rowPageBreak: 'avoid' as const };
  autoTable(doc, {
    ...table,
    startY: y + 9,
    body: [
      ['Reference No.', `LEAVE-${new Date(d.createdAt).getFullYear()}-${d.id}`],
      ['Submitted On', stamp(d.createdAt)],
      ['Name', student],
      ['Roll No.', d.student?.rollNumber || d.student?.studentId || ''],
      ['Department / Class', [d.departmentName, [d.class?.name, d.class?.section].filter(Boolean).join(' ')].filter(Boolean).join(' / ')],
      ['Leave Type', `${d.leaveType}${d.leaveSubType ? ` (${d.leaveSubType})` : ''}`],
      ['From', day(d.startDate)],
      ['To', day(d.endDate)],
      ['Total Days', `${Number(d.totalDays)}`],
      ['Reason', d.reason],
      ['Document', d.attachment ? 'Attached in the ERP' : 'None'],
      ['Status', 'APPROVED'],
    ],
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 55 } },
  });
  // who approved, and the exact time
  const boxes: [string, string, string][] = [
    ['Student', student, stamp(d.createdAt)],
    ...(d.mentor_id ? [['Mentor', d.mentorApprover?.Name, stamp(d.mentor_approval_date)] as [string, string, string]] : []),
    ['Class Incharge', d.classInchargeApprover?.Name, stamp(d.class_incharge_approval_date)],
    ['HOD', d.deptAdminApprover?.Name, stamp(d.department_admin_approval_date)],
  ];
  autoTable(doc, {
    ...table,
    startY: (doc as any).lastAutoTable.finalY + 8,
    body: [boxes.map(([label]) => label)],
    styles: { ...table.styles, fontStyle: 'bold', halign: 'center', valign: 'bottom', minCellHeight: 30, cellWidth: 182 / boxes.length },
    didDrawCell: ({ cell, column }) => {
      const [, name, at] = boxes[column.index];
      const middle = cell.x + cell.width / 2;
      doc.setFont('times', 'normal').setFontSize(8).setTextColor(20);
      // the HOD alone signs with a picture, above the name and time
      const image = column.index === boxes.length - 1 ? d.signatures?.hod : null;
      let pictured = false;
      if (image) try {
        const p = doc.getImageProperties(image);
        const scale = Math.min((cell.width - 6) / p.width, 10 / p.height);
        doc.addImage(image, p.fileType, middle - (p.width * scale) / 2, cell.y + 2, p.width * scale, p.height * scale);
        pictured = true;
      } catch { /* the name and time still print */ }
      doc.text(name || '', middle, cell.y + (pictured ? 16 : 10), { align: 'center', maxWidth: cell.width - 3 });
      doc.text(at, middle, cell.y + (pictured ? 22 : 19), { align: 'center' });
    },
  });
  return `Student Leave Form - ${student} - ${d.startDate}.pdf`;
}

/** One form, or many in one file with each on its own page. */
export async function downloadStudentLeave(ids: (number | string) | (number | string)[], print = false) {
  const list = [ids].flat();
  const doc = new jsPDF();
  let name = '';
  for (const [i, id] of list.entries()) {
    if (i) doc.addPage();
    name = await draw(doc, id);
  }
  if (print) return printPdf(doc);
  doc.save(list.length > 1 ? 'approved-student-leave-forms.pdf' : name);
}
