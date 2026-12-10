import { useEffect, useState } from 'react';
import { MainLayout } from '../components/layout/MainLayout';
import PerformanceView from '@/components/performance/PerformanceView';
import PastAccessPanel, { PastAccess as Access } from '@/components/performance/PastAccessPanel';
import { api, useLiveData } from '@/hooks/useLiveData';

interface Student { id: number; rollNumber: string; name: string; semester: number; batch: string; status: string }
interface Request { id: number; reason: string; status: string; createdAt: string; expiresAt: string | null }
interface Mine { access: Access | null; requests: Request[] }

const badge: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800', approved: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-700', expired: 'bg-gray-200 text-gray-700',
};
const yearOf = (semester: number) => Math.ceil(semester / 2);
const field = 'mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2';

export default function PastAccess() {
  const [mine, reload] = useLiveData<Mine>('/past-access/mine', { access: null, requests: [] });
  const [students] = useLiveData<Student[]>('/past-access/students', []);
  const [search, setSearch] = useState('');
  const [year, setYear] = useState('');
  const [semester, setSemester] = useState('');
  const [studentId, setStudentId] = useState<number | null>(null);

  // the Super Admin may decide, or the day may end, while this page is open
  useEffect(() => {
    const timer = setInterval(reload, 30000);
    return () => clearInterval(timer);
  }, [reload]);

  const text = search.trim().toLowerCase();
  const shown = students.filter((s) =>
    (!text || s.rollNumber.toLowerCase().includes(text) || s.name.toLowerCase().includes(text))
    && (!year || yearOf(s.semester) === Number(year))
    && (!semester || s.semester === Number(semester)));
  const selected = students.find((s) => s.id === studentId);

  return (
    <MainLayout>
      <div className="space-y-6 text-gray-900">
        <div>
          <h1 className="text-2xl font-bold">Past Records Access</h1>
          <p className="text-gray-500">With the Super Admin's permission you can view the past semesters of every student of your department for one day.</p>
        </div>

        {mine.access && <PastAccessPanel key={mine.access.status ?? 'none'} access={mine.access} onRequested={reload} />}

        <section className="space-y-3 rounded-xl border bg-white p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <label className="text-sm font-medium text-gray-700">
              Search
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Register number or name" className={field} />
            </label>
            <label className="text-sm font-medium text-gray-700">
              Year
              <select value={year} onChange={(e) => setYear(e.target.value)} className={field}>
                <option value="">All years</option>
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>Year {n}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-gray-700">
              Semester
              <select value={semester} onChange={(e) => setSemester(e.target.value)} className={field}>
                <option value="">All semesters</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>Semester {n}</option>)}
              </select>
            </label>
          </div>
          <p className="text-xs text-gray-500">{shown.length} of {students.length} students</p>
          <ul className="max-h-72 divide-y overflow-auto rounded-lg border text-sm">
            {!shown.length && <li className="px-3 py-2 text-gray-500">No students match.</li>}
            {shown.map((s) => (
              <li key={s.id} className={`flex items-center justify-between gap-2 px-3 py-2 ${s.id === studentId ? 'bg-gray-100' : ''}`}>
                <span>{s.rollNumber} · {s.name} <span className="text-gray-500">({s.batch}, {s.status === 'graduated' ? 'graduated' : `year ${yearOf(s.semester)}, semester ${s.semester}`})</span></span>
                <button type="button" className="font-medium text-primary" onClick={() => setStudentId(s.id)}>View</button>
              </li>
            ))}
          </ul>
        </section>

        {selected && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-bold">{selected.rollNumber} · {selected.name}</h2>
              <button type="button" className="text-sm font-medium text-primary" onClick={() => setStudentId(null)}>Close student</button>
            </div>
            {/* reloaded when permission starts or ends */}
            <PerformanceView key={`${selected.id}-${mine.access?.granted}`} studentId={selected.id} hideAccessPanel />
          </section>
        )}

        <section className="space-y-3 rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">My requests</h2>
            <button type="button" className="text-sm font-medium text-primary" onClick={reload}>Refresh</button>
          </div>
          {!mine.requests.length && <p className="text-sm text-gray-500">No requests yet.</p>}
          {mine.requests.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              <p className="text-gray-700">{r.reason} · asked {new Date(r.createdAt).toLocaleString()}
                {r.status === 'approved' && r.expiresAt && ` · open until ${new Date(r.expiresAt).toLocaleString()}`}</p>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge[r.status] || ''}`}>{r.status}</span>
            </div>
          ))}
        </section>
      </div>
    </MainLayout>
  );
}
