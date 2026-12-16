import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { call, type CoursePlan, type CourseSummary, type Field } from './api';
import { FieldInput } from './FieldInput';
import { LessonPlan } from './LessonPlan';
import { DocumentView } from './DocumentView';
import { DocxUpload } from './DocxUpload';

const primary = 'px-4 py-2 bg-[#511414] hover:bg-[#511414] text-white text-sm font-semibold rounded-lg disabled:opacity-50';

const Chip = ({ children }: { children: React.ReactNode }) => (
  <span className="text-xs bg-gray-100 text-gray-700 px-2 py-0.5 rounded">{children}</span>
);

/** Principal and Vice Principal only: choose a subject they teach, so they can upload its course plan. */
function AddSubject({ onAdded }: { onAdded: () => void }) {
  const [options, setOptions] = useState<{ id: number; label: string }[] | null>(null);
  const [picked, setPicked] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(() => {
    call<{ allowed: boolean; options: { id: number; label: string }[] }>('/teaching-subjects')
      .then((r) => setOptions(r.allowed ? r.options : null)).catch(() => setOptions(null));
  }, []);
  useEffect(load, [load]);
  if (!options) return null;

  const add = async () => {
    setMessage('');
    try {
      await call('/teaching-subjects', 'POST', { id: Number(picked) });
      setPicked('');
      onAdded();
    } catch (e: any) {
      setMessage(e.message);
    }
    load();
  };

  return (
    <div className="bg-white rounded-xl shadow p-4 mb-4">
      <label className="block text-sm font-semibold text-gray-900 mb-2" htmlFor="teaching-subject">Add a subject I teach</label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select id="teaching-subject" value={picked} onChange={(e) => setPicked(e.target.value)} className="flex-1 min-w-0 border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white">
          <option value="">Choose the class and subject</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <button type="button" onClick={add} disabled={!picked} className={primary}>Add</button>
      </div>
      {message && <p className="text-sm text-red-600 mt-2" role="alert">{message}</p>}
      {!options.length && <p className="text-xs text-gray-500 mt-2">No subject is mapped to a class yet. The HOD maps subjects to classes in Subject Allocation.</p>}
    </div>
  );
}

