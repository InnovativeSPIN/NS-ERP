import type { CourseInfo } from './api';
import { HEADER_URL } from '@/utils/collegeHeader';
import watermark from './college-watermark.jpg?inline';

// The college header picture, with the format number box and course details under it. Used on every part of every course plan.
// Its text and format numbers are fixed by the college; do not vary them by subject type.

export const LETTERHEAD_CSS = `
.cp-doc .page { position: relative; }
.cp-doc .watermark { position: absolute; left: 50%; top: 480px; width: 90%; max-width: 710px; transform: translate(-50%, -50%); opacity: 0.12; pointer-events: none; }
.cp-doc .watermark-print { display: none; }
.cp-doc table.letterhead { table-layout: fixed; margin-bottom: 8px; }
.cp-doc table.letterhead th { font-weight: 700; text-align: left; }
.cp-doc .letterhead td, .cp-doc .letterhead th { vertical-align: middle; padding: 1px 5px; line-height: 1.2; }
/* no taller than the four-row format box beside it, to leave room for the signatures */
.cp-doc .letterhead img.college-header { display: block; width: auto; height: 92px; max-width: 100%; margin: 2px auto; object-fit: contain; }
.cp-doc table.letterhead th.right { text-align: right; }
.cp-doc table.letterhead th.center { text-align: center; }
`;

// On paper one watermark sits in the middle of every printed page
export const PRINT_CSS = `
.cp-doc .watermark { display: none; }
.cp-doc .watermark-print { display: block; position: fixed; top: 50%; }
.cp-doc table.letterhead { font-size: 11.5px; }
.cp-doc .letterhead img.college-header { height: 76px; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
`;

export function Watermark() {
  return <img className="watermark" src={watermark} alt="" aria-hidden="true" />;
}

// Place once per document: a second copy would print on top of the first and darken it
export function PrintWatermark() {
  return <img className="watermark watermark-print" src={watermark} alt="" aria-hidden="true" />;
}

// One grid for every header row, so the vertical lines run straight and the format box
// sits in the top right corner, exactly above Strength / Credit: label, value, label, value, label, value.
const COLUMNS = [15, 24, 15, 18, 14, 14];
export type FormatNumbers = { number: string; revision: string; date: string; pages: string };
const DEFAULT_FORMAT: FormatNumbers = { number: 'NAC/TLP-08a', revision: '06', date: '10.03.2026', pages: '01' };

export function Letterhead({ title, year, info, details, codeLabel = 'Course Code / Subject Code / Choice', nameLabel = 'Subject Name', format = DEFAULT_FORMAT }: {
  format?: FormatNumbers;
  codeLabel?: string;
  nameLabel?: string;
  title: string;
  year: string;
  info: CourseInfo;
  details: Record<string, any>;
}) {
  // the staff member writes the number of pages in by hand
  const FORMAT = [['Format No.', format.number], ['Rev. No.', format.revision], ['Date', format.date], ['Total Pages', '']];
  return (
    <>
      <table className="letterhead">
        <colgroup>{COLUMNS.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
        <tbody>
          {FORMAT.map(([label, value], i) => (
            <tr key={label}>
              {i === 0 && <td colSpan={4} rowSpan={FORMAT.length}><img className="college-header" src={HEADER_URL} alt="Nadar Saraswathi College of Engineering & Technology" /></td>}
              <th style={{ whiteSpace: 'nowrap' }}>{label}</th>
              <th style={{ whiteSpace: 'nowrap' }}>{value}</th>
            </tr>
          ))}
          <tr><th colSpan={6} className="center">{title}</th></tr>
          <tr><th colSpan={6} className="center">For the Academic Year {year}</th></tr>
          <tr>
            <th>Staff Name</th><td>{info.staffName}</td>
            <th>Dept. / Designation</th><td>{info.designation}</td>
            <th>Strength</th><td>{info.strength}</td>
          </tr>
          <tr>
            <th>Course / Branch</th><td>{info.department}</td>
            <th>Year / Semester</th><td>{info.yearSemester}</td>
            <th>Credit</th><td>{info.credits}</td>
          </tr>
          <tr>
            <th>{codeLabel}</th>
            <td>{[details.course_code, info.subjectCode, details.choice].filter(Boolean).join(' / ')}</td>
            <th>{nameLabel}</th><td colSpan={3}>{info.subjectName} ({info.className})</td>
          </tr>
        </tbody>
      </table>
    </>
  );
}
