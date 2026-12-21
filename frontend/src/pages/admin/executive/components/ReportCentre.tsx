import React, { useEffect, useState } from 'react';
import { api } from '@/hooks/useLiveData';
import { apiFetch } from '@/lib/apiFetch';
import { recordDownload } from '@/utils/recordDownload';
import { toast } from '@/components/ui/sonner';
import { ask } from '@/utils/dialog';

export type ReportTab = 'reports' | 'scheduled-reports' | 'report-templates';

interface Centre {
  templates: { key: string; name: string; about: string; columns: string[] }[];
  schedules: { id: number; name: string; frequency: string; nextRun: string; lastRun: string | null }[];
  files: { name: string; sizeKb: number; createdAt: string }[];
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not yet');
const tomorrow8 = () => {
  const d = new Date(Date.now() + 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T08:00`;
};
const card = 'min-w-0 border rounded-xl bg-white p-4 shadow-sm';
const button = 'px-3 py-1.5 border rounded-lg text-xs font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50';
const primary = 'px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50';

export default function ReportCentre({ tab }: { tab: ReportTab }) {
  const [data, setData] = useState<Centre>({ templates: [], schedules: [], files: [] });
  const [form, setForm] = useState({ report: 'academic-performance', frequency: 'weekly', firstRun: tomorrow8() });
  const [busy, setBusy] = useState(false);

  const load = () => api('/executive/audit/reports').then((b) => setData(b.data)).catch((e) => toast.error(e.message));
  useEffect(() => { load(); }, []);

  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      await load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  const post = (path: string, body: object = {}) => api(path, { method: 'POST', body: JSON.stringify(body) });

  const download = async (name: string) => {
    const res = await apiFetch(`/api/v1/executive/audit/reports/files/${encodeURIComponent(name)}`);
    if (!res.ok) return toast.error('That report could not be downloaded');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await res.blob());
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
    recordDownload(name);
  };

  const files = (
    <div className={card}>
      <h3 className="font-bold text-gray-800 text-sm mb-3">Prepared copies</h3>
      {data.files.length === 0 && <p className="py-4 text-center text-xs text-gray-500">No copies yet.</p>}
      {data.files.map((f) => (
        <div key={f.name} className="flex items-center justify-between gap-3 border-b border-gray-50 py-2 last:border-0 text-xs">
          <span className="break-all text-gray-900">{f.name}<span className="block text-gray-500">{when(f.createdAt)} · {f.sizeKb} KB</span></span>
          <button type="button" className={button} onClick={() => download(f.name)}>Download</button>
        </div>
      ))}
    </div>
  );

  if (tab === 'reports') {
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={card}>
          <h3 className="font-bold text-gray-800 text-sm mb-3">Make a report now (CSV)</h3>
          {data.templates.map((t) => (
            <div key={t.key} className="flex items-center justify-between gap-3 border-b border-gray-50 py-2.5 last:border-0">
              <div><p className="text-sm font-semibold text-gray-900">{t.name}</p><p className="text-xs text-gray-500">{t.about}</p></div>
              <button type="button" className={button} disabled={busy} onClick={() => act(() => post('/executive/audit/reports/generate', { report: t.key }), `${t.name} is ready`)}>Generate</button>
            </div>
          ))}
        </div>
        {files}
      </div>
    );
  }

  if (tab === 'report-templates') {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {data.templates.map((t) => (
          <div key={t.key} className={card}>
            <h3 className="font-bold text-gray-800 text-sm">{t.name}</h3>
            <p className="text-xs text-gray-500 mb-3">{t.about}</p>
            <p className="text-xs font-semibold text-gray-600 mb-1">Columns</p>
            <div className="flex flex-wrap gap-1.5">{t.columns.map((c) => <span key={c} className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-700">{c}</span>)}</div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <form
        className={`${card} flex flex-wrap items-end gap-3`}
        onSubmit={(e) => {
          e.preventDefault();
          act(() => post('/executive/audit/reports/schedules', { ...form, firstRun: new Date(form.firstRun).toISOString() }), 'Report scheduled');
        }}
      >
        <label className="text-xs font-medium text-gray-600">Report
          <select className="mt-1 block px-3 py-2 text-sm border rounded-lg bg-white" value={form.report} onChange={(e) => setForm({ ...form, report: e.target.value })}>
            {data.templates.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-gray-600">How often
          <select className="mt-1 block px-3 py-2 text-sm border rounded-lg bg-white" value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })}>
            <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Every 30 days</option>
          </select>
        </label>
        <label className="text-xs font-medium text-gray-600">First copy on
          <input type="datetime-local" required className="mt-1 block px-3 py-1.5 text-sm border rounded-lg bg-white" value={form.firstRun} onChange={(e) => setForm({ ...form, firstRun: e.target.value })} />
        </label>
        <button type="submit" className={primary} disabled={busy}>Schedule report</button>
        <p className="basis-full text-xs text-gray-500">Copies are made while the server is running, and the Super Admin and executives are notified. They are not emailed.</p>
      </form>
      <div className={card}>
        <h3 className="font-bold text-gray-800 text-sm mb-3">Scheduled Reports</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs [&_th]:pr-3 [&_td]:pr-3">
            <thead><tr className="border-b border-gray-100 text-gray-500">{['Report', 'How often', 'Next copy', 'Last copy', ''].map((h) => <th key={h} className="pb-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {data.schedules.map((s) => (
                <tr key={s.id} className="border-b border-gray-50 last:border-0">
                  <td className="py-2.5 font-semibold text-gray-900">{s.name}</td>
                  <td className="py-2.5 capitalize text-gray-600">{s.frequency}</td>
                  <td className="py-2.5 text-gray-600">{when(s.nextRun)}</td>
                  <td className="py-2.5 text-gray-600">{when(s.lastRun)}</td>
                  <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                    <button type="button" className={button} disabled={busy} onClick={() => act(() => post(`/executive/audit/reports/schedules/${s.id}/run`), 'Copy made')}>Run now</button>
                    <button type="button" className={button} disabled={busy} onClick={async () => await ask(`Stop the ${s.frequency} ${s.name} report?`) && act(() => api(`/executive/audit/reports/schedules/${s.id}`, { method: 'DELETE' }), 'Schedule removed')}>Delete</button>
                  </td>
                </tr>
              ))}
              {data.schedules.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-gray-500">No scheduled reports.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      {files}
    </div>
  );
}
