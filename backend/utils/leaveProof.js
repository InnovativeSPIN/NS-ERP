// The supporting document of a leave / on-duty form, and joining it to the form's PDF.
import { PDFDocument } from 'pdf-lib';
import ErrorResponse from './errorResponse.js';

export const MAX_PROOF = 5 * 1024 * 1024;
const DATA_URL = /^data:(application\/pdf|image\/png|image\/jpeg);base64,([A-Za-z0-9+/]+=*)$/;

async function addPages(out, mime, bytes) {
  if (mime === 'application/pdf') {
    const source = await PDFDocument.load(bytes);
    for (const page of await out.copyPages(source, source.getPageIndices())) out.addPage(page);
    return;
  }
  const image = mime === 'image/png' ? await out.embedPng(bytes) : await out.embedJpg(bytes);
  const page = out.addPage([595.28, 841.89]); // A4
  const size = image.scaleToFit(page.getWidth() - 56, page.getHeight() - 56);
  page.drawImage(image, { x: (page.getWidth() - size.width) / 2, y: page.getHeight() - 28 - size.height, width: size.width, height: size.height });
}

/** `{ name, data }` from the screen, checked: a PDF, PNG or JPG that can really be joined to the form. */
export async function readProof(input) {
  const [, mime, data] = DATA_URL.exec(String(input?.data || '')) || [];
  if (!mime) throw new ErrorResponse('The proof must be a PDF, PNG or JPG file', 400);
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length > MAX_PROOF) throw new ErrorResponse('The proof file must be 5 MB or less', 400);
  try {
    await addPages(await PDFDocument.create(), mime, bytes);
  } catch {
    throw new ErrorResponse('That proof file cannot be read. A password protected PDF cannot be used.', 400);
  }
  return { name: String(input.name || 'proof').slice(0, 200), mime, data };
}

const readPdf = (bytes) => PDFDocument.load(bytes).catch(() => { throw new ErrorResponse('The form PDF could not be read', 400); });

/** Several forms drawn one after another: each one's proof goes in after its own pages. forms: [{ pages, proof }] */
export async function insertProofs(formsPdf, forms) {
  const source = await readPdf(formsPdf);
  if (forms.reduce((n, f) => n + f.pages, 0) !== source.getPageCount()) throw new ErrorResponse('The pages do not match the forms', 400);
  const out = await PDFDocument.create();
  const pages = await out.copyPages(source, source.getPageIndices());
  for (const { pages: count, proof } of forms) {
    pages.splice(0, count).forEach((page) => out.addPage(page));
    if (proof) await addPages(out, proof.mime, Buffer.from(proof.data, 'base64'));
  }
  return Buffer.from(await out.save());
}

/** The form's PDF followed by the proof, as one PDF. */
export async function appendProof(formPdf, proof) {
  const out = await readPdf(formPdf);
  await addPages(out, proof.mime, Buffer.from(proof.data, 'base64'));
  return Buffer.from(await out.save());
}
