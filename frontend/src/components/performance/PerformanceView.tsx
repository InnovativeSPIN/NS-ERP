import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { api } from '@/hooks/useLiveData';
import PastAccessPanel, { PastAccess } from './PastAccessPanel';

interface Subject {
  subjectId: number; code: string; name: string; credits: number; internal1: number | null; internal2: number | null;
  total: number | null; grade: string | null; status: string | null; attempts: number; attendance: number | null;
}
interface Semester {
  semester: number; year: number; academicYear: string; className: string | null; outcome: string; gpa: number | null;
  arrears: number; creditsEarned: number; attendance: number | null; recorded: boolean; subjects: Subject[];
}
interface Performance {
  student: { name: string; rollNumber: string; batch: string; semester: number; status: string };
  summary: { currentOnly?: boolean; cgpa: number; arrears: number; creditsEarned: number; attendance: number | null };
  semesters: Semester[];
  pastAccess?: PastAccess | null;
}

const show = (v: number | string | null, suffix = '') => (v === null || v === '' ? '—' : `${v}${suffix}`);
const low = (v: number | null) => (v !== null && v < 80 ? 'text-red-600 font-semibold' : '');

/** Every year and semester of one student. `studentId` is "me" for the signed-in student. */
export default function PerformanceView({ studentId, onAccessRequested, hideAccessPanel }: { studentId: string | number; onAccessRequested?: () => void; hideAccessPanel?: boolean }) {
  const [data, setData] = useState<Performance | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    setData(null);
    setError('');
    api(`/performance/${studentId}`).then((r) => setData(r.data)).catch((e) => setError(e.message));
  }, [studentId]);

  if (error) return <p className="p-4 text-sm text-red-600">{error}</p>;
  if (!data) return <p className="p-4 text-sm text-gray-500">Loading performance…</p>;

  const cards = [
    ['CGPA', data.summary.cgpa.toFixed(2)],
    ['Standing arrears', data.summary.arrears],
    ['Credits earned', data.summary.creditsEarned],
    [data.summary.currentOnly ? 'Attendance this semester' : 'Overall attendance', show(data.summary.attendance, '%')],
  ];

  return (
    <div className="space-y-4 text-gray-900">
      {data.pastAccess && !hideAccessPanel && <PastAccessPanel key={studentId} access={data.pastAccess} onRequested={onAccessRequested} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-xl border bg-white p-4 shadow-sm">
            <p className="text-xs text-gray-500">{label}</p>
            <p className="mt-1 text-2xl font-bold">{value}</p>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
        <table className="w-full min-w-[640px] whitespace-nowrap text-left text-sm">
          <thead className="bg-gray-50 text-xs text-gray-500">
            <tr>{['Semester', 'Academic year', 'Class', 'GPA', 'Arrears', 'Attendance', 'Status'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {data.semesters.map((s) => (
              <Fragment key={s.semester}>
                <tr className="border-t">
                  <td className="px-3 py-2">
                    <button type="button" disabled={!s.recorded} aria-expanded={open === s.semester}
                      onClick={() => setOpen(open === s.semester ? null : s.semester)}
                      className="flex items-center gap-1 font-semibold disabled:font-normal disabled:text-gray-400">
                      {open === s.semester ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      Year {s.year} · Sem {s.semester}
                    </button>
                  </td>
                  <td className="px-3 py-2">{s.academicYear}</td>
                  {s.recorded ? (
                    <>
                      <td className="px-3 py-2">{show(s.className)}</td>
                      <td className="px-3 py-2">{show(s.gpa)}</td>
                      <td className={`px-3 py-2 ${s.arrears ? 'text-red-600 font-semibold' : ''}`}>{s.gpa === null ? '—' : s.arrears}</td>
                      <td className={`px-3 py-2 ${low(s.attendance)}`}>{show(s.attendance, '%')}</td>
                    </>
                  ) : (
                    <td className="px-3 py-2 text-gray-400" colSpan={4}>Not recorded</td>
                  )}
                  <td className="px-3 py-2">{s.outcome}</td>
                </tr>
                {open === s.semester && (
                  <tr className="border-t bg-gray-50">
                    <td colSpan={7} className="p-3">
                      <table className="w-full text-left text-xs">
                        <thead className="text-gray-500">
                          <tr>{['Subject', 'Internal 1', 'Internal 2', 'Total', 'Grade', 'Attendance'].map((h) => <th key={h} className="px-2 py-1 font-medium">{h}</th>)}</tr>
                        </thead>
                        <tbody>
                          {s.subjects.map((x) => (
                            <tr key={x.subjectId} className="border-t">
                              <td className="px-2 py-1">{x.code} · {x.name}{x.attempts > 1 && <span className="ml-1 text-amber-700">(attempt {x.attempts})</span>}</td>
                              <td className="px-2 py-1">{show(x.internal1)}</td>
                              <td className="px-2 py-1">{show(x.internal2)}</td>
                              <td className="px-2 py-1">{show(x.total)}</td>
                              <td className={`px-2 py-1 ${x.status === 'fail' ? 'text-red-600 font-semibold' : ''}`}>{show(x.grade)}</td>
                              <td className={`px-2 py-1 ${low(x.attendance)}`}>{show(x.attendance, '%')}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
