import { useEffect, useRef, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { call, dateText, type CoursePlan, type Lesson } from './api';
import { inputClass } from './FieldInput';
import { ask } from '@/utils/dialog';

const EMPTY = {
  unit_number: '1', unit_label: '', tentative_date: '', topic: '', co_number: '', btl: '', delivery_mode: '', reference_book: '', periods_required: '1',
};

const STATUS: Record<string, string> = {
  approved: 'bg-green-100 text-green-700',
  pending: 'bg-amber-100 text-amber-700',
  rejected: 'bg-red-100 text-red-700',
  revision_requested: 'bg-red-100 text-red-700',
  draft: 'bg-gray-200 text-gray-700',
};

/** The course plan rows. Added one at a time as the course goes on. */
export function LessonPlan({ plan, reload }: { plan: CoursePlan; reload: () => Promise<void> }) {
  const { template, info, lessons, details } = plan;
  const config = template.lessons;
  const [form, setForm] = useState({ ...EMPTY });
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  // the form is below the table, out of sight on a long plan
  useEffect(() => {
    if (editing === null) return;
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    formRef.current?.querySelector('textarea')?.focus({ preventScroll: true });
  }, [editing]);

  const base = `/${info.assignmentId}/lessons`;
  const drafts = lessons.filter((row) => !row.approval_status || ['rejected', 'revision_requested'].includes(row.approval_status)).length;
  const emptyAllowed = info.syllabusType === 'non-syllabus' && !lessons.length;
  const [saved, setSaved] = useState(false);
  const sendToHod = async () => {
    const question = emptyAllowed
      ? 'Final submit this course plan to the HOD without topics?'
      : `Final submit ${drafts} ${drafts === 1 ? 'row' : 'rows'} to the HOD for approval?`;
    if (await ask(question)) run(() => call(`/${info.assignmentId}/submit`, 'POST'));
  };
  // topics are stored as drafts as they are added; this also keeps the one still being typed
  const saveDraft = () => {
    if (form.topic.trim()) formRef.current?.requestSubmit();
    else setSaved(true);
  };
  const outcomes: { code?: string }[] = details.outcomes || [];
  const set = (key: keyof typeof EMPTY, value: string) => { setSaved(false); setForm((f) => ({ ...f, [key]: value })); };

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await work();
      await reload();
      return true;
    } catch (e: any) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => (editing ? call(`${base}/${editing}`, 'PUT', form) : call(base, 'POST', form)));
    if (ok) {
      // Keep the unit and delivery mode: the next topic is usually in the same unit
      setForm((f) => ({ ...EMPTY, unit_number: f.unit_number, unit_label: f.unit_label, delivery_mode: f.delivery_mode }));
      setEditing(null);
    }
  };

  const edit = (row: Lesson) => {
    setEditing(row.id);
    setError('');
    setForm({
      unit_number: String(row.unit_number || 1),
      unit_label: row.unit_label || '',
      tentative_date: row.tentative_date ? row.tentative_date.slice(0, 10) : '',
      topic: row.topic,
      co_number: row.co_number || '',
      btl: row.btl || '',
      delivery_mode: row.delivery_mode || '',
      reference_book: row.reference_book || '',
      periods_required: String(row.periods_required),
    });
  };

  const remove = async (row: Lesson) => {
    if (await ask(`Delete topic ${row.sno}?`)) run(() => call(`${base}/${row.id}`, 'DELETE'));
  };

  const label = (text: string, node: React.ReactNode, wide = false) => (
    <label className={`block ${wide ? 'sm:col-span-2 lg:col-span-3' : ''}`}>
      <span className="block text-xs text-gray-600 mb-1">{text}</span>
      {node}
    </label>
  );

  return (
    <div className="bg-white rounded-xl shadow p-4 md:p-5">
      <h3 className="font-bold text-gray-900 mb-1">{config.title}</h3>
      <p className="text-sm text-gray-500 mb-4">Add {config.experiment ? 'experiments' : 'topics'} as you go. They stay as a draft until you press Final Submit.</p>

      {lessons.length > 0 && (
        <div className="overflow-x-auto mb-4">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b text-left text-gray-700">
              <tr>
                {['S.No', 'Date', ...(config.experiment ? [] : [config.groupLabel]), config.topicLabel, 'CO', ...(config.showBtl ? ['BTL'] : []), ...(config.experiment ? [] : ['Delivery']),
                  ...(config.showReference ? ['Reference'] : []), 'Periods', 'Total', 'Status', ''].map((h) => (
                  <th key={h} className="px-2 py-2 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {lessons.map((row) => (
                <tr key={row.id} className={editing === row.id ? 'bg-amber-50' : ''}>
                  <td className="px-2 py-2">{row.sno}</td>
                  <td className="px-2 py-2 whitespace-nowrap">{dateText(row.tentative_date)}</td>
                  {!config.experiment && <td className="px-2 py-2">{row.unit_label}</td>}
                  <td className="px-2 py-2 min-w-[12rem]">{row.topic}</td>
                  <td className="px-2 py-2">{row.co_number}</td>
                  {config.showBtl && <td className="px-2 py-2">{row.btl}</td>}
                  {!config.experiment && <td className="px-2 py-2">{row.delivery_mode}</td>}
                  {config.showReference && <td className="px-2 py-2">{row.reference_book}</td>}
                  <td className="px-2 py-2">{row.periods_required}</td>
                  <td className="px-2 py-2">{row.cumulative_periods}</td>
                  <td className="px-2 py-2">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS[row.approval_status || 'draft']}`} title={row.approval_remarks || ''}>
                      {row.is_completed ? 'taught' : (row.approval_status || 'draft').replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <button type="button" aria-label={`Edit topic ${row.sno}`} onClick={() => edit(row)} className="p-1.5 text-gray-600 hover:text-gray-900">
                      <Pencil className="w-4 h-4" />
                    </button>
                    {!row.is_completed && !row.periods_taken && (
                      <button type="button" aria-label={`Delete topic ${row.sno}`} onClick={() => remove(row)} className="p-1.5 text-red-500 hover:text-red-700">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form ref={formRef} onSubmit={submit} className="border border-gray-200 rounded-lg p-3 bg-gray-50">
        <p className="text-sm font-semibold text-gray-700 mb-2">{editing ? `Edit ${config.experiment ? 'experiment' : 'topic'}` : `Add ${config.experiment ? 'an experiment' : 'a topic'}`}</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {!config.experiment && label(`${config.groupLabel} number`, <input type="number" min={1} max={127} className={inputClass} value={form.unit_number} onChange={(e) => set('unit_number', e.target.value)} />)}
          {!config.experiment && label(config.groupLabel, <input className={inputClass} maxLength={50} value={form.unit_label} onChange={(e) => set('unit_label', e.target.value)} />)}
          {label('Tentative date', <input type="date" className={inputClass} value={form.tentative_date} onChange={(e) => set('tentative_date', e.target.value)} />)}
          {label(config.topicLabel, <textarea rows={2} required className={inputClass} value={form.topic} onChange={(e) => set('topic', e.target.value)} />, true)}
          {label('Course outcome', (
            <select className={inputClass} value={form.co_number} onChange={(e) => set('co_number', e.target.value)}>
              <option value="">Choose</option>
              {form.co_number && !outcomes.some((o) => o.code === form.co_number) && <option value={form.co_number}>{form.co_number}</option>}
              {outcomes.map((o, i) => <option key={i} value={(o.code || `CO${i + 1}`).slice(0, 20)}>{o.code || `CO${i + 1}`}</option>)}
            </select>
          ))}
          {config.showBtl && label('Blooms level (BTL)', (
            <select className={inputClass} value={form.btl} onChange={(e) => set('btl', e.target.value)}>
              <option value="">Choose</option>
              {form.btl && !/^L[1-6]$/.test(form.btl) && <option value={form.btl}>{form.btl}</option>}
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={`L${n}`}>L{n}</option>)}
            </select>
          ))}
          {!config.experiment && label('Delivery mode', (
            <>
              <input className={inputClass} list="delivery-modes" title={config.deliveryHelp} value={form.delivery_mode} onChange={(e) => set('delivery_mode', e.target.value)} />
              <datalist id="delivery-modes">{config.deliveryOptions.map((d) => <option key={d} value={d} />)}</datalist>
            </>
          ))}
          {config.showReference && label('Book no. & page no. / e-source', <input className={inputClass} placeholder="e.g. T1 & 22-29" value={form.reference_book} onChange={(e) => set('reference_book', e.target.value)} />)}
          {label('No. of periods', <input type="number" min={1} max={127} required className={inputClass} value={form.periods_required} onChange={(e) => set('periods_required', e.target.value)} />)}
        </div>
        <p className="text-xs text-gray-400 mt-2">{config.deliveryHelp}</p>
        {error && <p className="text-sm text-red-600 mt-2" role="alert">{error}</p>}
        <div className="flex gap-2 mt-3">
          <button type="submit" disabled={busy} className="px-4 py-2 bg-[#511414] hover:bg-[#511414] text-white text-sm font-semibold rounded-lg disabled:opacity-50">
            {editing ? 'Save changes' : config.experiment ? 'Add experiment' : 'Add topic'}
          </button>
          {editing && (
            <button type="button" onClick={() => { setEditing(null); setForm({ ...EMPTY }); }} className="px-4 py-2 text-sm border rounded-lg text-gray-700">
              Cancel
            </button>
          )}
        </div>
      </form>

      {(lessons.length > 0 || emptyAllowed) && (
        <div className="sticky bottom-0 z-10 bg-white flex flex-wrap items-center gap-3 mt-4 py-3 border-t">
          <button type="button" disabled={busy} onClick={saveDraft} className="px-5 py-2 border border-gray-300 text-gray-800 hover:bg-gray-100 text-sm font-semibold rounded-lg disabled:opacity-50">
            Save as Draft
          </button>
          <button type="button" disabled={busy || (!drafts && !emptyAllowed) || editing !== null} onClick={sendToHod} className="px-5 py-2 bg-green-700 hover:bg-green-800 text-white text-sm font-semibold rounded-lg disabled:opacity-50">
            Final Submit
          </button>
          <span className="text-sm text-gray-600" role="status">
            {saved ? 'Saved as draft. The HOD gets it only after Final Submit.'
              : emptyAllowed ? 'Non-syllabus subject: you can final submit without adding topics.'
              : drafts ? `${drafts} not submitted yet. Submit when your course plan is complete.` : 'Everything here has been submitted.'}
          </span>
        </div>
      )}
    </div>
  );
}
