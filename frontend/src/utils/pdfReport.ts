import { recordDownload } from '@/utils/recordDownload';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface PdfTable { heading?: string; head: string[]; rows: (string | number)[][] }

// Builds and saves a PDF of one or more tables, entirely in the browser
export const downloadTablePdf = (title: string, filename: string, tables: PdfTable[], landscape = false) => {
  const doc = new jsPDF(landscape ? 'landscape' : 'portrait');
  doc.setFontSize(14);
  doc.text(title, 14, 16);
  doc.setFontSize(9);
  doc.text(`Generated on ${new Date().toLocaleString()}`, 14, 22);
  let y = 28;
  for (const table of tables) {
    if (table.heading) {
      doc.setFontSize(11);
      doc.text(table.heading, 14, y + 2);
      y += 5;
    }
    autoTable(doc, { startY: y, head: [table.head], body: table.rows, theme: 'grid', styles: { fontSize: 8 } });
    y = (doc as any).lastAutoTable.finalY + 8;
  }
  doc.save(filename);
  recordDownload(filename);
};
