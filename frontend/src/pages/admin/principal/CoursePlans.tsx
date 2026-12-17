import { CSV_HEADER } from '@/utils/collegeHeader';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, CheckCircle2, Download } from 'lucide-react';
import { collegeCall, dateText, type CoursePlan } from '@/components/coursePlan/api';
import { DocumentView } from '@/components/coursePlan/DocumentView';

type Mark = { role: 'principal' | 'vice-principal'; by: string; at: string };
type Row = {
  assignmentId: number; facultyId: number; facultyName: string; department: string; subjectCode: string; subjectName: string;
  className: string; semester: number; academicYear: string; topics: number; topicsCovered: number; verified: Mark[];
};
type Report = { plans: Row[]; noSubject: { facultyId: number; facultyName: string; department: string }[]; myRole: Mark['role'] | null };

const WHO = { principal: 'Principal', 'vice-principal': 'Vice Principal' };
const verifiedText = (marks: Mark[]) => marks.map((m) => `${WHO[m.role]} (${dateText(m.at)})`).join(', ');
const button = 'px-3 py-1.5 bg-[#511414] text-white text-xs font-semibold rounded-lg disabled:opacity-50';
const th = 'px-3 py-2 font-semibold text-left whitespace-nowrap';
const td = 'px-3 py-2 align-top';

function downloadCsv(report: Report) {
  const rows = [
    ['Department', 'Faculty', 'Subject code', 'Subject', 'Class', 'Academic year', 'Course plan', 'Topics', 'Verified by'],
    ...report.plans.map((p) => [p.department, p.facultyName, p.subjectCode, p.subjectName, p.className, p.academicYear,
      p.topics ? 'Uploaded' : 'Not uploaded', p.topics, verifiedText(p.verified)]),
    ...report.noSubject.map((f) => [f.department, f.facultyName, '', '', '', '', 'No subject allotted', 0, '']),
  ];
  // quoted, and a leading = + - @ is neutralised so a spreadsheet never runs it as a formula
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff' + CSV_HEADER + csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'course-plan-report.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}

function PlanView({ id, onBack }: { id: number; onBack: () => void }) {
  const [plan, setPlan] = useState<(CoursePlan & { verified: Mark[]; myRole: Mark['role'] | null }) | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => collegeCall<typeof plan>(`/${id}`).then(setPlan).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);

  const mine = plan?.verified.some((m) => m.role === plan.myRole);
  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      await collegeCall(`/${id}/verify`, mine ? 'DELETE' : 'PUT');
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 mb-3">
        <ArrowLeft className="w-4 h-4" /> Report
      </button>
      {error && <p className="text-red-600 mb-2" role="alert">{error}</p>}
      {!plan && !error && <p className="text-gray-400 py-10 text-center">Loading course plan...</p>}
      {plan && (
        <>
          <div className="bg-white rounded-xl shadow p-3 mb-3 flex flex-wrap items-center gap-3 justify-between">
            <p className="text-sm text-gray-700">
              {plan.verified.length ? <span className="text-green-700">Verified by {verifiedText(plan.verified)}</span> : 'Not verified yet'}
              {!plan.lessons.length && ' - no topics uploaded'}
            </p>
            {plan.myRole && (
              <button type="button" onClick={toggle} disabled={busy || !plan.lessons.length} className={button}>
                {mine ? 'Remove my verification' : 'Mark as verified'}
              </button>
            )}
          </div>
          <DocumentView plan={plan} />
        </>
      )}
    </div>
  );
}

