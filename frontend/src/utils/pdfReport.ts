import { recordDownload } from '@/utils/recordDownload';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { addCollegeHeader } from '@/utils/collegeHeader';

export interface PdfTable { heading?: string; head: string[]; rows: (string | number)[][] }

// Builds and saves a PDF of one or more tables, entirely in the browser
export const downloadTablePdf = async (title: string, filename: string, tables: PdfTable[], landscape = false, signs?: string[]) => {
  const doc = new jsPDF(landscape ? 'landscape' : 'portrait');
  const top = await addCollegeHeader(doc);
  doc.setFontSize(14);
  doc.text(title, 14, top + 4);
  doc.setFontSize(9);
  doc.text(`Generated on ${new Date().toLocaleString()}`, 14, top + 10);
  let y = top + 16;
  for (const table of tables) {
    if (table.heading) {
      doc.setFontSize(11);
      doc.text(table.heading, 14, y + 2);
      y += 5;
    }
    autoTable(doc, { startY: y, head: [table.head], body: table.rows, theme: 'grid', styles: { fontSize: 8 } });
    y = (doc as any).lastAutoTable.finalY + 8;
  }
  if (signs) {
    // room to sign, on a new page if the last table left none
    const { width, height } = doc.internal.pageSize;
    if (y + 20 > height) { doc.addPage(); y = 20; }
    doc.setFontSize(10);
    signs.forEach((label, i) => doc.text(label, 14 + ((width - 28) / signs.length) * (i + 0.5), y + 16, { align: 'center' }));
  }
  doc.save(filename);
  recordDownload(filename);
};
