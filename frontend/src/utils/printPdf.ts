// Opens the browser's print box for a jsPDF document.
import type jsPDF from 'jspdf';

export function printPdf(doc: jsPDF | Blob) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  frame.src = URL.createObjectURL(doc instanceof Blob ? doc : doc.output('blob'));
  frame.onload = () => frame.contentWindow?.print();
  document.body.appendChild(frame);
}
