import { useCallback, useEffect, useState } from 'react';
import { Download, Loader2, Search } from 'lucide-react';
import { api, downloadCsv } from '@/hooks/useLiveData';
import { notify } from '@/utils/dialog';

type Row = { id: number; date: string; day: string; hour: string; start: string | null; end: string | null; className: string; subject: string; fromStaff: string; toStaff: string; department: string; reason: string; status: string };
type Report = { total: number; page: number; pageSize: number; options: { classes: { id: number; name: string }[]; departments: { id: number; name: string }[] }; rows: Row[] };

const STATUSES = ['Waiting for staff', 'Waiting for approval', 'Approved', 'Declined by staff', 'Rejected', 'Cancelled'];
const field = 'w-full rounded-lg border bg-white px-3 py-2 text-sm';
const tone: Record<string, string> = {
  Approved: 'bg-green-100 text-green-800', 'Waiting for staff': 'bg-amber-100 text-amber-800', 'Waiting for approval': 'bg-blue-100 text-blue-800',
  'Declined by staff': 'bg-red-100 text-red-800', Rejected: 'bg-red-100 text-red-800', Cancelled: 'bg-gray-200 text-gray-700',
};
const clock = (t: string | null) => { if (!t) return ''; let [h, m] = t.split(':').map(Number); if (h < 7) h += 12; return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const day = (iso: string) => iso.split('-').reverse().join('-');

/** Hour alterations: from which staff to which staff, which day, hour and class. For the HOD, the principal, the vice principal and the Super Admin. */
export function HourAlterationReport() {
  const [filters, setFilters] = useState({ from: '', to: '', from_staff: '', to_staff: '', class_id: '', department_id: '', status: '' });
  const [page, setPage] = useState(1);
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);

  const query = (p: number, f = filters) => new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page: String(p) }).toString();
  const load = useCallback((p = 1, f = filters) => {
    setBusy(true);
    api(`/hour-alteration-report?${query(p, f)}`).then(({ data }) => { setReport(data); setPage(p); }).catch((e: Error) => notify(e.message)).finally(() => setBusy(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(1); }, [load]);

  const set = (key: keyof typeof filters, value: string) => setFilters((f) => ({ ...f, [key]: value }));
  const clear = () => { const empty = { from: '', to: '', from_staff: '', to_staff: '', class_id: '', department_id: '', status: '' }; setFilters(empty); load(1, empty); };
  const download = async (as: 'pdf' | 'csv') => {
    setBusy(true);
    try {
      const rows: Row[] = [];
      for (let p = 1; p <= 50; p += 1) {
        const { data } = await api(`/hour-alteration-report?${query(p)}`);
        rows.push(...data.rows);
        if (rows.length >= data.total || !data.rows.length) break;
      }
      if (!rows.length) { notify('There is nothing to download for these filters.'); return; }
      const table = rows.map((r) => ({
        Date: day(r.date), Day: r.day, Hour: r.hour, Time: `${clock(r.start)} - ${clock(r.end)}`, Class: r.className, Subject: r.subject,
        'From staff': r.fromStaff, 'To staff': r.toStaff, Department: r.department, Reason: r.reason, Status: r.status,
      }));
      if (as === 'csv') { downloadCsv('hour-alterations.csv', table); return; }
      const [{ default: jsPDF }, { default: autoTable }, { addCollegeHeader }] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('@/utils/collegeHeader')]);
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const y = await addCollegeHeader(doc, 6);
      doc.setFont('times', 'bold'); doc.setFontSize(13); doc.text('Hour Alteration Report', 148.5, y + 4, { align: 'center' });
      const keys = Object.keys(table[0]);
      autoTable(doc, {
        startY: y + 8, margin: { left: 8, right: 8 }, theme: 'grid',
        head: [keys], body: table.map((r) => keys.map((k) => (r as Record<string, string>)[k])),
        styles: { font: 'times', fontSize: 8, cellPadding: 1.2, lineColor: 0, lineWidth: 0.2, textColor: 0 },
        headStyles: { fillColor: 255, textColor: 0, fontStyle: 'bold', halign: 'center' },
      });
      doc.save('hour-alterations.pdf');
    } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  };

  const pages = report ? Math.max(1, Math.ceil(report.total / report.pageSize)) : 1;
  return (
    <div className="space-y-4">
      <h1 className="font-serif text-2xl font-bold text-gray-900">Hour Alteration Report</h1>
      <form onSubmit={(e) => { e.preventDefault(); load(1, filters); }} className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs font-medium">From date<input type="date" className={field} value={filters.from} onChange={(e) => set('from', e.target.value)} /></label>
        <label className="space-y-1 text-xs font-medium">To date<input type="date" className={field} value={filters.to} onChange={(e) => set('to', e.target.value)} /></label>
        <label className="space-y-1 text-xs font-medium">From staff<input className={field} placeholder="Name of the staff on leave" value={filters.from_staff} onChange={(e) => set('from_staff', e.target.value)} /></label>
        <label className="space-y-1 text-xs font-medium">To staff<input className={field} placeholder="Name of the staff taking the hour" value={filters.to_staff} onChange={(e) => set('to_staff', e.target.value)} /></label>
        {!!report?.options.departments.length && (
          <label className="space-y-1 text-xs font-medium">Department
            <select className={field} value={filters.department_id} onChange={(e) => set('department_id', e.target.value)}>
              <option value="">All departments</option>
              {report.options.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
        )}
        <label className="space-y-1 text-xs font-medium">Class
          <select className={field} value={filters.class_id} onChange={(e) => set('class_id', e.target.value)}>
            <option value="">All classes</option>
            {report?.options.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs font-medium">Status
          <select className={field} value={filters.status} onChange={(e) => set('status', e.target.value)}>
            <option value="">Any status</option>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-[#511414] px-4 py-2 text-sm font-semibold text-white"><Search className="h-4 w-4" /> Search</button>
          <button type="button" onClick={clear} className="rounded-lg border px-4 py-2 text-sm font-semibold text-gray-700">Clear</button>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-600">{busy ? 'Loading...' : `${report?.total ?? 0} hour alteration(s)`}</p>
        <div className="flex items-center gap-2">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {(['pdf', 'csv'] as const).map((f) => (
            <button key={f} type="button" onClick={() => download(f)} disabled={busy || !report?.total} className="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-semibold text-[#511414] disabled:opacity-50">
              <Download className="h-4 w-4" /> {f === 'pdf' ? 'PDF' : 'Excel'}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-white">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-gray-50 text-xs uppercase text-gray-500">
            <tr>{['Date', 'Hour', 'Class', 'Subject', 'From staff', 'To staff', 'Reason', 'Status'].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {report?.rows.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2 whitespace-nowrap">{day(r.date)}<div className="text-xs text-gray-500">{r.day}</div></td>
                <td className="px-3 py-2 whitespace-nowrap">{r.hour}<div className="text-xs text-gray-500">{clock(r.start)} - {clock(r.end)}</div></td>
                <td className="px-3 py-2">{r.className}<div className="text-xs text-gray-500">{r.department}</div></td>
                <td className="px-3 py-2">{r.subject}</td>
                <td className="px-3 py-2 font-medium">{r.fromStaff}</td>
                <td className="px-3 py-2 font-medium">{r.toStaff}</td>
                <td className="px-3 py-2">{r.reason}</td>
                <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone[r.status] || ''}`}>{r.status}</span></td>
              </tr>
            ))}
            {report && !report.rows.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-gray-500">No hour alterations match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <button type="button" disabled={page <= 1 || busy} onClick={() => load(page - 1, filters)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Previous</button>
          <span>Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages || busy} onClick={() => load(page + 1, filters)} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  );
}
