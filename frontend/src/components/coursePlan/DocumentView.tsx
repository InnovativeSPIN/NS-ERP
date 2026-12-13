import { useRef } from 'react';
import { FileText, Printer } from 'lucide-react';
import { dateText, type Column, type CoursePlan, type Field } from './api';
import { Letterhead, Watermark, PrintWatermark, LETTERHEAD_CSS, PRINT_CSS } from './Letterhead';

// Styles travel with the document, so the screen view and the printout look the same.
const CSS = `
.cp-doc { font-family: 'Times New Roman', serif; color: #000; background: #fff; font-size: 13px; line-height: 1.35; }
.cp-doc h1, .cp-doc h2, .cp-doc h3 { font-family: 'Times New Roman', serif; letter-spacing: normal; line-height: 1.35; }
.cp-doc h1 { font-size: 17px; font-weight: 700; text-align: center; margin: 0; }
.cp-doc h2 { font-size: 15px; font-weight: 700; text-align: center; margin: 10px 0 2px; }
.cp-doc h3 { font-size: 13px; font-weight: 700; margin: 12px 0 4px; }
.cp-doc p { margin: 2px 0; text-align: center; }
.cp-doc ol { margin: 2px 0 2px 22px; list-style: decimal; }
.cp-doc table { width: 100%; border-collapse: collapse; margin: 4px 0; }
.cp-doc th, .cp-doc td { border: 1px solid #000; padding: 3px 6px; text-align: left; vertical-align: middle; color: #000; }
.cp-doc th { font-weight: 700; }
.cp-doc thead th { text-align: center; }
.cp-doc table.numbered thead th:first-child, .cp-doc table.numbered tbody td:first-child { width: 7%; text-align: center; }
.cp-doc .matrix th, .cp-doc .matrix td { text-align: center; padding: 2px; font-size: 11px; }
.cp-doc .signatures { display: flex; justify-content: space-between; gap: 8px; margin-top: 48px; font-weight: 700; }
.cp-doc tr { page-break-inside: avoid; }
.cp-doc .page + .page { margin-top: 32px; }
.cp-doc .roll { table-layout: fixed; margin: 6px 0; font-family: Cambria, 'Times New Roman', serif; font-size: 14px; }
.cp-doc .roll th { height: 26px; }
.cp-doc .roll td { height: 19px; padding: 1px 10px; }
.cp-doc .roll td:nth-child(-n+2) { text-align: center; }
.cp-doc .roll thead { display: table-header-group; }
${LETTERHEAD_CSS}`;

