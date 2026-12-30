// The course plan document as a real .docx. It is read off the page that is on screen, so the Word
// file follows DocumentView and there is no second layout to keep in step.
import {
  AlignmentType, BorderStyle, Document, Header, HorizontalPositionRelativeFrom, ImageRun, Packer, Paragraph, Table, TableCell,
  TableRow, TextRun, VerticalPositionRelativeFrom, WidthType,
} from 'docx';

const WIDTH = 10546; // A4 less 12 mm margins, in twentieths of a point
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };

type Block = Paragraph | Table;

const bytes = async (src: string) => new Uint8Array(await (await fetch(src)).arrayBuffer());

function paragraphs(el: Element, text: string): Paragraph[] {
  const style = getComputedStyle(el);
  const align = style.textAlign === 'center' ? AlignmentType.CENTER : style.textAlign === 'right' ? AlignmentType.RIGHT : undefined;
  return text.split('\n').map((line) => new Paragraph({
    alignment: align,
    children: [new TextRun({ text: line, bold: Number(style.fontWeight) >= 600, size: Math.round(parseFloat(style.fontSize) * 1.5) })],
  }));
}

async function image(img: HTMLImageElement, width: number) {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [new ImageRun({ type: /\.jpe?g($|\?)|^data:image\/jpeg/.test(img.src) ? 'jpg' : 'png', data: await bytes(img.src), transformation: { width, height: (width * img.naturalHeight) / img.naturalWidth } })],
  });
}

/** Side-by-side parts (the college name beside the logo, the signatures) become a table without borders. */
async function row(el: Element, width: number): Promise<Table> {
  const parts = Array.from(el.children);
  const logo = parts[0]?.tagName === 'IMG' ? 1200 : 0;
  const share = Math.floor((width - logo) / (parts.length - (logo ? 1 : 0)));
  const widths = parts.map((_, i) => (logo && i === 0 ? logo : share));
  const cells = await Promise.all(parts.map(async (part, i) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA },
    borders: NO_BORDERS,
    children: part instanceof HTMLImageElement ? [await image(part, 72)] : await blocks(part, widths[i] - 120),
  })));
  return new Table({ width: { size: width, type: WidthType.DXA }, columnWidths: widths, borders: NO_BORDERS, rows: [new TableRow({ children: cells })] });
}

async function table(el: HTMLTableElement, width: number): Promise<Table> {
  const rows = Array.from(el.rows);
  const count = Array.from(rows[0]?.cells || []).reduce((n, c) => n + c.colSpan, 0) || 1;
  const cols = Array.from(el.querySelectorAll<HTMLElement>(':scope > colgroup > col')).map((c) => parseFloat(c.style.width));
  // no colgroup: the column widths the page shows, read off a row that has every column
  const full = rows.find((r) => r.cells.length === count);
  const read = full && el.offsetWidth ? Array.from(full.cells, (c) => (c.offsetWidth / el.offsetWidth) * 100) : Array(count).fill(100 / count);
  // Word pads cells more than the page does, so short codes such as "C.1" need a minimum width
  const floored = read.map((p) => Math.max(p, Math.min(6, 100 / count)));
  const total = floored.reduce((a, b) => a + b, 0);
  const shown = floored.map((p) => (p * 100) / total);
  const percent = cols.length === count ? cols : shown;
  const widths = percent.map((p) => Math.floor((width * p) / 100));

  const busy: number[] = []; // rows still covered by a cell above, per column
  const out: TableRow[] = [];
  for (const tr of rows) {
    let at = 0;
    const cells: TableCell[] = [];
    const covered = busy.map((n) => n > 0);
    busy.forEach((n, i) => { if (n > 0) busy[i] = n - 1; });
    for (const td of Array.from(tr.cells)) {
      while (covered[at]) at++;
      const size = widths.slice(at, at + td.colSpan).reduce((a, b) => a + b, 0);
      for (let i = at; i < at + td.colSpan; i++) if (td.rowSpan > 1) busy[i] = td.rowSpan - 1;
      at += td.colSpan;
      const children = await blocks(td, size - 160);
      cells.push(new TableCell({
        width: { size, type: WidthType.DXA },
        columnSpan: td.colSpan,
        rowSpan: td.rowSpan,
        margins: { top: 20, bottom: 20, left: 80, right: 80 },
        // Word needs a paragraph at the end of every cell
        children: children.length && !(children.at(-1) instanceof Table) ? children : [...children, new Paragraph('')],
      }));
    }
    out.push(new TableRow({ cantSplit: true, tableHeader: tr.parentElement?.tagName === 'THEAD', children: cells }));
  }
  return new Table({ width: { size: width, type: WidthType.DXA }, columnWidths: widths, rows: out });
}

async function blocks(el: Element, width: number): Promise<Block[]> {
  if (!el.children.length) return el.textContent?.trim() ? paragraphs(el, el.textContent) : [];
  const out: Block[] = [];
  for (const child of Array.from(el.children)) {
    if (child instanceof HTMLImageElement) {
      if (!child.classList.contains('watermark')) out.push(await image(child, child.classList.contains('college-header') ? Math.min(child.width || 660, Math.floor(width / 15)) : 72));
    } else if (child instanceof HTMLTableElement) {
      // an empty line keeps two tables from merging into one in Word
      out.push(await table(child, width), ...(child.parentElement?.closest('table') ? [] : [new Paragraph({ spacing: { line: 120 } })]));
    } else if (child.tagName === 'OL') {
      Array.from(child.children).forEach((li, i) => out.push(...paragraphs(li, `${i + 1}. ${li.textContent}`)));
    } else if (getComputedStyle(child).display === 'flex') {
      // the room above the signatures, to sign in
      const gap = parseFloat(getComputedStyle(child).marginTop) * 15;
      if (gap) out.push(new Paragraph({ spacing: { before: Math.round(gap) } }));
      out.push(await row(child, width));
    } else if (child.tagName !== 'STYLE') {
      out.push(...(await blocks(child, width)));
    }
  }
  return out;
}

/** The faded college emblem behind every page. */
async function watermark(root: HTMLElement): Promise<Header | undefined> {
  const img = root.querySelector<HTMLImageElement>('img.watermark');
  if (!img?.naturalWidth) return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const context = canvas.getContext('2d')!;
  context.globalAlpha = 0.12;
  context.drawImage(img, 0, 0);
  const width = 560;
  return new Header({
    children: [new Paragraph({
      children: [new ImageRun({
        type: 'png',
        data: await bytes(canvas.toDataURL('image/png')),
        transformation: { width, height: (width * img.naturalHeight) / img.naturalWidth },
        floating: {
          behindDocument: true,
          horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, align: 'center' },
          verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, align: 'center' },
        },
      })],
    })],
  });
}

export async function exportWord(root: HTMLElement, name: string) {
  const header = await watermark(root);
  // each .page of the view starts a new page
  const sections = await Promise.all(Array.from(root.querySelectorAll(':scope > .page')).map(async (page) => ({
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 680, bottom: 680, left: 680, right: 680, header: 0 } } },
    headers: header ? { default: header } : undefined,
    children: await blocks(page, WIDTH),
  })));
  const file = new Document({ styles: { default: { document: { run: { font: 'Times New Roman' } } } }, sections });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await Packer.toBlob(file));
  link.download = `${name.replace(/[^\w .()-]+/g, '_')}.docx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
