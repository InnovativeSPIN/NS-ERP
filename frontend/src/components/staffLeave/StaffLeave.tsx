// Leave Management: the three staff forms, the approvals list and the leave balances.
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Download, Printer, Trash2, Check, X, Plus } from 'lucide-react';
import { downloadStaffForm } from '@/utils/staffLeaveFormPdf';

type Kind = 'cl' | 'od' | 'permission';
type Summary = { clThisMonth: number; overallCl: number; lopThisMonth: number; lopYear: number; clYear: number; odThisMonth: number; odYear: number; permissionThisMonth: number };
type Hour = { id: number; date: string; periodLabel: string; className: string; subject: string; substitute: string; substituteId: number; status: 'pending' | 'accepted' | 'rejected' };
type Form = { id: number; kind: Kind; from_date: string; to_date: string; status: string; remarks: string | null; details: any; hours: Hour[]; name?: string; department?: string };
type Period = { key: string; date: string; periodLabel: string; start: string; end: string; className: string; subject: string };
type Staff = { id: number; name: string; busy: string[] };
type Work = { name: string; description: string; facultyId: string };
type Mine = { me: { code: string; name: string; designation: string; department: string; phone: string }; today: string; summary: Summary; forms: Form[]; byPrincipal?: boolean };

const api = async (path: string, method = 'GET', body?: unknown) => {
  const res = await fetch(`/api/v1/staff-leave${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || 'Something went wrong. Try again.');
  return json.data;
};
const problem = (e: unknown) => window.alert(e instanceof Error ? e.message : 'Something went wrong. Try again.');

const NAMES: Record<Kind, string> = { cl: 'Casual Leave', od: 'On-Duty', permission: 'One Hour Permission' };
const STATUS: Record<string, [string, string]> = {
  substitutes: ['Waiting for substitute staff', 'bg-gray-100 text-gray-700'],
  pending: ['Waiting for HOD', 'bg-amber-100 text-amber-800'],
  hod_approved: ['Waiting for Vice Principal', 'bg-blue-100 text-blue-800'],
  vp_approved: ['Waiting for Principal', 'bg-indigo-100 text-indigo-800'],
  approved: ['Approved', 'bg-green-100 text-green-800'],
  rejected: ['Rejected', 'bg-red-100 text-red-700'],
};
const day = (iso: string) => iso.split('-').reverse().join('-');
const dates = (f: Form) => (f.from_date === f.to_date ? day(f.from_date) : `${day(f.from_date)} to ${day(f.to_date)}`);
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

// A dropdown styled like the rest of the page (the browser's own list cannot be styled). Radix has no '' item.
const NONE = 'none';
function Pick({ value, onChange, options, placeholder, label, className = '' }: {
  value: string; onChange: (value: string) => void; options: (string | boolean | undefined)[][]; placeholder?: string; label?: string; className?: string;
}) {
  const hasBlank = options.some(([v]) => v === '');
  return (
    <Select value={value || (hasBlank ? NONE : '')} onValueChange={(v) => onChange(v === NONE ? '' : v)}>
      <SelectTrigger aria-label={label} className={`${input} h-auto ${className}`}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent className="max-h-64 border-gray-200 bg-white text-gray-900">
        {options.map(([v, text, off]) => <SelectItem key={String(v)} value={String(v) || NONE} disabled={!!off}>{text}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
const card = 'rounded-xl border bg-white p-4 md:p-5 shadow-sm text-gray-900';

function Tiles({ s }: { s: Summary }) {
  const tiles: [string, number, string][] = [
    ['CL this month', s.clThisMonth, `1 a month, 12 a year · ${s.clYear} used`],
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

/** One of the three forms. The classes falling in the chosen time are listed, and each needs a colleague before it can be sent. */
export function StaffLeaveForm({ kind }: { kind: Kind }) {
  const [data, setData] = useState<Mine | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const empty = { from: '', to: '', purpose: '', place: '', address: '', leaveType: 'CL', half: '', slot: 'morning' };
  const [f, setF] = useState(empty);
  const [hours, setHours] = useState<{ periods: Period[]; staff: Staff[] } | null>(null);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [works, setWorks] = useState<Work[]>([]);
  const load = useCallback(() => api('/me').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const to = kind === 'permission' ? f.from : f.to || f.from;
  const half = kind === 'cl' && to === f.from ? f.half : '';
  useEffect(() => {
    setHours(null);
    setChosen({});
    if (!f.from || to < f.from) return;
    let current = true;
    api(`/periods?${new URLSearchParams({ kind, from: f.from, to, half, slot: f.slot })}`)
      .then((d) => { if (current) { setHours(d); setError(''); } })
      .catch((e) => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [kind, f.from, to, half, f.slot]);

  if (!data) return <p className="p-4 text-sm text-gray-600" role="status">{error || 'Loading...'}</p>;

  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const allGiven = !!hours && hours.periods.every((p) => chosen[p.key]) && works.every((w) => w.name.trim() && w.facultyId);
  const setWork = (i: number, change: Partial<Work>) => setWorks(works.map((w, n) => (n === i ? { ...w, ...change } : w)));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/forms', 'POST', { kind, ...f, to, half, substitutes: chosen, departmentWork: works });
      const asked = hours?.periods.length;
      setF(empty);
      setWorks([]);
      await load();
      window.alert(data.byPrincipal
        ? (asked ? 'Sent to the staff you chose. You can print the form now.' : 'Form saved. You can print it now.')
        : asked ? 'Sent to the staff you chose. The form goes for approval once all of them accept.' : 'Form submitted for approval.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const field = (label: string, node: ReactNode, wide = false) => (
    <label className={`block ${wide ? 'md:col-span-2' : ''}`}><span className="mb-1 block text-xs font-semibold text-gray-600">{label}</span>{node}</label>
  );
  const auto = (value: string) => <input className={`${input} bg-gray-100`} value={value || '-'} readOnly />;
  const when = half ? `on the ${half} of that day` : kind === 'permission' ? 'in that hour' : 'on the dates you chose';

  return (
    <div className="space-y-5">
      <Tiles s={data.summary} />
      <form onSubmit={submit} className={card}>
        <h2 className="font-serif text-xl font-bold">{kind === 'cl' ? 'Staff Leave Form' : kind === 'od' ? 'Staff On-Duty Form' : 'Staff Permission Form'}</h2>
        <p className="mt-1 text-sm text-gray-500">
          {kind === 'cl' && 'You get one casual leave each month (12 a year). A half day uses 0.5. Anything beyond the month\'s one is loss of pay.'}
          {kind === 'od' && 'For official work outside the college.'}
          {kind === 'permission' && 'One hour permission, once a month: morning 9.30 AM to 10.30 AM, or evening 3.45 PM to 4.45 PM.'}
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {field('Faculty code', auto(data.me.code))}
          {field('Faculty name', auto(data.me.name))}
          {field('Department', auto(data.me.department))}
          {field('Designation', auto(data.me.designation))}
          {field('Date of application', auto(day(data.today)))}
          {kind === 'cl' && field('Type of leave', (
            <Pick value={f.leaveType} onChange={(leaveType) => setF({ ...f, leaveType })} options={[['CL', 'Casual Leave (CL)'], ['ML', 'Medical Leave (ML)'], ['Special', 'Special Leave / Vacation Leave'], ['LOP', 'Loss Of Pay (LOP)']]} />
          ))}
          {kind === 'permission' ? (
            <>
              {field('Permission date', <input type="date" required className={input} value={f.from} onChange={set('from')} />)}
              {field('Time', (
                <Pick value={f.slot} onChange={(slot) => setF({ ...f, slot })} options={[['morning', 'Morning, 9.30 AM to 10.30 AM'], ['evening', 'Evening, 3.45 PM to 4.45 PM']]} />
              ))}
            </>
          ) : (
            <>
              {field('From date', <input type="date" required className={input} value={f.from} onChange={set('from')} />)}
              {field('To date (leave empty for one day)', <input type="date" min={f.from} className={input} value={f.to} onChange={set('to')} />)}
              {kind === 'cl' && to === f.from && field('Full day or half day', (
                <Pick value={f.half} onChange={(half) => setF({ ...f, half })} options={[['', 'Full day'], ['morning', 'Half day, morning (before lunch)'], ['afternoon', 'Half day, evening (after lunch)']]} />
              ))}
            </>
          )}
          {kind === 'od' && field('Place', <input required className={input} value={f.place} onChange={set('place')} />, true)}
          {field(kind === 'cl' ? 'Reason for leave' : 'Purpose', <textarea required rows={2} className={input} value={f.purpose} onChange={set('purpose')} />, true)}
          {kind === 'cl' && field('Address with phone no. while on leave', <textarea rows={2} className={input} placeholder={data.me.phone || ''} value={f.address} onChange={set('address')} />, true)}
        </div>

        <h3 className="mb-2 mt-5 text-sm font-bold">Your classes and who takes them</h3>
        {!f.from && <p className="text-sm text-gray-500">Choose the date to see your class hours.</p>}
        {hours && !hours.periods.length && <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-600">You have no class hours {when}. You can submit the form.</p>}
        <ul className="divide-y">
          {hours?.periods.map((p) => (
            <li key={p.key} className="grid gap-2 py-2 md:grid-cols-2 md:items-center">
              <p className="text-sm"><span className="font-semibold">{day(p.date)} · Period {p.periodLabel}</span> <span className="text-gray-500">({p.start} to {p.end})</span><span className="block text-xs text-gray-600">{p.className} · {p.subject}</span></p>
              <Pick label={`Staff to take period ${p.periodLabel} on ${day(p.date)}`} placeholder="Choose a staff member of your department" value={chosen[p.key] || ''} onChange={(id) => setChosen({ ...chosen, [p.key]: id })}
                options={hours.staff.map((s) => [String(s.id), `${s.name}${s.busy.includes(p.key) ? ' (not free)' : ''}`, s.busy.includes(p.key)])} />
            </li>
          ))}
        </ul>

        <h3 className="mb-1 mt-5 text-sm font-bold">Department work alteration (optional)</h3>
        {!hours && <p className="text-sm text-gray-500">Choose the date to add work.</p>}
        {works.map((w, i) => (
          <div key={i} className="mb-3 grid gap-3 rounded-lg border p-3 md:grid-cols-2">
            {field('Work name', <input className={input} maxLength={200} required value={w.name} onChange={(e) => setWork(i, { name: e.target.value })} />)}
            {field('Allocated staff', (
              <Pick label={`Staff for work ${i + 1}`} placeholder="Choose a staff member of your department" value={w.facultyId} onChange={(facultyId) => setWork(i, { facultyId })}
                options={(hours?.staff || []).map((s) => [String(s.id), s.name])} />
            ))}
            {field('Work description', <textarea rows={2} maxLength={1000} className={input} value={w.description} onChange={(e) => setWork(i, { description: e.target.value })} />, true)}
            <button type="button" onClick={() => setWorks(works.filter((_, n) => n !== i))} className={`${no} w-fit`}><Trash2 className="h-4 w-4" /> Remove</button>
          </div>
        ))}
        {hours && <div><button type="button" onClick={() => setWorks([...works, { name: '', description: '', facultyId: '' }])} className={small}><Plus className="h-4 w-4" /> Add work</button></div>}
        {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
        <button type="submit" disabled={busy || !allGiven} className="mt-4 rounded-lg bg-[#511414] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">Submit form</button>
      </form>
    </div>
  );
}

const Badge = ({ status }: { status: string }) => <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[status]?.[1]}`}>{STATUS[status]?.[0]}</span>;
const small = 'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold';
const yes = 'inline-flex items-center gap-1.5 rounded-lg bg-green-700 px-3 py-1.5 text-xs font-semibold text-white';
const no = 'inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-600';
const HOUR_WORD = { pending: 'not answered yet', accepted: 'accepted', rejected: 'did not accept' };

/** A colleague did not accept: pick someone else for that hour. */
function Reassign({ form, hour, done }: { form: Form; hour: Hour; done: () => void }) {
  const [staff, setStaff] = useState<Staff[]>([]);
  useEffect(() => {
    // the form's own colleague list: anyone who has since become busy is refused on save
    api(`/periods?${new URLSearchParams({ kind: form.kind, from: hour.date, to: hour.date })}`).then((d) => setStaff(d.staff)).catch(problem);
  }, [form.kind, hour.date]);
  return (
    <Pick label="Give this class to someone else" placeholder="Give it to someone else" className="mt-1 max-w-xs" value="" onChange={(id) => api(`/hours/${hour.id}`, 'PUT', { facultyId: Number(id) }).then(done).catch(problem)}
      options={staff.filter((s) => s.id !== hour.substituteId).map((s) => [String(s.id), s.name])} />
  );
}

function FormRow({ x, reload, others, canPrint, children }: { x: Form; reload: () => void; others?: boolean; canPrint?: boolean; children?: ReactNode }) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{others ? `${x.name} · ${x.department} · ` : ''}{NAMES[x.kind]} · {dates(x)}{x.details.half ? ` (half day, ${x.details.half})` : ''}</p>
          <p className="text-xs text-gray-500">{x.details.purpose}{x.remarks ? ` · ${x.remarks}` : ''}</p>
        </div>
        <Badge status={x.status} />
        <button type="button" onClick={() => downloadStaffForm(x.id).catch(problem)} className={small}><Download className="h-4 w-4" /> Download</button>
        {(x.status === 'approved' || canPrint) && <button type="button" onClick={() => downloadStaffForm(x.id, true).catch(problem)} className={small}><Printer className="h-4 w-4" /> Print</button>}
        {children}
      </div>
      {!!x.details.departmentWork?.length && (
        <ul className="mt-2 space-y-1 border-l-2 pl-3">
          {x.details.departmentWork.map((w: { name: string; description: string; faculty: string }, i: number) => (
            <li key={i} className="text-xs text-gray-600">Department work: <span className="font-semibold">{w.name}</span>{w.description ? `, ${w.description}` : ''} → <span className="font-semibold">{w.faculty}</span></li>
          ))}
        </ul>
      )}
      {!!x.hours?.length && (
        <ul className="mt-2 space-y-1 border-l-2 pl-3">
          {x.hours.map((h) => (
            <li key={h.id} className="text-xs text-gray-600">
              {day(h.date)}, period {h.periodLabel}, {h.className}, {h.subject}: <span className="font-semibold">{h.substitute}</span>
              <span className={h.status === 'rejected' ? 'text-red-600' : h.status === 'accepted' ? 'text-green-700' : ''}> ({HOUR_WORD[h.status]})</span>
              {!others && h.status === 'rejected' && x.status !== 'rejected' && <Reassign form={x} hour={h} done={reload} />}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

type StudentRow = { id: number; startDate: string; endDate: string; reason: string; student?: { firstName: string; lastName: string; rollNumber?: string } };

/** Student leaves waiting for this login: as the student's mentor, or as HOD. */
function StudentLeaves({ stage }: { stage: 'mentor' | 'dept-admin' }) {
  const [rows, setRows] = useState<StudentRow[]>([]);
  const call = async (path: string, method = 'GET', body?: unknown) => {
    const res = await fetch(`/api/v1/student-leaves/approvals${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || json.message || 'Something went wrong. Try again.');
    return json.data;
  };
  const load = useCallback(() => call(`/pending/${stage}`).then(setRows).catch(problem), [stage]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const decide = (row: StudentRow, action: 'approved' | 'rejected') => {
    const remarks = action === 'approved' ? '' : window.prompt('Why are you rejecting this leave?');
    if (remarks === null) return;
    call(`/${row.id}/${stage}/${action}`, 'PATCH', { remarks }).then(load).catch(problem);
  };
  if (!rows.length) return null;
  return (
    <section className={card}>
      <h3 className="font-serif text-lg font-bold">{stage === 'mentor' ? 'My mentees\' leave requests' : 'Student leave requests'}</h3>
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{r.student?.firstName} {r.student?.lastName} <span className="font-normal text-gray-500">{r.student?.rollNumber}</span></p>
              <p className="text-xs text-gray-600">{day(r.startDate)}{r.endDate !== r.startDate ? ` to ${day(r.endDate)}` : ''} · {r.reason}</p>
            </div>
            <button type="button" onClick={() => decide(r, 'approved')} className={yes}><Check className="h-4 w-4" /> Approve</button>
            <button type="button" onClick={() => decide(r, 'rejected')} className={no}><X className="h-4 w-4" /> Reject</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type GivenWork = { key: string; kind: Kind; name: string; from: string; to: string; work: string; description: string };
type Queue = { works?: GivenWork[]; waiting: Form[]; approved: Form[]; classes: { id: number; date: string; periodLabel: string; className: string; subject: string; name: string; kind: Kind }[] };

/** Leave Application: my requests, my approvals, what waits for me, and what I have approved. */
export function LeaveApplication({ role }: { role: 'faculty' | 'hod' | 'office' }) {
  const staff = role !== 'office';
  const [tab, setTab] = useState(staff ? 'requests' : 'approvals');
  const [mine, setMine] = useState<Mine | null>(null);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    if (staff) api('/me').then(setMine).catch((e) => setError(e.message));
    api('/approvals').then(setQueue).catch((e) => setError(e.message));
  }, [staff]);
  useEffect(() => { load(); }, [load]);

  const answer = (id: number, action: 'accept' | 'reject') => fetch(`/api/v1/hour-alterations/${id}/substitute-response`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
  }).then(async (res) => { if (!res.ok) window.alert((await res.json().catch(() => ({}))).error || 'Something went wrong. Try again.'); load(); }).catch(problem);
  const decide = (row: Form, approve: boolean) => {
    const remarks = approve ? '' : window.prompt('Why are you rejecting this form?');
    if (remarks === null) return;
    if (approve && !window.confirm(`Approve the ${NAMES[row.kind]} form of ${row.name}?`)) return;
    api(`/forms/${row.id}/decision`, 'PUT', { approve, remarks }).then(load).catch(problem);
  };
  const remove = (id: number) => window.confirm('Delete this request?') && api(`/forms/${id}`, 'DELETE').then(load).catch(problem);
  const list = (rows: Form[] | undefined, none: string, others: boolean, actions?: (x: Form) => ReactNode) => (
    <section className={card}>
      {rows && !rows.length && <p className="text-sm text-gray-500">{none}</p>}
      <ul className="divide-y">{rows?.map((x) => <FormRow key={x.id} x={x} others={others} canPrint={!others && mine?.byPrincipal} reload={load}>{actions?.(x)}</FormRow>)}</ul>
    </section>
  );
  const tabs = [
    ...(staff ? [['requests', 'My Requests', 0], ['mine', 'My Approvals', 0]] : []),
    ['approvals', 'Approvals', (queue?.waiting.length || 0) + (queue?.classes.length || 0)],
    ['approved', 'Approved', 0],
  ] as [string, string, number][];

  return (
    <div className="space-y-5">
      <h1 className="font-serif text-2xl font-bold text-gray-900">Leave Application</h1>
      {mine && <Tiles s={mine.summary} />}
      <div role="tablist" className="grid grid-cols-2 gap-2 rounded-xl bg-gray-100 p-1.5 sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none">
        {tabs.map(([key, label, count]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-2 text-sm font-semibold ${tab === key ? 'bg-white text-[#511414] shadow-sm' : 'text-gray-600'}`}>
            {label}{count > 0 && <span className="ml-1.5 rounded-full bg-[#511414] px-1.5 text-xs text-white">{count}</span>}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}

      {tab === 'requests' && list(mine?.forms, 'You have not applied for anything yet.', false, (x) => x.status !== 'approved' && (
        <button type="button" aria-label="Delete request" onClick={() => remove(x.id)} className="p-1.5 text-red-500"><Trash2 className="h-4 w-4" /></button>
      ))}
      {tab === 'mine' && list(mine?.forms.filter((x) => x.status === 'approved'), 'No approved leave or permission yet.', false)}
      {tab === 'approvals' && (
        <div className="space-y-5">
          {!!queue?.classes.length && (
            <section className={card}>
              <h3 className="font-serif text-lg font-bold">Classes colleagues asked you to take</h3>
              <ul className="divide-y">
                {queue.classes.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{c.name} <span className="font-normal text-gray-500">· {NAMES[c.kind]}</span></p>
                      <p className="text-xs text-gray-600">{day(c.date)}, period {c.periodLabel}, {c.className}, {c.subject}</p>
                    </div>
                    <button type="button" onClick={() => answer(c.id, 'accept')} className={yes}><Check className="h-4 w-4" /> Accept</button>
                    <button type="button" onClick={() => answer(c.id, 'reject')} className={no}><X className="h-4 w-4" /> Cannot take it</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!!queue?.works?.length && (
            <section className={card}>
              <h3 className="font-serif text-lg font-bold">Department work given to you</h3>
              <ul className="divide-y">
                {queue.works.map((w) => (
                  <li key={w.key} className="py-3">
                    <p className="text-sm font-semibold">{w.work} <span className="font-normal text-gray-500">· from {w.name} · {NAMES[w.kind]}</span></p>
                    <p className="text-xs text-gray-600">{day(w.from)}{w.to !== w.from ? ` to ${day(w.to)}` : ''}{w.description ? ` · ${w.description}` : ''}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {list(queue?.waiting, 'No leave forms are waiting for you.', true, (x) => (
            <>
              <button type="button" onClick={() => decide(x, true)} className={yes}><Check className="h-4 w-4" /> Approve</button>
              <button type="button" onClick={() => decide(x, false)} className={no}><X className="h-4 w-4" /> Reject</button>
            </>
          ))}
          {staff && <StudentLeaves stage="mentor" />}
          {role === 'hod' && <StudentLeaves stage="dept-admin" />}
        </div>
      )}
      {tab === 'approved' && list(queue?.approved, 'No approved requests from others yet.', true)}
    </div>
  );
}