function Rows({ columns, rows, blank = 0 }: { columns: Column[]; rows: Record<string, string>[]; blank?: number }) {
  const all = rows.length ? rows : Array.from({ length: blank }, () => ({} as Record<string, string>));
  return (
    <table className="numbered">
      <thead>
        <tr><th>S.No</th>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr>
      </thead>
      <tbody>
        {all.map((row, i) => (
          <tr key={i}>
            <td>{i + 1}</td>
            {columns.map((c) => <td key={c.key}>{c.type === 'date' ? dateText(row[c.key]) : row[c.key] || ' '}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Value({ field, data }: { field: Field; data: Record<string, any> }) {
  const value = data[field.key];
  if (field.kind === 'list') return <ol>{(value || []).filter(Boolean).map((v: string, i: number) => <li key={i}>{v}</li>)}</ol>;
  if (field.kind === 'table') return <Rows columns={field.columns as Column[]} rows={value || []} blank={2} />;
  if (field.kind === 'matrix') {
    const columns = field.columns as string[];
    const outcomes: Record<string, string>[] = data[field.rowsFrom as string] || [];
    return (
      <table className="matrix">
        <thead><tr><th>CO</th>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {outcomes.map((o, i) => (
            <tr key={i}><th>{o.code || `CO${i + 1}`}</th>{columns.map((c) => <td key={c}>{value?.[i]?.[c] || ''}</td>)}</tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (field.kind === 'choices') {
    return (
      <table className="matrix">
        <thead><tr>{field.items!.map((i) => <th key={i}>{i}</th>)}</tr></thead>
        <tbody><tr>{field.items!.map((i) => <td key={i}>{value?.[i] || ''}</td>)}</tr></tbody>
      </table>
    );
  }
  if (field.kind === 'checklist') {
    return (
      <table className="numbered">
        <thead><tr><th>S.No</th><th>Contents</th><th>Available</th></tr></thead>
        <tbody>
          {field.items!.map((item, i) => <tr key={item}><td>{i + 1}</td><td>{item}</td><td>{(value || []).includes(item) ? '✓' : ''}</td></tr>)}
        </tbody>
      </table>
    );
  }
  return <div style={{ whiteSpace: 'pre-wrap', marginLeft: 22 }}>{value || ''}</div>;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI', 'XXII', 'XXIII', 'XXIV', 'XXV'];

/** The filled-in course plan laid out like the college format, ready to export as PDF or Word. */
export function DocumentView({ plan }: { plan: CoursePlan }) {
  const ref = useRef<HTMLDivElement>(null);
  const { info, template, details, progress, lessons } = plan;
  const config = template.lessons;
  const year = `${info.academicYear} (${info.term} Semester)`;

  const word = async () => {
    if (!ref.current) return;
    const { exportWord } = await import('./exportWord'); // the Word library loads only when asked for
    await exportWord(ref.current, `${info.subjectCode} ${template.title}`);
  };

  const print = () => {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win || !ref.current) return;
    win.document.title = `${info.subjectCode} ${template.title}`;
    const style = win.document.createElement('style');
    style.textContent = `${CSS} body { margin: 0; } @page { size: A4; margin: 12mm; } ${PRINT_CSS}`;
    win.document.head.appendChild(style);
    win.document.body.appendChild(win.document.importNode(ref.current, true));
    win.focus();
    setTimeout(() => win.print(), 300);
  };

  // The same college header on every part of the document
  const heading = (title: string) => <Letterhead title={title} year={year} info={info} details={details} />;

  const signatures = (
    <div className="signatures">{template.signatures.map((s) => <span key={s}>{s}</span>)}</div>
  );

  // Sections in the order the format prints them. The course file leaf has its own page.
  const header = ['course_code', 'choice'];
  const details_ = template.details.filter((f) => !header.includes(f.key));
  const checklist = template.progress.find((f) => f.kind === 'checklist');
  const later = template.progress.filter((f) => f.kind !== 'checklist');
  // Reviewer and review tables follow the action plan in the project format; experiments follow the lesson plan
  let n = 0;
  const section = (title: string, body: React.ReactNode, key: string) => (
    <div key={key}>
      <h3>{ROMAN[n++]}. {title}</h3>
      {body}
    </div>
  );

  return (
    <div>
      <div className="flex flex-wrap justify-end gap-2 mb-3">
        <button type="button" onClick={word} className="inline-flex items-center gap-2 px-4 py-2 border border-[#511414] text-[#511414] text-sm font-semibold rounded-lg">
          <FileText className="w-4 h-4" /> Export Word
        </button>
        <button type="button" onClick={print} className="inline-flex items-center gap-2 px-4 py-2 bg-[#511414] hover:bg-[#511414] text-white text-sm font-semibold rounded-lg">
          <Printer className="w-4 h-4" /> Export PDF
        </button>
      </div>
      <style>{CSS}</style>
      <div className="bg-white rounded-xl shadow p-4 md:p-8 overflow-x-auto">
        <div ref={ref} className="cp-doc">
          <PrintWatermark />
          {checklist && (
            <div className="page" style={{ pageBreakAfter: 'always' }}>
              <Watermark />
              {heading(template.leafTitle)}
              <Value field={checklist} data={progress} />
              <h3>Review Particulars (verified by department audit in-charge)</h3>
              <Rows
                columns={['Date', 'Done by', 'Remarks', 'Signature'].map((c) => ({ key: c, label: c, type: 'text' as const }))}
                rows={[]}
                blank={3}
              />
              <div style={{ marginTop: 12 }}>Staff Alteration (If any): ______________________ from ______________.</div>
              {signatures}
            </div>
          )}

          <div className="page">
          <Watermark />
          {heading(template.title)}
          {details_.map((f) => section(f.label, <Value field={f} data={details} />, f.key))}

          {section(config.title, (
            <table className="numbered">
              <thead>
                <tr>
                  <th>S.No</th><th>Tentative Date</th><th>{config.topicLabel}</th><th>CO</th>
                  {config.showBtl && <th>BTL</th>}<th>Delivery Mode</th>{config.showReference && <th>Book no. &amp; Page no.</th>}
                  <th>No. of Periods</th><th>Cumulative Periods</th>
                </tr>
              </thead>
              <tbody>
                {lessons.map((row, i) => {
                  const columns = 7 + (config.showBtl ? 1 : 0) + (config.showReference ? 1 : 0);
                  const newUnit = row.unit_label && row.unit_label !== lessons[i - 1]?.unit_label;
                  return [
                    newUnit && <tr key={`u${row.id}`}><th colSpan={columns} style={{ textAlign: 'center' }}>{row.unit_label}</th></tr>,
                    <tr key={row.id}>
                      <td>{row.sno}</td><td>{dateText(row.tentative_date)}</td><td>{row.topic}</td><td>{row.co_number}</td>
                      {config.showBtl && <td>{row.btl}</td>}<td>{row.delivery_mode}</td>{config.showReference && <td>{row.reference_book}</td>}
                      <td>{row.periods_required}</td><td>{row.cumulative_periods}</td>
                    </tr>,
                  ];
                })}
                {!lessons.length && <tr><td colSpan={9}>No topics added yet.</td></tr>}
              </tbody>
            </table>
          ), 'lessons')}
          <div style={{ fontSize: 11 }}>{config.deliveryHelp}</div>

          {later.map((f) => section(f.label, <Value field={f} data={progress} />, f.key))}
          {signatures}
          </div>

          <div className="page" style={{ pageBreakBefore: 'always' }}>
            <Watermark />
            {heading(template.leafTitle)}
            <h2>NAME LIST</h2>
            <table className="roll">
              <colgroup><col style={{ width: '10%' }} /><col style={{ width: '30%' }} /><col style={{ width: '60%' }} /></colgroup>
              <thead><tr><th>S.NO</th><th>REGISTER NUMBER</th><th>NAME OF THE STUDENT</th></tr></thead>
              <tbody>
                {plan.students.map((student, i) => (
                  <tr key={student.registerNumber}><td>{i + 1}</td><td>{student.registerNumber}</td><td>{student.name}</td></tr>
                ))}
                {!plan.students.length && <tr><td colSpan={3}>No students are assigned to this class yet.</td></tr>}
                <tr><td /><td /><td /></tr>
              </tbody>
            </table>
            <div className="signatures"><span>STAFF IN CHARGE</span><span>HEAD OF THE DEPARTMENT</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}
