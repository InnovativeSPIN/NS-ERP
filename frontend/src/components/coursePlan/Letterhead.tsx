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
.cp-doc .letterhead img.college-header { display: block; width: 100%; max-width: 720px; height: auto; margin: 2px auto; }
.cp-doc table.letterhead th.right { text-align: right; }
.cp-doc table.letterhead th.center { text-align: center; }
`;

// On paper one watermark sits in the middle of every printed page
export const PRINT_CSS = `
.cp-doc .watermark { display: none; }
.cp-doc .watermark-print { display: block; position: fixed; top: 50%; }
.cp-doc table.letterhead { font-size: 11.5px; }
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
// sits exactly above Strength / Credit: label, value, label, value, label, value.
const COLUMNS = [15, 24, 15, 18, 14, 14];
export type FormatNumbers = { number: string; revision: string; date: string; pages: string };
const DEFAULT_FORMAT: FormatNumbers = { number: 'NAC/TLP-08a', revision: '03', date: '01-07-2024', pages: '01' };

export function Letterhead({ title, year, info, details, codeLabel = 'Course Code / Subject Code / Choice', nameLabel = 'Subject Name', format = DEFAULT_FORMAT }: {
  format?: FormatNumbers;
  codeLabel?: string;
  nameLabel?: string;
  title: string;
  year: string;
  info: CourseInfo;
  details: Record<string, any>;
}) {
  const FORMAT = [['Format No.', format.number], ['Rev. No.', format.revision], ['Date', format.date], ['Total Pages', format.pages]];
  return (
    <>
      <table className="letterhead">
        <colgroup>{COLUMNS.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
        <tbody>
          <tr><td colSpan={6}><img className="college-header" src={HEADER_URL} alt="Nadar Saraswathi College of Engineering & Technology" /></td></tr>
          {FORMAT.map(([label, value]) => (
            <tr key={label}>
              <th colSpan={4} className="right">{label}</th>
              <th style={{ whiteSpace: 'nowrap' }} colSpan={2}>{value}</th>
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
