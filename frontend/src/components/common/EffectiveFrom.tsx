import { useCallback, useEffect, useState } from 'react';
import { ask, notify } from '@/utils/dialog';

/** The date a timetable starts from, changed in place. Pass `value` when the page already has it. */
export function EffectiveFrom({ masterId, value, onSaved }: { masterId: number | string; value?: string | null; onSaved?: (date: string) => void }) {
  const [saved, setSaved] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const show = useCallback((from?: string | null) => { const d = String(from || '').slice(0, 10); setSaved(d); setDate(d); }, []);

  useEffect(() => {
    if (value !== undefined) { show(value); return; }
    fetch(`/api/v1/timetable-master/${masterId}`).then((r) => r.json()).then((b) => show(b.data?.effective_from)).catch(() => show(''));
  }, [masterId, value, show]);

  const save = async () => {
    if (!await ask(`Classes and attendance of this class will start on ${date.split('-').reverse().join('-')}. Nothing before that date is asked for or can be marked. Change the date?`, 'Change effective date')) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/timetable-master/${masterId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ effective_from: date }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || json.message || 'Could not save the date');
      setSaved(date);
      onSaved?.(date);
      await notify('Effective from date saved.');
    } catch (e) { await notify(e instanceof Error ? e.message : 'Could not save the date'); } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input type="date" aria-label="Effective from" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-md border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900" />
      {date && date !== saved && (
        <button type="button" disabled={busy} onClick={save} className="rounded-md bg-[#511414] px-3 py-1 text-xs font-semibold text-white disabled:opacity-50">Save date</button>
      )}
    </div>
  );
}
