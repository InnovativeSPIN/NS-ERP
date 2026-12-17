// The college letterhead for documents and spreadsheets built on the server.
import fs from 'fs';
import { AlignmentType, ImageRun, Paragraph } from 'docx';

const image = fs.readFileSync(new URL('../assets/college-header.jpg', import.meta.url));

export const headerParagraph = (width = 620) => new Paragraph({
  alignment: AlignmentType.CENTER,
  spacing: { after: 120 },
  children: [new ImageRun({ type: 'jpg', data: image, transformation: { width, height: Math.round(width * 489 / 2000) } })],
});

/** The same header as text rows, for Excel files (SheetJS cannot place a picture). */
export const headerRows = [
  ['Theni Melapettai Hindu Nadargal Uravinmurai'],
  ['NADAR SARASWATHI COLLEGE OF ENGINEERING & TECHNOLOGY'],
  ['Approved by AICTE, New Delhi | Affiliated to Anna University, Chennai'],
  ['Accredited by NAAC with "A" Grade | Recognized under Section 2(f) of the UGC Act, 1956'],
  ['An ISO 9001:2015 Certified Institution'],
  ['Vadapudupatti, Annanji (PO), Theni - 625 531'],
  [],
];
