import { useState } from 'react';
import { AdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import { api, useLiveData } from '@/hooks/useLiveData';

interface Holiday { date: string; name: string; addedBy: string | null }

const shown = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export default function Holidays() {
  const [holidays, reload] = useLiveData<Holiday[]>('/holidays', []);
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ ok: true, text: await work() });
      reload();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not save' });
    } finally {
      setBusy(false);
    }
  };

  const add = () => run(async () => {
    const { data } = await api('/holidays', { method: 'POST', body: JSON.stringify({ date, name }) });
    setDate('');
    setName('');
    return `Holiday added.${data.removed ? ` ${data.removed} automatic absent record(s) of that day were removed.` : ''}`;
  });
  const remove = (day: string) => run(async () => {
    await api(`/holidays/${day}`, { method: 'DELETE' });
    return 'Holiday removed.';
  });

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Holidays</h1>
          <p className="text-muted-foreground">No attendance reminders or automatic absents on these dates. Sundays are always off.</p>
        </div>

        {message && (
          <p role="status" className={`rounded-lg border p-3 text-sm ${message.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{message.text}</p>
        )}

        <section className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4 shadow-sm">
          <label className="text-sm font-medium text-gray-700">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block rounded-md border border-gray-300 bg-white px-3 py-2" />
          </label>
          <label className="min-w-[220px] flex-1 text-sm font-medium text-gray-700">
            Name
            <input value={name} maxLength={150} onChange={(e) => setName(e.target.value)} placeholder="For example, Pongal" className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2" />
          </label>
          <button type="button" disabled={busy || !date || !name.trim()} onClick={add} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">Add holiday</button>
        </section>

        <section className="space-y-2 rounded-xl border bg-white p-4 shadow-sm">
          {!holidays.length && <p className="text-sm text-gray-500">No holidays added.</p>}
          {holidays.map((h) => (
            <div key={h.date} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <span className="text-gray-900"><strong>{shown(h.date)}</strong> · {h.name}</span>
              <button type="button" disabled={busy} onClick={() => remove(h.date)} className="font-medium text-red-600">Remove</button>
            </div>
          ))}
        </section>
      </div>
    </AdminLayout>
  );
}
