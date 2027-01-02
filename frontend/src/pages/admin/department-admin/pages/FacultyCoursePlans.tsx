import { CourseTemplates } from '@/components/common/CourseTemplates';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { MainLayout } from '@/pages/admin/department-admin/components/layout/MainLayout';
import { hodCall, type CoursePlan, type CourseSummary } from '@/components/coursePlan/api';
import { DocumentView } from '@/components/coursePlan/DocumentView';
import { toast } from '@/components/ui/sonner';
import { ask } from '@/utils/dialog';

const status = (s: CourseSummary) => {
  if (!s.planType) return { text: 'No format for this subject type', style: 'bg-gray-100 text-gray-600' };
  if (s.detailsComplete) return { text: 'Details saved', style: 'bg-green-100 text-green-700' };
  return { text: 'Not started', style: 'bg-red-100 text-red-700' };
};

function PlanList({ onOpen }: { onOpen: (id: number) => void }) {
  const [plans, setPlans] = useState<CourseSummary[] | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const load = () => hodCall<CourseSummary[]>('').then(setPlans).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const remove = async (p: CourseSummary) => {
    if (!await ask(`Delete the course plan of ${p.subjectCode} ${p.subjectName} (${p.className}) by ${p.facultyName}?\n\nIts details and ${p.topics} topics are removed for good.`)) return;
    try {
      await hodCall(`/${p.assignmentId}`, 'DELETE');
      toast.success('Course plan deleted');
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (error) return <p className="text-red-600" role="alert">{error}</p>;
  if (!plans) return <p className="text-gray-400 py-10 text-center">Loading course plans...</p>;

  const wanted = search.trim().toLowerCase();
  const shown = plans.filter((p) => [p.facultyName, p.subjectCode, p.subjectName, p.className].join(' ').toLowerCase().includes(wanted));

  return (
    <div>
      <input
        type="search"
        aria-label="Search course plans"
        placeholder="Search faculty, subject or class"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="w-full sm:w-80 border rounded-lg px-3 py-2 text-sm mb-3 bg-white text-gray-900"
      />
      {!shown.length ? (
        <p className="text-gray-500 py-10 text-center bg-white rounded-xl shadow">No allocated subjects found.</p>
      ) : (
        <div className="bg-white rounded-xl shadow overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b text-left text-gray-700">
              <tr>
                {['Faculty', 'Subject', 'Class', 'Subject type', 'Credits', 'Course plan', 'Topics taught', ''].map((h) => (
                  <th key={h} className="px-4 py-3 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((p) => (
                <tr key={p.assignmentId} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-800">{p.facultyName}</td>
                  <td className="px-4 py-3 text-gray-700">{p.subjectName}<div className="text-xs text-gray-400">{p.subjectCode}</div></td>
                  <td className="px-4 py-3 text-gray-700">{p.className}<div className="text-xs text-gray-400">{p.academicYear}</div></td>
                  <td className="px-4 py-3 text-gray-500">{p.subjectType}</td>
                  <td className="px-4 py-3 text-gray-500">{p.credits ?? '-'}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${status(p).style}`}>{status(p).text}</span>
                  </td>
                  <td className="px-4 py-3 text-gray-500">{p.topicsCovered} / {p.topics}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      disabled={!p.planType}
                      onClick={() => onOpen(p.assignmentId)}
                      className="px-3 py-1.5 bg-[#511414] hover:bg-[#511414] text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      disabled={!p.detailsStarted && !p.topics}
                      onClick={() => remove(p)}
                      className="ml-2 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg disabled:opacity-40"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** One course plan, as its staff member filled it in; the approval page shows it too. */
export function PlanView({ id, onBack, backLabel = 'All course plans' }: { id: number; onBack: () => void; backLabel?: string }) {
  const [plan, setPlan] = useState<CoursePlan | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    hodCall<CoursePlan>(`/${id}`).then(setPlan).catch((e) => setError(e.message));
  }, [id]);

  return (
    <div>
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 mb-3">
        <ArrowLeft className="w-4 h-4" /> {backLabel}
      </button>
      {error && <p className="text-red-600" role="alert">{error}</p>}
      {!error && !plan && <p className="text-gray-400 py-10 text-center">Loading course plan...</p>}
      {plan && (
        <>
          <DocumentView plan={plan} />
        </>
      )}
    </div>
  );
}

/** HOD: the course plan of every subject allocated in the department; view or delete. */
export default function FacultyCoursePlans() {
  const [params, setParams] = useSearchParams();
  const id = Number(params.get('subject')) || 0;
  return (
    <MainLayout>
      <div className="p-4 md:p-6 bg-gray-50 min-h-screen">
        <CourseTemplates />
        <h1 className="text-2xl md:text-3xl font-bold text-gray-900 flex items-center gap-2 mb-1">
          <BookOpen className="w-7 h-7 text-[#511414]" /> Faculty Course Plans
        </h1>
        <p className="text-gray-500 text-sm mb-5">Course plans of the classes in your department.</p>
        {id
          ? <PlanView key={id} id={id} onBack={() => setParams({})} />
          : <PlanList onOpen={(assignmentId) => setParams({ subject: String(assignmentId) })} />}
      </div>
    </MainLayout>
  );
}
