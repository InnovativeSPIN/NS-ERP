// The college letterhead that goes on top of every downloaded or printed report.
import type jsPDF from 'jspdf';
import header from '@/assets/college-header.jpg';

export const HEADER_URL = header;

const load = () => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('The college header image could not be loaded'));
  img.src = header;
});

/** Draws the header across the top of the current page and returns the y (mm) where content can start. */
export async function addCollegeHeader(doc: jsPDF, top = 8) {
  const img = await load();
  const page = doc.internal.pageSize.getWidth();
  const width = Math.min(190, page - 20);
  const height = (img.naturalHeight * width) / img.naturalWidth;
  doc.addImage(img, 'JPEG', (page - width) / 2, top, width, height, 'college-header', 'FAST');
  return top + height + 6;
}

// A CSV file cannot hold a picture, so it gets the same header as text.
export const CSV_HEADER = [
  'Theni Melapettai Hindu Nadargal Uravinmurai',
  'NADAR SARASWATHI COLLEGE OF ENGINEERING & TECHNOLOGY',
  'Approved by AICTE, New Delhi | Affiliated to Anna University, Chennai',
  'Accredited by NAAC with "A" Grade | Recognized under Section 2(f) of the UGC Act, 1956',
  'An ISO 9001:2015 Certified Institution',
  'Vadapudupatti, Annanji (PO), Theni - 625 531',
].map((line) => `"${line.replace(/"/g, '""')}"`).join('\r\n') + '\r\n\r\n';