function SubjectList({ onOpen }: { onOpen: (id: number) => void }) {
  const [subjects, setSubjects] = useState<CourseSummary[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    call<CourseSummary[]>('').then(setSubjects).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  if (error) return <p className="text-red-600" role="alert">{error}</p>;
  if (!subjects) return <p className="text-gray-400 py-10 text-center">Loading your subjects...</p>;
  if (!subjects.length) {
    return <><AddSubject onAdded={load} /><p className="text-gray-500 py-10 text-center bg-white rounded-xl shadow">No subject is allocated to you yet.</p></>;
  }
  return (
    <><AddSubject onAdded={load} />
    <div className="grid gap-4 md:grid-cols-2">
      {subjects.map((s) => (
        <div key={s.assignmentId} className="bg-white rounded-xl shadow p-5 flex flex-col">
          <p className="text-xs font-semibold text-[#511414]">{s.subjectCode}</p>
          <h3 className="text-lg font-bold text-gray-900">{s.subjectName}</h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm mt-3 text-gray-700">
            {[
              ['Class', s.className], ['Department', s.departmentShort], ['Subject type', s.subjectType], ['Credits', s.credits ?? '-'],
              ['Year / Semester', `${s.year} / ${s.semester}`], ['Academic year', `${s.academicYear} (${s.term})`],
              ['Strength', s.strength], ['Hours / Periods', `${s.totalHours || '-'} h / ${s.periodsPerWeek || '-'} per week`],
            ].map(([k, v]) => (
              <div key={k as string}><dt className="text-xs text-gray-400">{k}</dt><dd className="font-medium">{v}</dd></div>
            ))}
          </dl>
          <p className="text-sm mt-3">
            {!s.planType ? (
              <span className="text-gray-500">No course plan format for this subject type. Ask your HOD to set it.</span>
            ) : (
              <span className={s.detailsComplete ? 'text-green-700' : 'text-amber-700'}>
                {s.detailsComplete ? 'Course details saved.' : 'Course details not filled in yet.'} {s.topics} topic(s) planned, {s.topicsCovered} taught.
              </span>
            )}
          </p>
          <button type="button" disabled={!s.planType} onClick={() => onOpen(s.assignmentId)} className={`${primary} mt-4 self-start`}>
            Open course plan
          </button>
        </div>
      ))}
    </div>
    </>
  );
}

function DetailsForm({ plan, reload }: { plan: CoursePlan; reload: () => Promise<void> }) {
  const [data, setData] = useState<Record<string, any>>(plan.details);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await call<{ details: any }>(`/${plan.info.assignmentId}/details`, 'PUT', { details: data });
      setData(result.details);
      setMessage({ ok: true, text: 'Saved' });
      await reload();
    } catch (e: any) {
      setMessage({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">Fill in whatever applies to your course. You can save and come back at any time.</p>
      {plan.template.details.map((field: Field) => (
        <div key={field.key} className="bg-white rounded-xl shadow p-4 md:p-5">
          <h3 className="font-semibold text-gray-900 text-sm mb-2">{field.label}</h3>
          {field.help && <p className="text-xs text-gray-400 mb-2">{field.help}</p>}
          <FieldInput field={field} data={data} value={data[field.key]} onChange={(v) => setData((d) => ({ ...d, [field.key]: v }))} />
        </div>
      ))}
      <div className="sticky bottom-16 lg:bottom-0 bg-white border-t rounded-lg shadow p-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={busy} className={primary}>{busy ? 'Saving...' : 'Save course details'}</button>
        {message && <span role="status" className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>{message.text}</span>}
      </div>
    </div>
  );
}

function ProgressSection({ plan, field, reload }: { plan: CoursePlan; field: Field; reload: () => Promise<void> }) {
  const [value, setValue] = useState<any>(plan.progress[field.key]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      setValue(await call(`/${plan.info.assignmentId}/progress/${field.key}`, 'PUT', { value: value || [] }));
      setMessage({ ok: true, text: 'Saved' });
      await reload();
    } catch (e: any) {
      setMessage({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const count = Array.isArray(plan.progress[field.key]) ? plan.progress[field.key].length : 0;

  return (
    <details className="bg-white rounded-xl shadow">
      <summary className="cursor-pointer px-4 md:px-5 py-3 font-semibold text-gray-900 text-sm">
        {field.label} <span className="font-normal text-gray-400">({count} saved)</span>
      </summary>
      <div className="px-4 md:px-5 pb-4">
        <FieldInput field={field} data={plan.progress} value={value} onChange={(v) => { setValue(v); setMessage(null); }} />
        <div className="flex items-center gap-3 mt-3">
          <button type="button" onClick={save} disabled={busy} className={primary}>{busy ? 'Saving...' : 'Save'}</button>
          {message && <span role="status" className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>{message.text}</span>}
        </div>
      </div>
    </details>
  );
}

function SyllabusForm({ plan, reload }: { plan: CoursePlan; reload: () => Promise<void> }) {
  const fields = plan.template.syllabus || [];
  const [data, setData] = useState<Record<string, any>>(plan.progress);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      // one at a time: each section is merged into the same saved record
      for (const field of fields) {
        const empty = field.kind === 'list' || field.kind === 'table' ? [] : '';
        await call(`/${plan.info.assignmentId}/progress/${field.key}`, 'PUT', { value: data[field.key] ?? empty });
      }
      await reload();
      setMessage({ ok: true, text: 'Saved. It prints in View / Print, before the course plan.' });
    } catch (e: any) {
      setMessage({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {fields.map((field) => (
        <div key={field.key} className="bg-white rounded-xl shadow p-4 md:p-5">
          <h3 className="font-semibold text-gray-900 text-sm mb-2">{field.label}</h3>
          <FieldInput field={field} data={data} value={data[field.key]} onChange={(v) => { setData((d) => ({ ...d, [field.key]: v })); setMessage(null); }} />
        </div>
      ))}
      <div className="sticky bottom-16 lg:bottom-0 bg-white border-t rounded-lg shadow p-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={busy} className={primary}>{busy ? 'Saving...' : 'Save syllabus'}</button>
        {message && <span role="status" className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>{message.text}</span>}
      </div>
    </div>
  );
}

type Tab = 'details' | 'syllabus' | 'plan' | 'view';

function Subject({ id, onBack }: { id: number; onBack: () => void }) {
  const [plan, setPlan] = useState<CoursePlan | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab | null>(null);
  const [version, setVersion] = useState(0); // the forms start again from the saved data after an upload

  const reload = useCallback(async () => {
    const data = await call<CoursePlan>(`/${id}`);
    setPlan(data);
    setTab((t) => t || (data.lessons.length ? 'plan' : 'details'));
  }, [id]);

  useEffect(() => {
    reload().catch((e) => setError(e.message));
  }, [reload]);

  const back = (
    <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 mb-3">
      <ArrowLeft className="w-4 h-4" /> My subjects
    </button>
  );
  if (error) return <div>{back}<p className="text-red-600" role="alert">{error}</p></div>;
  if (!plan) return <p className="text-gray-400 py-10 text-center">Loading course plan...</p>;

  const uploaded = async () => {
    await reload();
    setVersion((v) => v + 1);
  };

  const { info, template } = plan;
  const tabs: { key: Tab; label: string }[] = [
    { key: 'details', label: '1. Course details' },
    ...(template.syllabus ? [{ key: 'syllabus' as Tab, label: '2. Syllabus' }] : []),
    { key: 'plan', label: `${template.syllabus ? 3 : 2}. Course plan` },
    { key: 'view', label: 'View / Print' },
  ];

  return (
    <div>
      {back}
      <div className="bg-white rounded-xl shadow p-4 md:p-5 mb-4">
        <p className="text-xs font-semibold text-[#511414]">{info.subjectCode} · {template.title}</p>
        <h2 className="text-xl font-bold text-gray-900">{info.subjectName}</h2>
        <div className="flex flex-wrap gap-2 mt-2">
          <Chip>{info.className}</Chip><Chip>Year/Sem {info.yearSemester}</Chip><Chip>{info.academicYear} ({info.term})</Chip>
          <Chip>{info.subjectType}</Chip><Chip>Credits {info.credits ?? '-'}</Chip><Chip>Strength {info.strength}</Chip>
          <Chip>{info.staffName}{info.designation ? ` · ${info.designation}` : ''}</Chip>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 bg-white rounded-lg shadow p-1 mb-4 w-fit max-w-full" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-md text-sm font-semibold ${tab === t.key ? 'bg-[#511414] text-white' : 'text-gray-600 hover:bg-gray-100'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'details' && (
        <>
          <DocxUpload plan={plan} part="details" onUploaded={uploaded} />
          <DetailsForm key={version} plan={plan} reload={reload} />
        </>
      )}
      {tab === 'syllabus' && (
        <>
          <DocxUpload plan={plan} part="syllabus" onUploaded={uploaded} />
          <SyllabusForm key={version} plan={plan} reload={reload} />
        </>
      )}
      {tab === 'plan' && (
        <>
          <DocxUpload plan={plan} part="plan" onUploaded={uploaded} />
          <div key={version} className="space-y-4">
            <LessonPlan plan={plan} reload={reload} />
            {template.progress.map((field) => <ProgressSection key={field.key} plan={plan} field={field} reload={reload} />)}
          </div>
        </>
      )}
      {tab === 'view' && <DocumentView plan={plan} />}
    </div>
  );
}

/** Course plans of the subjects allocated to the signed-in faculty member or HOD. */
export default function MyCoursePlans() {
  const [params, setParams] = useSearchParams();
  const id = Number(params.get('subject')) || 0;
  return (
    <div className="w-full">
      <h1 className="text-2xl md:text-3xl font-bold text-gray-900 flex items-center gap-2 mb-1">
        <BookOpen className="w-7 h-7 text-[#511414]" /> My Course Plans
      </h1>
      <p className="text-gray-500 text-sm mb-5">The subjects allocated to you, and the course plan of each.</p>
      {id
        ? <Subject key={id} id={id} onBack={() => setParams({})} />
        : <SubjectList onOpen={(assignmentId) => setParams({ subject: String(assignmentId) })} />}
    </div>
  );
}