function ReportView({ report, onOpen }: { report: Report; onOpen: (id: number) => void }) {
  const [department, setDepartment] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');

  const departments = [...new Set([...report.plans, ...report.noSubject].map((r) => r.department))].sort();
  const summary = departments.map((name) => {
    const plans = report.plans.filter((p) => p.department === name);
    const faculty = [...new Set(plans.map((p) => p.facultyId))];
    const complete = faculty.filter((id) => plans.every((p) => p.facultyId !== id || p.topics)).length;
    return {
      name, faculty: faculty.length, complete, pending: faculty.length - complete,
      subjects: plans.length, uploaded: plans.filter((p) => p.topics).length, verified: plans.filter((p) => p.verified.length).length,
      noSubject: report.noSubject.filter((f) => f.department === name).length,
    };
  });

  const wanted = search.trim().toLowerCase();
  const matches = (r: { department: string; facultyName: string }, text = '') =>
    (!department || r.department === department) && `${r.facultyName} ${text}`.toLowerCase().includes(wanted);
  const plans = report.plans.filter((p) => matches(p, `${p.subjectCode} ${p.subjectName} ${p.className}`)
    && (!status || (status === 'uploaded' ? p.topics > 0 : status === 'missing' ? !p.topics : p.topics > 0 && !p.verified.length)));
  const idle = status ? [] : report.noSubject.filter((f) => matches(f));

  return (
    <>
      <div className="bg-white rounded-xl shadow overflow-x-auto mb-5">
        <table className="w-full text-sm text-gray-800">
          <caption className="text-left font-bold px-3 pt-3">Department-wise</caption>
          <thead className="border-b text-gray-600">
            <tr>{['Department', 'Faculty with subjects', 'All uploaded', 'Not yet uploaded', 'Course plans uploaded', 'Verified', 'No subject allotted'].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {summary.map((d) => (
              <tr key={d.name} className={department === d.name ? 'bg-amber-50' : ''}>
                <td className={td}><button type="button" className="font-semibold underline" onClick={() => setDepartment(department === d.name ? '' : d.name)}>{d.name}</button></td>
                <td className={td}>{d.faculty}</td>
                <td className={`${td} text-green-700`}>{d.complete}</td>
                <td className={`${td} ${d.pending ? 'text-red-700 font-semibold' : ''}`}>{d.pending}</td>
                <td className={td}>{d.uploaded} of {d.subjects}</td>
                <td className={td}>{d.verified}</td>
                <td className={td}>{d.noSubject}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        <select aria-label="Department" value={department} onChange={(e) => setDepartment(e.target.value)} className="border rounded-lg px-3 py-2 text-sm bg-white text-gray-900">
          <option value="">All departments</option>
          {departments.map((d) => <option key={d}>{d}</option>)}
        </select>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="border rounded-lg px-3 py-2 text-sm bg-white text-gray-900">
          <option value="">All course plans</option>
          <option value="uploaded">Uploaded</option>
          <option value="missing">Not uploaded</option>
          <option value="unverified">Uploaded, not verified</option>
        </select>
        <input type="search" aria-label="Search" placeholder="Search faculty, subject or class" value={search} onChange={(e) => setSearch(e.target.value)}
          className="w-full sm:w-72 border rounded-lg px-3 py-2 text-sm bg-white text-gray-900" />
        <button type="button" onClick={() => downloadCsv(report)} className={`${button} inline-flex items-center gap-1`}><Download className="w-4 h-4" /> Download report</button>
      </div>

      <div className="bg-white rounded-xl shadow overflow-x-auto">
        <table className="w-full text-sm text-gray-800">
          <caption className="text-left font-bold px-3 pt-3">Faculty-wise ({plans.length} course plans)</caption>
          <thead className="border-b text-gray-600">
            <tr>{['Faculty', 'Department', 'Subject', 'Class', 'Course plan', 'Verified by', ''].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {plans.map((p) => (
              <tr key={p.assignmentId}>
                <td className={`${td} font-medium`}>{p.facultyName}</td>
                <td className={td}>{p.department}</td>
                <td className={td}>{p.subjectName}<div className="text-xs text-gray-500">{p.subjectCode}</div></td>
                <td className={td}>{p.className}<div className="text-xs text-gray-500">{p.academicYear}</div></td>
                <td className={td}>
                  {p.topics
                    ? <span className="text-green-700">Uploaded<div className="text-xs text-gray-500">{p.topics} topics, {p.topicsCovered} taught</div></span>
                    : <span className="text-red-700 font-semibold">Not uploaded</span>}
                </td>
                <td className={td}>{p.verified.length ? <span className="inline-flex items-start gap-1 text-green-700"><CheckCircle2 className="w-4 h-4 shrink-0" />{verifiedText(p.verified)}</span> : '-'}</td>
                <td className={td}>{p.topics > 0 && <button type="button" className={button} onClick={() => onOpen(p.assignmentId)}>Open</button>}</td>
              </tr>
            ))}
            {idle.map((f) => (
              <tr key={`f${f.facultyId}`} className="text-gray-500">
                <td className={td}>{f.facultyName}</td><td className={td}>{f.department}</td><td className={td} colSpan={5}>No subject allotted</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!plans.length && !idle.length && <p className="text-gray-500 py-8 text-center">Nothing matches.</p>}
      </div>
    </>
  );
}

/** Principal and Vice Principal: who has uploaded a course plan, who has not, and a check of each. */
export default function CoursePlans() {
  const [params, setParams] = useSearchParams();
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const id = Number(params.get('plan')) || 0;

  // reloaded on the way back from a plan, so a new verification shows
  useEffect(() => {
    if (!id) collegeCall<Report>('').then(setReport).catch((e) => setError(e.message));
  }, [id]);

  return (
    <div className="w-full">
      <h1 className="text-2xl md:text-3xl font-bold text-gray-900 flex items-center gap-2 mb-1">
        <BookOpen className="w-7 h-7 text-[#511414]" /> Course Plans
      </h1>
      <p className="text-gray-500 text-sm mb-5">All departments: who has uploaded a course plan and who has not.</p>
      {error && <p className="text-red-600" role="alert">{error}</p>}
      {id ? <PlanView key={id} id={id} onBack={() => setParams({})} />
        : report ? <ReportView report={report} onOpen={(plan) => setParams({ plan: String(plan) })} />
          : !error && <p className="text-gray-400 py-10 text-center">Loading report...</p>}
    </div>
  );
}
