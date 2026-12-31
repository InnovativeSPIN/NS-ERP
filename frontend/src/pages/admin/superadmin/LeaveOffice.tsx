// The leave pages. Leave Admin: waiting forms, records and reports. Super Admin: cancellation requests and leave accounts.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, X, Download, ArrowLeft, Printer, Paperclip } from 'lucide-react';
import { Pick, downloadProof } from '@/components/staffLeave/StaffLeave';
import { downloadStaffForm, downloadStaffForms } from '@/utils/staffLeaveFormPdf';
import { downloadStudentLeave } from '@/utils/studentLeavePdf';
import { getStudentDocumentUrl } from '@/utils/imageUrl';
import { AdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import { api, useLiveData } from '@/hooks/useLiveData';
import { downloadTablePdf, type PdfTable } from '@/utils/pdfReport';
import { ask, askText } from '@/utils/dialog';
import { useAuth } from '@/contexts/AuthContext';

type LeaveRecord = { key: string; formId: number | null; facultyId: number; name: string; code: string; department: string; type: string; from: string; to: string; days: number | null; reason: string; status: string; statusText: string; approval: string; applied: string; hasProof?: boolean };
type StudentRecord = { id: number; name: string; code: string; department: string; className: string; type: string; from: string; to: string; days: string; reason: string; status: string; attachment?: string | null; cancelStatus?: string | null; cancelReason?: string | null };
type Account = { id: number; name: string; code: string; department: string; clThisMonth: number; overallCl: number; clYear: number; odYear: number; lopYear: number; permissionThisMonth: number };
type Adjustment = { id: number; field: string; days: string; month: string; note: string; by: string; createdAt: string };

const card = 'rounded-xl border bg-white p-4 md:p-5 shadow-sm text-gray-900';
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';
const primary = 'inline-flex items-center gap-1.5 rounded-lg bg-[#511414] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const day = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('-') : '');
const FIELDS: [string, string][] = [['cl', 'CL of the month'], ['overall_cl', 'Overall CL balance'], ['lop', 'Loss of pay'], ['od', 'On duty'], ['permission', 'Permission']];
const thisMonth = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// last year, this year and next
const monthOptions = () => {
  const year = Number(thisMonth().slice(0, 4));
  return [year - 1, year, year + 1].flatMap((y) => MONTHS.map((name, i) => [`${y}-${String(i + 1).padStart(2, '0')}`, `${name} ${y}`]));
};
const problem = (e: unknown) => window.alert(e instanceof Error ? e.message : 'Something went wrong. Try again.');

const Table = ({ head, children }: { head: string[]; children: React.ReactNode }) => (
  <div className="max-h-[28rem] overflow-auto">
    <table className="w-full text-sm">
      <thead className="sticky top-0 bg-gray-50 text-left"><tr>{head.map((h) => <th key={h} className="whitespace-nowrap px-2 py-2 font-semibold">{h}</th>)}</tr></thead>
      <tbody className="divide-y align-top">{children}</tbody>
    </table>
  </div>
);

const small = 'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold';
// every approval is in: the form can be printed
const approved = (r: LeaveRecord) => !!r.formId && ['approved', 'cancel_requested'].includes(r.status);
const FormButtons = ({ r }: { r: LeaveRecord }) => (!r.formId ? null : (
  <div className="flex gap-1">
    {approved(r) && <button type="button" onClick={() => downloadStaffForm(r.formId!, true).catch(problem)} className={small}><Printer className="h-3.5 w-3.5" /> Print</button>}
    {approved(r) && <button type="button" aria-label="Download form" onClick={() => downloadStaffForm(r.formId!).catch(problem)} className={small}><Download className="h-3.5 w-3.5" /></button>}
    {r.hasProof && <button type="button" aria-label="Download proof" onClick={() => downloadProof(r.formId!).catch(problem)} className={small}><Paperclip className="h-3.5 w-3.5" /></button>}
  </div>
));

const RecordRows = ({ rows }: { rows: LeaveRecord[] }) => (
  <Table head={['Staff', 'Type', 'Dates', 'Days', 'Reason', 'Status', 'Approval details', 'Applied', 'Form']}>
    {rows.map((r) => (
      <tr key={r.key}>
        <td className="px-2 py-1.5">{r.name}<span className="block text-[11px] text-gray-500">{r.department}</span></td>
        <td className="px-2 py-1.5">{r.type}</td>
        <td className="whitespace-nowrap px-2 py-1.5">{day(r.from)}{r.to !== r.from ? ` to ${day(r.to)}` : ''}</td>
        <td className="px-2 py-1.5">{r.days ?? ''}</td>
        <td className="px-2 py-1.5">{r.reason}</td>
        <td className="px-2 py-1.5 font-medium">{r.statusText}</td>
        <td className="px-2 py-1.5 text-xs text-gray-600">{r.approval}</td>
        <td className="whitespace-nowrap px-2 py-1.5">{day(r.applied)}</td>
        <td className="px-2 py-1.5"><FormButtons r={r} /></td>
      </tr>
    ))}
  </Table>
);

function Requests({ records, reload }: { records: LeaveRecord[]; reload: () => void }) {
  const waiting = records.filter((r) => r.status === 'cancel_requested');
  const answer = async (r: LeaveRecord, approve: boolean) => {
    const remarks = approve ? '' : await askText('Why are you refusing the cancellation?');
    if (remarks === null) return;
    if (approve && !await ask(`Reverse the ${r.type.toLowerCase()} of ${r.name}? The timetable changes are removed and the balance restored.`)) return;
    try {
      await api(`/staff-leave/forms/${r.formId}/reversal`, { method: 'PUT', body: JSON.stringify({ approve, remarks }) });
      reload();
    } catch (e) { problem(e); }
  };
  return (
    <section className={card}>
      <h3 className="font-serif text-lg font-bold">Cancellation requests</h3>
      {!waiting.length && <p className="text-sm text-gray-500">No cancellation is waiting for you.</p>}
      <ul className="divide-y">
        {waiting.map((r) => (
          <li key={r.key} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{r.name} <span className="font-normal text-gray-500">· {r.department} · {r.type} · {day(r.from)}{r.to !== r.from ? ` to ${day(r.to)}` : ''}</span></p>
              <p className="text-xs text-gray-600">{r.reason}. {r.approval}</p>
            </div>
            <button type="button" onClick={() => answer(r, true)} className="inline-flex items-center gap-1.5 rounded-lg bg-green-700 px-3 py-1.5 text-xs font-semibold text-white"><Check className="h-4 w-4" /> Approve and reverse</button>
            <button type="button" onClick={() => answer(r, false)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-600"><X className="h-4 w-4" /> Refuse</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AccountView({ id }: { id: number }) {
  const [data, reload] = useLiveData<{ account: Account; records: LeaveRecord[]; adjustments: Adjustment[] } | null>(`/staff-leave/accounts/${id}`, null);
  const [form, setForm] = useState({ field: 'cl', days: '', month: thisMonth(), note: '' });
  const [busy, setBusy] = useState(false);
  if (!data || data.account.id !== id) return <p className="text-sm text-gray-600" role="status">Loading...</p>;
  const a = data.account;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!await ask(`Change ${a.name}'s account? This is recorded and cannot be removed.`)) return;
    setBusy(true);
    try {
      await api(`/staff-leave/accounts/${id}/adjustments`, { method: 'POST', body: JSON.stringify({ ...form, days: Number(form.days) }) });
      setForm({ ...form, days: '', note: '' });
      reload();
    } catch (err) { problem(err); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {([['Available CL', a.clThisMonth], ['Overall CL of 12', a.overallCl], ['CL taken this year', a.clYear], ['On duty taken', a.odYear], ['Loss of pay taken', a.lopYear], ['Available permission', a.permissionThisMonth]] as const).map(([label, value]) => (
          <div key={label} className="rounded-xl border bg-white p-3"><p className="text-xs font-semibold text-gray-600">{label}</p><p className="text-2xl font-bold text-[#511414]">{value}</p></div>
        ))}
      </div>
      <form onSubmit={save} className={`${card} grid gap-3 md:grid-cols-4`}>
        <h3 className="font-serif text-lg font-bold md:col-span-4">Add a credit or deduction</h3>
        <label className="text-xs font-semibold text-gray-600">What to change<Pick label="What to change" value={form.field} onChange={(field) => setForm({ ...form, field })} options={FIELDS} /></label>
        <label className="text-xs font-semibold text-gray-600">Days (+ credit, - deduct)<input required type="text" inputMode="decimal" pattern="-?\d+(\.5)?" title="Like 1, 0.5 or -2" className={input} value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value.replace(/[^0-9.-]/g, '') })} /></label>
        <label className="text-xs font-semibold text-gray-600">Month<Pick label="Month" value={form.month} onChange={(month) => setForm({ ...form, month })} options={monthOptions()} /></label>
        <label className="text-xs font-semibold text-gray-600">Why<input required maxLength={500} className={input} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
        <div className="md:col-span-4"><button type="submit" disabled={busy} className={primary}>Save change</button></div>
      </form>
      <section className={card}>
        <h3 className="font-serif text-lg font-bold">Manual changes</h3>
        {!data.adjustments.length && <p className="text-sm text-gray-500">No manual change yet.</p>}
        {!!data.adjustments.length && (
          <Table head={['Date', 'Change', 'Days', 'Month', 'Why', 'By']}>
            {data.adjustments.map((x) => (
              <tr key={x.id}>{[day(x.createdAt), FIELDS.find(([v]) => v === x.field)?.[1], Number(x.days), x.month, x.note, x.by].map((v, i) => <td key={i} className="px-2 py-1.5">{v}</td>)}</tr>
            ))}
          </Table>
        )}
      </section>
      <section className={card}><h3 className="font-serif text-lg font-bold">Leave history</h3><RecordRows rows={data.records} /></section>
    </div>
  );
}

const REPORTS: [string, string][] = [
  ['register', 'Daily / date range report (staff and students)'], ['institution', 'Institution leave report'], ['statement', 'Individual leave statement'], ['departments', 'Department-wise summary'],
  ['balances', 'Leave balance details'], ['transactions', 'Transaction history'], ['cancellations', 'Cancellations and reversals'],
];

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

function Reports({ staff }: { staff: Account[] }) {
  const [type, setType] = useState('register');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [department, setDepartment] = useState('');
  const [faculty, setFaculty] = useState('');
  const [busy, setBusy] = useState(false);
  const download = async (format: 'pdf' | 'xlsx') => {
    setBusy(true);
    const query = new URLSearchParams({ type, faculty, format, ...(type === 'register' ? { from, to, departmentName: department } : {}) });
    try {
      if (format === 'pdf') {
        const { data } = await api(`/staff-leave/reports?${query}`) as { data: { title: string; tables: PdfTable[] } };
        await downloadTablePdf(data.title, `${type}-leave-report.pdf`, data.tables, true, type === 'register' ? ['Leave Admin', 'Principal', 'Joint Secretary', 'Secretary'] : undefined);
      } else {
        const res = await fetch(`/api/v1/staff-leave/reports?${query}`);
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not make the file');
        const link = document.createElement('a');
        link.href = URL.createObjectURL(await res.blob());
        link.download = `${type}-leave-report.xlsx`;
        link.click();
        URL.revokeObjectURL(link.href);
      }
    } catch (e) { problem(e); } finally { setBusy(false); }
  };
  const off = busy || (type === 'statement' && !faculty);
  return (
    <section className={`${card} grid gap-3 md:grid-cols-2`}>
      <h3 className="font-serif text-lg font-bold md:col-span-2">Reports</h3>
      <label className="text-xs font-semibold text-gray-600">Report<Pick label="Report" value={type} onChange={setType} options={REPORTS} /></label>
      {type === 'statement' && (
        <label className="text-xs font-semibold text-gray-600">Staff member<Pick label="Staff member" placeholder="Choose a staff member" value={faculty} onChange={setFaculty} options={staff.map((s) => [String(s.id), `${s.name} (${s.department})`])} /></label>
      )}
      {type === 'register' && (
        <>
          <label className="text-xs font-semibold text-gray-600">Department<Pick label="Department" value={department} onChange={setDepartment} options={[['', 'All departments'], ...[...new Set(staff.map((s) => s.department))].map((d) => [d, d])]} /></label>
          <label className="text-xs font-semibold text-gray-600">From<input type="date" className={input} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="text-xs font-semibold text-gray-600">To<input type="date" className={input} value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        </>
      )}
      <div className="flex gap-2 md:col-span-2">
        <button type="button" disabled={off} onClick={() => download('pdf')} className={primary}><Download className="h-4 w-4" /> PDF</button>
        <button type="button" disabled={off} onClick={() => download('xlsx')} className={primary}><Download className="h-4 w-4" /> Excel</button>
      </div>
    </section>
  );
}

/** Forms waiting for an HOD, the Vice Principal or the Principal; the Leave Admin may answer for them. */
function Approvals({ records, reload }: { records: LeaveRecord[]; reload: () => void }) {
  const [busy, setBusy] = useState('');
  const waiting = records.filter((r) => r.formId && ['pending', 'hod_approved', 'vp_approved'].includes(r.status));
  const answer = async (r: LeaveRecord, approve: boolean) => {
    const remarks = approve ? '' : await askText('Why are you rejecting this form?');
    if (remarks === null) return;
    if (approve && !await ask(`Approve this step of ${r.name}'s ${r.type.toLowerCase()}? It then goes to the next approver, or is fully approved if this was the last.`)) return;
    setBusy(r.key);
    try {
      await api(`/staff-leave/forms/${r.formId}/decision`, { method: 'PUT', body: JSON.stringify({ approve, remarks }) });
      reload();
    } catch (e) { problem(e); } finally { setBusy(''); }
  };
  return (
    <section className={card}>
      <h3 className="font-serif text-lg font-bold">Waiting for approval</h3>
      <p className="text-xs text-gray-500">A form appears here once every substitute staff member has accepted.</p>
      {!waiting.length && <p className="pt-2 text-sm text-gray-500">No form is waiting.</p>}
      <ul className="divide-y">
        {waiting.map((r) => (
          <li key={r.key} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{r.name} <span className="font-normal text-gray-500">· {r.department} · {r.type} · {day(r.from)}{r.to !== r.from ? ` to ${day(r.to)}` : ''}</span></p>
              <p className="text-xs text-gray-600">{r.statusText}. {r.reason}. {r.approval}</p>
            </div>
            {r.hasProof && <button type="button" onClick={() => downloadProof(r.formId!).catch(problem)} className={small}><Paperclip className="h-3.5 w-3.5" /> Proof</button>}
            <button type="button" disabled={!!busy} onClick={() => answer(r, true)} className="inline-flex items-center gap-1.5 rounded-lg bg-green-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-4 w-4" /> Approve</button>
            <button type="button" disabled={!!busy} onClick={() => answer(r, false)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-600 disabled:opacity-50"><X className="h-4 w-4" /> Reject</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every approved form in the list, one after another, each on its own page. */
function PrintAll({ rows }: { rows: LeaveRecord[] }) {
  const [busy, setBusy] = useState(false);
  const ids = rows.filter(approved).map((r) => r.formId!);
  const run = async (print: boolean) => {
    setBusy(true);
    try { await downloadStaffForms(ids, print); } catch (e) { problem(e); } finally { setBusy(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={busy || !ids.length} onClick={() => run(true)} className={primary}><Printer className="h-4 w-4" /> Print all approved ({ids.length})</button>
      <button type="button" disabled={busy || !ids.length} onClick={() => run(false)} className={primary}><Download className="h-4 w-4" /> Download as one PDF</button>
      {busy && <span role="status" className="text-xs text-gray-600">Preparing the forms...</span>}
    </div>
  );
}

function StudentRecords() {
  const [rows] = useLiveData<StudentRecord[]>('/staff-leave/student-records', []);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = rows.filter((r) => `${r.name} ${r.code} ${r.department} ${r.className} ${r.type} ${r.status} ${r.from}`.toLowerCase().includes(search.toLowerCase()));
  const ready = shown.filter((r) => r.status === 'approved');
  const all = async (print: boolean) => {
    setBusy(true);
    try { await downloadStudentLeave(ready.map((r) => r.id), print); } catch (e) { problem(e); } finally { setBusy(false); }
  };
  return (
    <section className={`${card} space-y-3`}>
      <input className={input} placeholder="Search student, department, class or status" aria-label="Search student leave" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !ready.length} onClick={() => all(true)} className={primary}><Printer className="h-4 w-4" /> Print all approved ({ready.length})</button>
        <button type="button" disabled={busy || !ready.length} onClick={() => all(false)} className={primary}><Download className="h-4 w-4" /> Download as one PDF</button>
        {busy && <span role="status" className="text-xs text-gray-600">Preparing the forms...</span>}
      </div>
      <p className="text-xs text-gray-500">{shown.length} of {rows.length} records</p>
      <Table head={['Student', 'Class', 'Type', 'Dates', 'Days', 'Reason', 'Status', 'Form']}>
        {shown.slice(0, 500).map((r) => (
          <tr key={r.id}>
            {[`${r.name} (${r.code || '-'})`, `${r.department} ${r.className}`, r.type, `${day(r.from)}${r.to !== r.from ? ` to ${day(r.to)}` : ''}`, Number(r.days), r.reason, r.cancelStatus === 'requested' ? `approved, student asked the HOD to cancel: ${r.cancelReason}` : r.status].map((v, i) => <td key={i} className="px-2 py-1.5">{v}</td>)}
            <td className="px-2 py-1.5">
              <div className="flex gap-1">
                {r.status === 'approved' && <button type="button" onClick={() => downloadStudentLeave(r.id, true).catch(problem)} className={small}><Printer className="h-3.5 w-3.5" /> Print</button>}
                {r.status === 'approved' && <button type="button" aria-label="Download form" onClick={() => downloadStudentLeave(r.id).catch(problem)} className={small}><Download className="h-3.5 w-3.5" /></button>}
                {r.attachment && <a aria-label="View document" href={getStudentDocumentUrl(r.attachment)} target="_blank" rel="noreferrer" className={small}><Paperclip className="h-3.5 w-3.5" /></a>}
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </section>
  );
}


export default function LeaveOffice() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const mine = user?.role === 'leave-admin' ? ['approvals', 'records', 'students', 'reports'] : ['requests', 'accounts'];
  const tab = mine.includes(params.get('tab') || '') ? params.get('tab')! : mine[0];
  useEffect(() => { if (params.get('tab') !== tab) setParams({ tab }, { replace: true }); }, [params, setParams, tab]);
  const [kind, setKind] = useState('');
  const [records, reload] = useLiveData<LeaveRecord[]>('/staff-leave/records', []);
  const [staff, reloadStaff] = useLiveData<Account[]>('/staff-leave/overview', []);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [chosen, setChosen] = useState(0);
  const has = (text: string) => text.toLowerCase().includes(search.toLowerCase());
  const shown = records.filter((r) => (!status || r.status === status) && (!kind || r.type === kind) && has(`${r.name} ${r.code} ${r.department} ${r.type} ${r.reason}`));
  return (
    <AdminLayout>
      <div className="space-y-4">
        <h1 className="font-serif text-2xl font-bold text-gray-900">{tab === 'requests' ? 'Cancellation Requests' : tab === 'accounts' ? 'Leave Accounts' : 'Leave Management'}</h1>
        {tab === 'approvals' && <Approvals records={records} reload={reload} />}
        {tab === 'requests' && <Requests records={records} reload={reload} />}
        {tab === 'students' && <StudentRecords />}
        {tab === 'records' && (
          <section className={`${card} space-y-3`}>
            <div className="grid gap-3 md:grid-cols-3">
              <input className={input} placeholder="Search staff, department, type or reason" aria-label="Search records" value={search} onChange={(e) => setSearch(e.target.value)} />
              <Pick label="Status" value={status} onChange={setStatus} options={[['', 'All statuses'], ...new Map(records.map((r) => [r.status, r.statusText]))]} />
              <Pick label="Type" value={kind} onChange={setKind} options={[['', 'All types'], ...[...new Set(records.map((r) => r.type))].map((t) => [t, t] as [string, string])]} />
            </div>
            <PrintAll rows={shown} />
            <p className="text-xs text-gray-500">{shown.length} of {records.length} records</p>
            <RecordRows rows={shown.slice(0, 500)} />
          </section>
        )}
        {tab === 'accounts' && (chosen ? (
          <>
            <button type="button" onClick={() => setChosen(0)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#511414] bg-white px-4 py-2 text-sm font-semibold text-[#511414] hover:bg-[#511414] hover:text-white"><ArrowLeft className="h-4 w-4" /> All staff</button>
            <h2 className="font-serif text-xl font-bold text-gray-900">{staff.find((s) => s.id === chosen)?.name}</h2>
            <AccountView id={chosen} />
          </>
        ) : (
          <section className={`${card} space-y-3`}>
            <input className={input} placeholder="Search staff name, code or department" aria-label="Search staff" value={search} onChange={(e) => setSearch(e.target.value)} />
            <Table head={['Staff', 'Department', 'Available CL', 'Overall CL', 'CL taken', 'OD taken', 'LOP taken', '']}>
              {staff.filter((s) => has(`${s.name} ${s.code} ${s.department}`)).map((s) => (
                <tr key={s.id}>
                  {[s.name, s.department, s.clThisMonth, s.overallCl, s.clYear, s.odYear, s.lopYear].map((v, i) => <td key={i} className="px-2 py-1.5">{v}</td>)}
                  <td className="px-2 py-1.5"><button type="button" onClick={() => setChosen(s.id)} className="rounded-lg border px-3 py-1 text-xs font-semibold">Open account</button></td>
                </tr>
              ))}
            </Table>
          </section>
        ))}
        {tab === 'reports' && <Reports staff={staff} />}
      </div>
    </AdminLayout>
  );
}
