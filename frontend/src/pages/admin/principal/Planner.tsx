// Activity planner: month, week and day views. Principal and Executive Admin edit; an HOD edits
// their own department's events; others view.
import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/hooks/useLiveData';
import { subscribeToPush } from '@/utils/webPush';
import { Loading, Title, button, field, primary, shownDate, today, useData, usePortal } from './shared';
import { ask } from '@/utils/dialog';

const COLOURS: Record<string, string> = {
  Examination: '#1d6fa5', Academic: '#3c8c5f', Department: '#8a5fa8', Events: '#c8742f', Administration: '#a04545', Holidays: '#64748b',
};
interface PlanEvent { id?: number; title: string; category: string; event_date: string; start_time?: string | null; venue?: string | null; notes?: string | null; holiday?: boolean; department?: string | null; department_id?: number | null; personal?: boolean; shared?: boolean }

const iso = (d: Date) => d.toLocaleDateString('en-CA');
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function Planner() {
  const { user } = useAuth();
  const { hod } = usePortal();
  const canShare = ['executiveadmin', 'superadmin', 'department-admin'].includes(user?.role || '');
  // your own events are yours to change; a shared one only by the office (an HOD: their department's)
  const mayChange = (e: PlanEvent) => !e.holiday && (!e.id || e.personal || (canShare && (!hod || e.department_id != null)));
  const [data, reload] = useData<{ events: PlanEvent[]; holidays: { date: string; name: string }[] }>('/planner');
  const [view, setView] = useState<'Month' | 'Week' | 'Day'>('Month');
  const [cursor, setCursor] = useState(new Date());
  const [hidden, setHidden] = useState<string[]>([]);
  const [open, setOpen] = useState<PlanEvent | null>(null);
  const [error, setError] = useState('');
  const [permission, setPermission] = useState(() => ('Notification' in window ? Notification.permission : 'denied'));

  if (!data) return <Loading />;
  const all: PlanEvent[] = [...data.events, ...data.holidays.map((h) => ({ title: h.name, category: 'Holidays', event_date: h.date, holiday: true }))]
    .filter((e) => !hidden.includes(e.category));
  const on = (day: string) => all.filter((e) => e.event_date === day);

  const first = view === 'Month' ? monday(new Date(cursor.getFullYear(), cursor.getMonth(), 1)) : view === 'Week' ? monday(cursor) : cursor;
  const count = view === 'Month' ? (Math.ceil((((new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay() + 6) % 7) + new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()) / 7) * 7) : view === 'Week' ? 7 : 1;
  const days = Array.from({ length: count }, (_, i) => addDays(first, i));
  const move = (step: number) => setCursor(view === 'Month' ? new Date(cursor.getFullYear(), cursor.getMonth() + step, 1) : addDays(cursor, step * (view === 'Week' ? 7 : 1)));
  const heading = view === 'Month' ? cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    : view === 'Week' ? `${shownDate(iso(first))} – ${shownDate(iso(addDays(first, 6)))}`
      : cursor.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const start = (date = iso(cursor)) => { setError(''); setOpen({ title: '', category: 'Events', event_date: date }); };
  const run = async (work: () => Promise<unknown>) => {
    setError('');
    try { await work(); setOpen(null); reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => api(open!.id ? `/planner/${open!.id}` : '/planner', { method: open!.id ? 'PUT' : 'POST', body: JSON.stringify(open) }));
  };
  const remove = async () => {
    if (await ask(`Delete "${open!.title}"?`)) run(() => api(`/planner/${open!.id}`, { method: 'DELETE' }));
  };
  const allow = async () => {
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === 'granted') await subscribeToPush();
  };

  const chip = (e: PlanEvent, full = false) => (
    <button
      key={e.id ?? `h-${e.event_date}`} type="button"
      onClick={(ev) => { ev.stopPropagation(); setError(''); setOpen(e); }}
      className="mt-1 block w-full truncate rounded px-1.5 py-1 text-left text-xs text-white"
      style={{ background: COLOURS[e.category] }} title={`${e.title} (${e.category})`}
    >
      {e.start_time ? `${e.start_time} ` : ''}{!e.personal && !e.holiday ? '[College] ' : ''}{e.title}{full ? ` · ${e.category}${e.venue ? ` · ${e.venue}` : ''}` : ''}
    </button>
  );

  return (
    <div className="space-y-4">
      <Title title="Activity Planner / Calendar" about="Your own planner: only you see the events you add. Reminders arrive at 5 pm the day before and at 8 am on the day.">
        {permission === 'default' && <button className={button} onClick={allow}>Turn on notifications</button>}
        <button className={primary} onClick={() => start(iso(new Date()))}>+ Create event</button>
      </Title>

      <div className="flex flex-wrap items-center gap-2">
        <button className={button} onClick={() => setCursor(new Date())}>Today</button>
        <button className={button} aria-label="Previous" onClick={() => move(-1)}>◀</button>
        <button className={button} aria-label="Next" onClick={() => move(1)}>▶</button>
        <h2 className="mx-2 text-lg font-bold">{heading}</h2>
        <div className="ml-auto flex gap-1">
          {(['Month', 'Week', 'Day'] as const).map((v) => <button key={v} className={view === v ? primary : button} aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 text-sm" aria-label="Categories">
        {Object.entries(COLOURS).map(([name, colour]) => (
          <label key={name} className="flex items-center gap-1.5">
            <input type="checkbox" checked={!hidden.includes(name)} onChange={() => setHidden((h) => (h.includes(name) ? h.filter((x) => x !== name) : [...h, name]))} />
            <span className="h-3 w-3 rounded-full" style={{ background: colour }} /> {name}
          </label>
        ))}
      </div>

      {view === 'Day' ? (
        <section className="rounded-xl border bg-white p-4 shadow-sm">
          {on(iso(cursor)).map((e) => chip(e, true))}
          {!on(iso(cursor)).length && <p className="text-sm text-gray-500">Nothing is planned on this day.</p>}
        </section>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
          <div className="grid min-w-[640px] grid-cols-7">
            {DAYS.map((d) => <div key={d} className="border-b bg-gray-50 px-2 py-2 text-xs font-semibold text-gray-600">{d}</div>)}
            {days.map((d) => {
              const key = iso(d);
              return (
                <div
                  key={key} onClick={() => start(key)}
                  className={`${view === 'Week' ? 'min-h-[220px]' : 'min-h-[100px]'} border-b border-r p-1.5 cursor-pointer hover:bg-rose-50 ${view === 'Month' && d.getMonth() !== cursor.getMonth() ? 'bg-gray-50 text-gray-400' : ''}`}
                >
                  <span className={`text-xs ${key === today() ? 'rounded-full bg-[#511414] px-1.5 py-0.5 font-bold text-white' : ''}`}>{d.getDate()}</span>
                  {on(key).map((e) => chip(e))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4" onClick={() => setOpen(null)}>
          <form role="dialog" aria-label="Event" onSubmit={save} onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-bold">{open.holiday ? 'College holiday' : !mayChange(open) ? 'College event' : open.id ? 'Edit event' : 'New event'}</h2>
            {!open.personal && open.id && open.department && <p className="text-sm text-gray-500">{open.department} department event</p>}
            {([['title', 'Title', 'text'], ['category', 'Category', 'select'], ['event_date', 'Date', 'date'], ['start_time', 'Time (optional)', 'time'], ['venue', 'Venue (optional)', 'text'], ['notes', 'Notes (optional)', 'text']] as const).map(([key, name, kind]) => {
              const props = {
                name: key, value: open[key] ?? '', disabled: !mayChange(open), className: `${field} mt-1 block w-full disabled:bg-gray-50`,
                onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setOpen({ ...open, [key]: e.target.value }),
              };
              return (
                <label key={key} className="block text-sm font-medium text-gray-700">
                  {name}
                  {kind === 'select'
                    ? <select {...props}>{Object.keys(COLOURS).map((c) => <option key={c} value={c}>{c}</option>)}</select>
                    : <input {...props} type={kind} required={key === 'title' || key === 'event_date'} maxLength={key === 'notes' ? 500 : 150} />}
                </label>
              );
            })}
            {canShare && !open.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!open.shared} onChange={(e) => setOpen({ ...open, shared: e.target.checked })} /> Show to the {hod ? 'department and college' : 'whole college'} (everyone sees it)</label>}
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2 pt-2">
              {mayChange(open) && open.id && <button type="button" className={`${button} mr-auto text-red-700`} onClick={remove}>Delete</button>}
              <button type="button" className={button} onClick={() => setOpen(null)}>Close</button>
              {mayChange(open) && <button type="submit" className={primary}>Save</button>}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
