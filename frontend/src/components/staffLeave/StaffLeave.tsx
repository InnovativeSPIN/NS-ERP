// Leave Management: the three staff forms, the approvals list and the leave balances.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Download, Trash2, Check, X, Plus } from 'lucide-react';
import { downloadStaffForm } from '@/utils/staffLeaveFormPdf';

type Kind = 'cl' | 'od' | 'permission';
type Summary = { clThisMonth: number; overallCl: number; lopThisMonth: number; lopYear: number; clYear: number; odThisMonth: number; odYear: number; permissionThisMonth: number };
type Form = { id: number; kind: Kind; from_date: string; to_date: string; status: string; remarks: string | null; details: any; name?: string; department?: string };
type Mine = { me: { code: string; name: string; designation: string; department: string; phone: string }; today: string; summary: Summary; forms: Form[] };

const api = async (path: string, method = 'GET', body?: unknown) => {
  const res = await fetch(`/api/v1/staff-leave${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || 'Something went wrong. Try again.');
  return json.data;
};
const problem = (e: unknown) => window.alert(e instanceof Error ? e.message : 'Something went wrong. Try again.');

const NAMES: Record<Kind, string> = { cl: 'Casual Leave', od: 'On-Duty', permission: 'One Hour Permission' };
const STATUS: Record<string, [string, string]> = {
  pending: ['Waiting for HOD', 'bg-amber-100 text-amber-800'],
  hod_approved: ['Waiting for Principal / VP', 'bg-blue-100 text-blue-800'],
  approved: ['Approved', 'bg-green-100 text-green-800'],
  rejected: ['Rejected', 'bg-red-100 text-red-700'],
};
const day = (iso: string) => iso.split('-').reverse().join('-');
const dates = (f: Form) => (f.from_date === f.to_date ? day(f.from_date) : `${day(f.from_date)} to ${day(f.to_date)}`);
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';
const card = 'rounded-xl border bg-white p-4 md:p-5 shadow-sm text-gray-900';

function Tiles({ s }: { s: Summary }) {
  const tiles: [string, number, string][] = [
    ['CL this month', s.clThisMonth, 'resets to 1 every month'],
    ['Overall CL balance', s.overallCl, 'unused CL of earlier months'],
    ['Loss of pay', s.lopYear, `${s.lopThisMonth} this month`],
    ['On duty', s.odYear, `${s.odThisMonth} this month`],
    ['1 hour permission', s.permissionThisMonth, 'left this month'],
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
      {tiles.map(([label, value, note]) => (
        <div key={label} className="rounded-xl border bg-white p-3 shadow-sm">
          <p className="text-xs font-semibold text-gray-600">{label}</p>
          <p className="text-2xl font-bold text-[#511414]">{value}</p>
          <p className="text-[11px] text-gray-500">{note}</p>
        </div>
      ))}
    </div>
  );
}

/** A staff member's own balances, for the dashboard. */
export function MyLeaveBalance({ to }: { to: string }) {
  const [data, setData] = useState<Mine | null>(null);
  useEffect(() => { api('/me').then(setData).catch(() => {}); }, []);
  if (!data) return null;
  return (
    <section className="my-6">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-serif text-lg font-bold text-gray-900">My leave</h3>
        <Link to={to} className="text-sm font-semibold text-[#511414] underline">Apply / download forms</Link>
      </div>
      <Tiles s={data.summary} />
    </section>
  );
}

/** Every staff member's CL, OD and LOP: Principal and Vice Principal (an HOD gets their department). */
export function StaffLeaveOverview() {
  const [rows, setRows] = useState<(Summary & { id: number; code: string; name: string; department: string })[] | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { api('/overview').then(setRows).catch((e) => setError(e.message)); }, []);
  if (error) return <p className="my-4 text-sm text-red-600">{error}</p>;
  if (!rows) return null;
  const sum = (key: keyof Summary) => rows.reduce((n, r) => n + r[key], 0);
  const shown = rows.filter((r) => `${r.name} ${r.code} ${r.department}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <section className={`${card} my-6`}>
      <h3 className="font-serif text-lg font-bold">Staff leave: CL, On-Duty and Loss of Pay</h3>
      <div className="my-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {([['CL taken this year', sum('clYear')], ['Overall CL balance', sum('overallCl')], ['On duty this year', sum('odYear')], ['Loss of pay this year', sum('lopYear')]] as const).map(([label, value]) => (
          <div key={label} className="rounded-lg bg-gray-50 p-3">
            <p className="text-xs font-semibold text-gray-600">{label}</p>
            <p className="text-2xl font-bold text-[#511414]">{value}</p>
          </div>
        ))}
      </div>
      <input className={input} placeholder="Search staff name, code or department" aria-label="Search staff" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="mt-3 max-h-96 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-gray-50 text-left">
            <tr>{['Staff', 'Department', 'CL this month', 'Overall CL', 'CL taken', 'On duty', 'LOP', 'Permission left'].map((h) => <th key={h} className="px-2 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {shown.map((r) => (
              <tr key={r.id}>
                <td className="px-2 py-1.5">{r.name}<span className="block text-[11px] text-gray-500">{r.code}</span></td>
                <td className="px-2 py-1.5">{r.department}</td>
                <td className="px-2 py-1.5 text-center">{r.clThisMonth}</td>
                <td className="px-2 py-1.5 text-center">{r.overallCl}</td>
                <td className="px-2 py-1.5 text-center">{r.clYear}</td>
                <td className="px-2 py-1.5 text-center">{r.odYear}</td>
                <td className="px-2 py-1.5 text-center">{r.lopYear}</td>
                <td className="px-2 py-1.5 text-center">{r.permissionThisMonth}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const blankRow = { date: '', period: '', className: '', subject: '', faculty: '' };

/** One of the three forms, with the person's earlier forms of that kind below it. */
export function StaffLeaveForm({ kind }: { kind: Kind }) {
  const [data, setData] = useState<Mine | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const empty = { from: '', to: '', purpose: '', place: '', address: '', leaveType: 'CL', slot: 'morning' };
  const [f, setF] = useState(empty);
  const [rows, setRows] = useState([{ ...blankRow }]);
  const load = useCallback(() => api('/me').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (!data) return <p className="p-4 text-sm text-gray-600" role="status">{error || 'Loading...'}</p>;

  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/forms', 'POST', { kind, ...f, to: f.to || f.from, alternates: rows });
      setF(empty);
      setRows([{ ...blankRow }]);
      await load();
      window.alert('Form submitted. You can download it below.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const remove = (id: number) => window.confirm('Delete this form?') && api(`/forms/${id}`, 'DELETE').then(load).catch(problem);
  const field = (label: string, node: ReactNode, wide = false) => (
    <label className={`block ${wide ? 'md:col-span-2' : ''}`}><span className="mb-1 block text-xs font-semibold text-gray-600">{label}</span>{node}</label>
  );
  const auto = (value: string) => <input className={`${input} bg-gray-100`} value={value || '-'} readOnly />;
  const mine = data.forms.filter((x) => x.kind === kind);

  return (
    <div className="space-y-5">
      <Tiles s={data.summary} />
      <form onSubmit={submit} className={card}>
        <h2 className="font-serif text-xl font-bold">{kind === 'cl' ? 'Staff Leave Form' : kind === 'od' ? 'Staff On-Duty Form' : 'Staff Permission Form'}</h2>
        <p className="mt-1 text-sm text-gray-500">
          {kind === 'cl' && 'You get one casual leave each month. Any further casual leave day in the same month is loss of pay.'}
          {kind === 'od' && 'For official work outside the college.'}
          {kind === 'permission' && 'One hour permission, once a month: morning 9.30 AM to 10.30 AM, or evening 3.30 PM to 4.45 PM.'}
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {field('Faculty code', auto(data.me.code))}
          {field('Faculty name', auto(data.me.name))}
          {field('Department', auto(data.me.department))}
          {field('Designation', auto(data.me.designation))}
          {field('Date of application', auto(day(data.today)))}
          {kind === 'cl' && field('Type of leave', (
            <select className={input} value={f.leaveType} onChange={set('leaveType')}>
              <option value="CL">Casual Leave (CL)</option>
              <option value="ML">Medical Leave (ML)</option>
              <option value="Special">Special Leave / Vacation Leave</option>
            </select>
          ))}
          {kind === 'permission' ? (
            <>
              {field('Permission date', <input type="date" required className={input} value={f.from} onChange={set('from')} />)}
              {field('Time', (
                <select className={input} value={f.slot} onChange={set('slot')}>
                  <option value="morning">Morning, 9.30 AM to 10.30 AM</option>
                  <option value="evening">Evening, 3.30 PM to 4.45 PM</option>
                </select>
              ))}
            </>
          ) : (
            <>
              {field('From date', <input type="date" required className={input} value={f.from} onChange={set('from')} />)}
              {field('To date (leave empty for one day)', <input type="date" min={f.from} className={input} value={f.to} onChange={set('to')} />)}
            </>
          )}
          {kind === 'od' && field('Place', <input required className={input} value={f.place} onChange={set('place')} />, true)}
          {field(kind === 'cl' ? 'Reason for leave' : 'Purpose', <textarea required rows={2} className={input} value={f.purpose} onChange={set('purpose')} />, true)}
          {kind === 'cl' && field('Address with phone no. while on leave', <textarea rows={2} className={input} placeholder={data.me.phone || ''} value={f.address} onChange={set('address')} />, true)}
        </div>
        <h3 className="mb-2 mt-5 text-sm font-bold">{kind === 'permission' ? 'Class alteration details' : 'Alternate arrangement for classes'} <span className="font-normal text-gray-500">(leave empty if you have no class)</span></h3>
        <div className="space-y-2">
          {rows.map((row, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {(kind === 'permission'
                ? [['className', 'Class'], ['period', 'Period'], ['subject', 'Subject'], ['faculty', 'Altered staff name']]
                : [['date', 'Date'], ['period', 'Period'], ['className', 'Class'], ['faculty', 'Alternate faculty name']]
              ).map(([key, label]) => (
                <input key={key} type={key === 'date' ? 'date' : 'text'} className={input} placeholder={label} aria-label={label}
                  value={(row as any)[key]} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, [key]: e.target.value } : r)))} />
              ))}
            </div>
          ))}
          {rows.length < 7 && (
            <button type="button" onClick={() => setRows([...rows, { ...blankRow }])} className="inline-flex items-center gap-1 text-sm font-semibold text-[#511414]"><Plus className="h-4 w-4" /> Add another class</button>
          )}
        </div>
        {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
        <button type="submit" disabled={busy} className="mt-4 rounded-lg bg-[#511414] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">Submit form</button>
      </form>

      <section className={card}>
        <h3 className="font-serif text-lg font-bold">My {NAMES[kind]} forms</h3>
        {!mine.length && <p className="mt-2 text-sm text-gray-500">No forms yet.</p>}
        <ul className="divide-y">
          {mine.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{dates(x)}</p>
                <p className="truncate text-xs text-gray-500">{x.details.purpose}{x.remarks ? ` · ${x.remarks}` : ''}</p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[x.status]?.[1]}`}>{STATUS[x.status]?.[0]}</span>
              <button type="button" onClick={() => downloadStaffForm(x.id).catch(problem)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold"><Download className="h-4 w-4" /> Download</button>
              {x.status !== 'approved' && <button type="button" aria-label="Delete form" onClick={() => remove(x.id)} className="p-1.5 text-red-500"><Trash2 className="h-4 w-4" /></button>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Forms waiting for the signed-in HOD, Principal or Vice Principal. */
export function StaffLeaveApprovals() {
  const [rows, setRows] = useState<Form[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('/approvals').then(setRows).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const decide = (row: Form, approve: boolean) => {
    const remarks = approve ? '' : window.prompt('Why are you rejecting this form?');
    if (remarks === null) return;
    if (approve && !window.confirm(`Approve the ${NAMES[row.kind]} form of ${row.name}?`)) return;
    api(`/forms/${row.id}/decision`, 'PUT', { approve, remarks }).then(load).catch(problem);
  };
  return (
    <section className={card}>
      <h2 className="font-serif text-xl font-bold">Leave form approvals</h2>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {rows && !rows.length && <p className="mt-2 text-sm text-gray-500">No forms are waiting for you.</p>}
      <ul className="divide-y">
        {rows?.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{row.name} <span className="font-normal text-gray-500">· {row.department} · {NAMES[row.kind]}</span></p>
              <p className="text-xs text-gray-600">{dates(row)} · {row.details.purpose}</p>
            </div>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[row.status]?.[1]}`}>{STATUS[row.status]?.[0]}</span>
            <button type="button" onClick={() => downloadStaffForm(row.id).catch(problem)} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold"><Download className="h-4 w-4" /> View form</button>
            <button type="button" onClick={() => decide(row, true)} className="inline-flex items-center gap-1.5 rounded-lg bg-green-700 px-3 py-1.5 text-xs font-semibold text-white"><Check className="h-4 w-4" /> Approve</button>
            <button type="button" onClick={() => decide(row, false)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-600"><X className="h-4 w-4" /> Reject</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
