import { CSV_HEADER } from '@/utils/collegeHeader';
import { useEffect, useState } from 'react';
import { api } from '@/hooks/useLiveData';
import PerformanceView from '@/components/performance/PerformanceView';

interface Options { periods: { academicYear: string; semester: number }[]; departments: { id: number; name: string }[] }
interface Student { id: number; rollNumber: string; name: string; semesterNow: number | string; attendance: number | null; internalAverage: number | null; passed: number | null; failed: number | null; gpa: number | null; leaves: number | null }
interface ClassRow { className: string; code: string; subject: string; faculty: string | null; topics: number; covered: number }

const field = 'mt-1 block rounded-md border border-gray-300 bg-white px-3 py-2 text-sm';
const button = 'rounded-lg border bg-white px-4 py-2 text-sm font-medium text-gray-800 disabled:opacity-50';
const show = (v: unknown, unit = '') => (v === null || v === undefined ? '—' : `${v}${unit}`);
const HEADINGS = ['Roll number', 'Name', 'Semester now', 'Attendance %', 'Internal average', 'Subjects passed', 'Subjects failed', 'GPA', 'Leaves'];
const cells = (s: Student) => [s.rollNumber, s.name, s.semesterNow, s.attendance, s.internalAverage, s.passed, s.failed, s.gpa, s.leaves];
const csvCell = (v: unknown) => {
  const text = String(v ?? '');
  // a leading =, +, - or @ would be run as a formula by a spreadsheet
  return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

/** Records of semesters students have moved on from. Admins only; the server enforces it. */
export default function PastRecords() {
  const [options, setOptions] = useState<Options>({ periods: [], departments: [] });
  const [period, setPeriod] = useState('');
  const [department, setDepartment] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<{ students: Student[]; classes: ClassRow[] } | null>(null);
  const [error, setError] = useState('');
  const [student, setStudent] = useState<Student | null>(null);

  useEffect(() => {
    api('/past-records/options').then((r) => setOptions(r.data)).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    setData(null);
    setStudent(null);
    setError('');
    if (!period || !department) return;
    const [academicYear, semester] = period.split('|');
    api(`/past-records?academicYear=${academicYear}&semester=${semester}&departmentId=${department}`)
      .then((r) => setData(r.data)).catch((e) => setError(e.message));
  }, [period, department]);

  const rows = (data?.students || []).filter((s) => `${s.rollNumber} ${s.name}`.toLowerCase().includes(search.trim().toLowerCase()));

  const download = () => {
    const csv = [HEADINGS, ...rows.map(cells)].map((r) => r.map(csvCell).join(',')).join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + CSV_HEADER + csv], { type: 'text/csv' }));
    link.download = `past-records-${period.replace('|', '-sem')}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <div className="space-y-4 text-gray-900">
      <div>
        <h1 className="text-2xl font-bold">Past Records</h1>
        <p className="text-sm text-gray-500">Semesters that students have moved on from. Visible to admins only.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4">
        <label className="text-sm font-medium">Academic year and semester
          <select className={field} value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="">Choose</option>
            {options.periods.map((p) => <option key={`${p.academicYear}|${p.semester}`} value={`${p.academicYear}|${p.semester}`}>{p.academicYear}, semester {p.semester}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Department
          <select className={field} value={department} onChange={(e) => setDepartment(e.target.value)}>
            <option value="">Choose</option>
            {options.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Student
          <input className={field} placeholder="Name or roll number" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <button type="button" className={button} disabled={!rows.length} onClick={download}>Download CSV</button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {period && department && !data && !error && <p className="text-sm text-gray-500">Loading…</p>}
      {data && !rows.length && <p className="rounded-xl border bg-white p-4 text-sm text-gray-500">No past records for this choice.</p>}

      {rows.length > 0 && (
        <div className="max-h-[60vh] overflow-auto rounded-xl border bg-white">
          <table className="w-full min-w-[760px] whitespace-nowrap text-left text-sm">
            <thead className="sticky top-0 bg-gray-50 text-xs text-gray-500">
              <tr>{[...HEADINGS, ''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className="border-t">
                  {cells(s).map((value, i) => <td key={HEADINGS[i]} className="px-3 py-2">{show(value)}</td>)}
                  <td className="px-3 py-2"><button type="button" className="font-medium text-primary underline" onClick={() => setStudent(s)}>All semesters</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.classes.length > 0 && (
        <div className="overflow-auto rounded-xl border bg-white">
          <h2 className="px-3 pt-3 font-semibold">Classes closed by promotion</h2>
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs text-gray-500"><tr>{['Class', 'Subject', 'Faculty', 'Lesson plan topics covered'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {data.classes.map((c) => (
                <tr key={`${c.className}|${c.code}|${c.faculty}`} className="border-t">
                  <td className="px-3 py-2">{c.className}</td><td className="px-3 py-2">{c.code} — {c.subject}</td>
                  <td className="px-3 py-2">{show(c.faculty)}</td><td className="px-3 py-2">{c.covered} of {c.topics}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {student && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{student.name} ({student.rollNumber})</h2>
            <button type="button" className={button} onClick={() => setStudent(null)}>Close</button>
          </div>
          <PerformanceView studentId={student.id} />
        </section>
      )}
    </div>
  );
}
