// The timetable every login sees: one small rounded box per period; click a box for the details.
// The period running right now is marked "Live".
import { useEffect, useRef, useState } from 'react';
import { formatPeriodTime } from '@/utils/periodTime';
import { cellName, loadShortNames } from '@/utils/shortName';
import { useTimetableChanges, type TimetableTarget } from '@/components/TimetableChanges';

export interface GridPeriod { id: number; label: string; start?: string; end?: string; isBreak?: boolean }
export interface GridEntry { name?: string; code?: string; lab?: boolean; details: [string, unknown][] }

/** An hour without a subject (NM, Fractal Course, Library...) is named by its note: "NM - Naan Mudhalvan - Mr.X". */
export function activityName(notes?: unknown): { code: string; name: string } | null {
  const [code, name] = String(notes || '').split(' - ').map((part) => part.trim());
  return code ? { code, name: name || code } : null;
}

// afternoon times are sometimes stored without the 12 hours ("03:40"); no class starts before 7
const minutes = (time?: string) => {
  const [h, m] = String(time || '').split(':').map(Number);
  return Number.isFinite(m) ? (h < 7 ? h + 12 : h) * 60 + m : NaN;
};

export function WeekGrid({ days, periods, entries, changesFor }: {
  days: string[];
  periods: GridPeriod[];
  entries: (day: string, periodId: number) => GridEntry[];
  /** whose approved leave cover to mark in the hours it falls in */
  changesFor?: TimetableTarget;
}) {
  const changes = useTimetableChanges(changesFor);
  const marks = (day: string, periodId: number) => changes
    .filter((c) => c.periodSlotId === periodId && new Date(`${c.date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long' }) === day)
    .map((c) => `${new Date(`${c.date}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}: ${c.mine ? `you take ${c.className}` : c.substitute}`);
  const [now, setNow] = useState(() => new Date());
  const [open, setOpen] = useState<{ title: string; entries: GridEntry[]; live: boolean } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  useEffect(() => { loadShortNames().then(setTyped); }, []);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);

  const today = now.toLocaleDateString('en-US', { weekday: 'long' });
  const time = now.getHours() * 60 + now.getMinutes();
  const range = (p: GridPeriod) => p.start && p.end ? `${formatPeriodTime(p.start)} – ${formatPeriodTime(p.end)}` : '';

  return (
    <div className="timetable-scroll overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-center">
        <thead>
          <tr>
            <th className="w-10" />
            {periods.map((p) => (
              <th key={p.id} title={range(p)} className="px-1 text-[11px] font-semibold text-gray-500">
                {p.isBreak ? '' : p.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day}>
              <th className={`text-[11px] font-bold ${day === today ? 'text-primary' : 'text-gray-500'}`}>{day.slice(0, 3)}</th>
              {periods.map((p) => {
                const found = p.isBreak ? [] : entries(day, p.id);
                const live = day === today && time >= minutes(p.start) && time < minutes(p.end);
                const altered = marks(day, p.id);
                const note = altered.map((line) => (
                  <div key={line} className="mt-0.5 rounded-md bg-amber-100 px-1 text-[10px] font-semibold leading-tight text-amber-900">{line}</div>
                ));
                if (!found.length) {
                  return (
                    <td key={p.id}>
                      <div title={p.isBreak ? `${p.label} ${range(p)}` : undefined}
                        className={`h-9 rounded-xl text-xs leading-9 ${p.isBreak ? 'bg-amber-50 text-amber-600' : 'bg-gray-50 text-gray-300'} ${live ? 'ring-2 ring-green-500' : ''}`}>
                        {p.isBreak ? '☕' : '–'}
                      </div>
                      {note}
                    </td>
                  );
                }
                return (
                  <td key={p.id}>
                    <button type="button"
                      onClick={() => setOpen({ title: `${day} · ${p.label} ${range(p) && `(${range(p)})`}`, entries: found, live })}
                      className={`relative flex h-9 w-full min-w-[56px] items-stretch overflow-hidden rounded-xl border border-gray-200 text-xs font-semibold transition hover:shadow ${live ? 'ring-2 ring-green-500' : ''}`}>
                      {/* one box for the hour, split when it holds a lecture and a lab */}
                      {[...new Map(found.map((e) => [e.lab && found.length > 1 && !/LAB$/.test(cellName(e, typed)) ? `${cellName(e, typed)} LAB` : cellName(e, typed), !!e.lab]))].map(([text, lab], i) => (
                        <span key={text} className={`flex min-w-0 flex-1 items-center justify-center truncate px-1 ${i ? 'border-l border-white' : ''} ${lab ? 'bg-green-50 text-green-900' : 'bg-primary/5 text-gray-800'}`}>{text}</span>
                      ))}
                      {live && <span aria-label="Live now" className="absolute right-1 top-1 h-2 w-2 animate-pulse rounded-full bg-green-500" />}
                    </button>
                    {note}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {open && (
        <dialog ref={dialog} onClose={() => setOpen(null)} onClick={(e) => e.target === dialog.current && dialog.current?.close()}
          className="w-[min(92vw,360px)] rounded-2xl p-0 shadow-xl backdrop:bg-black/40">
          <div className="space-y-3 p-4 text-left">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-semibold text-gray-900">
                {open.title} {open.live && <span className="ml-1 rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800">Live</span>}
              </p>
              <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="text-gray-500">✕</button>
            </div>
            {open.entries.map((e, i) => (
              <div key={i} className="rounded-xl border p-3">
                <p className="font-bold text-gray-900">{e.name || e.code}</p>
                <dl className="mt-1 space-y-0.5 text-sm">
                  {[['Code', e.code] as [string, unknown], ...e.details].filter(([, v]) => v).map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-3">
                      <dt className="text-gray-500">{label}</dt>
                      <dd className="text-right text-gray-800">{String(value)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </dialog>
      )}
    </div>
  );
}
