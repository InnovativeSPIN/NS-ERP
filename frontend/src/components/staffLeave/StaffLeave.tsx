// Leave Management: the three staff forms, the approvals list and the leave balances.
import { useAuth } from '@/contexts/AuthContext';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download, Printer, Trash2, Check, X, Plus, CalendarDays, Paperclip } from 'lucide-react';
import { FileField } from '@/components/common/FileField';
import { uploadRequest } from '@/utils/uploadRequest';
import { getStudentDocumentUrl } from '@/utils/imageUrl';
import { downloadStudentLeave } from '@/utils/studentLeavePdf';
import { downloadStaffForm } from '@/utils/staffLeaveFormPdf';
import { ask, askText } from '@/utils/dialog';

type Kind = 'cl' | 'od' | 'permission';
type Summary = { clThisMonth: number; overallCl: number; lopThisMonth: number; lopYear: number; clYear: number; odThisMonth: number; odYear: number; permissionThisMonth: number; month?: string; next?: Summary };
type Hour = { id: number; periodSlotId: number; masterId: number; date: string; periodLabel: string; className: string; subject: string; substitute: string; substituteId: number; classId: number; status: 'pending' | 'accepted' | 'rejected' };
type Split = { cl: { days: number; dates: string[] }; lop: { days: number; dates: string[] } };
type Form = {
  /** pending with the FCSE head (IT and AI&DS) */
  atFcse?: boolean; split?: Split; id: number; kind: Kind; from_date: string; to_date: string; status: string; remarks: string | null; details: any; hours: Hour[]; hasProof?: boolean; name?: string; department?: string };
type Period = { key: string; classId: number; date: string; periodLabel: string; start: string; end: string; className: string; subject: string };
type Staff = { id: number; name: string; busy: string[]; own: boolean; classes: number[] };
// a colleague of one's own department, or one who teaches that class
const canCover = (s: Staff, classId: number) => s.own || s.classes.includes(classId);
type Work = { name: string; description: string; facultyId: string };
type Older = { id: number; leaveType: string; status: string; reason: string | null; from: string; to: string };
type Mine = { clUsed?: string | null; older?: Older[]; me: { code: string; name: string; designation: string; department: string; phone: string }; today: string; summary: Summary; forms: Form[]; byPrincipal?: boolean };

const api = async (path: string, method = 'GET', body?: unknown) => {
  const res = await fetch(`/api/v1/staff-leave${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || 'Something went wrong. Try again.');
  return json.data;
};
const problem = (e: unknown) => window.alert(e instanceof Error ? e.message : 'Something went wrong. Try again.');

export async function downloadProof(id: number) {
  const { name, mime, data } = await api(`/forms/${id}/proof`);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: mime }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** The picked file as a data URL, with its name. */
const readFile = (file: File) => new Promise<{ name: string; data: string }>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve({ name: file.name, data: String(reader.result) });
  reader.onerror = () => reject(new Error('The file could not be read'));
  reader.readAsDataURL(file);
});

const NAMES: Record<Kind, string> = { cl: 'Casual Leave', od: 'On-Duty', permission: 'One Hour Permission' };
const STATUS: Record<string, [string, string]> = {
  substitutes: ['Waiting for substitute staff', 'bg-gray-100 text-gray-700'],
  pending: ['Waiting for HOD', 'bg-amber-100 text-amber-800'],
  hod_approved: ['Waiting for Vice Principal', 'bg-blue-100 text-blue-800'],
  vp_approved: ['Waiting for Principal', 'bg-indigo-100 text-indigo-800'],
  approved: ['Approved', 'bg-green-100 text-green-800'],
  rejected: ['Rejected', 'bg-red-100 text-red-700'],
  cancelled: ['Cancelled', 'bg-gray-200 text-gray-700'],
  cancel_requested: ['Cancellation waiting for Super Admin', 'bg-orange-100 text-orange-800'],
  reversed: ['Reversed', 'bg-purple-100 text-purple-800'],
};
const DEAD = ['rejected', 'cancelled', 'reversed'];
const IN_FORCE = ['approved', 'cancel_requested'];
const day = (iso: string) => iso.split('-').reverse().join('-');
const splitText = ({ cl, lop }: Split) => [[cl, 'Casual Leave'] as const, [lop, 'Loss of Pay'] as const]
  .filter(([p]) => p.days).map(([p, name]) => `${name}: ${p.days} day${p.days > 1 ? 's' : ''} (${p.dates.map(day).join(', ')})`).join(' · ');
const dates = (f: Form) => (f.from_date === f.to_date ? day(f.from_date) : `${day(f.from_date)} to ${day(f.to_date)}`);
const addDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
/** The first day that can still be given back: not before today, and not the first day of the leave. */
const returnFrom = (x: Form, today: string) => (addDay(x.from_date) > today ? addDay(x.from_date) : today);
const canReturn = (x: Form, today: string) => x.status === 'approved' && x.kind !== 'permission' && !x.details.olderLeaveId
  && x.details.earlyReturn?.status !== 'requested' && returnFrom(x, today) <= x.to_date;
const RETURN_WORD: Record<string, string> = { requested: 'waiting for approval', approved: 'cancelled', refused: 'refused' };
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

// A dropdown styled like the rest of the page (the browser's own list cannot be styled). Radix has no '' item.
const NONE = 'none';
export function Pick({ value, onChange, options, placeholder, label, className = '' }: {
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

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A date box with the site's own calendar (the browser's cannot be styled). Holds 'YYYY-MM-DD'. */
function DateField({ value, onChange, min, label }: { value: string; onChange: (value: string) => void; min?: string; label: string }) {
  const [open, setOpen] = useState(false);
  const picked = value ? new Date(`${value}T00:00`) : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} className={`${input} flex items-center justify-between text-left`}>
          <span className={value ? '' : 'text-gray-400'}>{value ? day(value) : 'Choose a date'}</span><CalendarDays className="h-4 w-4 text-gray-500" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto border-gray-200 bg-white p-0 text-gray-900">
        <Calendar mode="single" selected={picked} defaultMonth={picked || (min ? new Date(`${min}T00:00`) : undefined)}
          disabled={min ? { before: new Date(`${min}T00:00`) } : undefined}
          onSelect={(d) => { onChange(d ? isoOf(d) : ''); setOpen(false); }}
          classNames={{ day_selected: 'bg-[#511414] text-white hover:bg-[#511414] hover:text-white focus:bg-[#511414] focus:text-white', day_today: 'bg-amber-100' }} />
      </PopoverContent>
    </Popover>
  );
}

function Tiles({ s }: { s: Summary }) {
  // leave is mostly asked for ahead, so the coming month is shown too
  const n = s.next;
  const month = n ? new Date(`${n.month}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short' }) : '';
  const tiles: [string, number, string][] = [
    ['Available CL', s.clThisMonth, n ? `this month · ${month}: ${n.clThisMonth}` : 'this month, 1 a month'],
    ['Overall CL available', s.overallCl, `of 12 this year · ${s.clYear} taken`],
    ['Loss of pay taken', s.lopYear, n ? `${s.lopThisMonth} this month · ${month}: ${n.lopThisMonth}` : `${s.lopThisMonth} this month`],
    ['On duty taken', s.odYear, n ? `${s.odThisMonth} this month · ${month}: ${n.odThisMonth}` : `${s.odThisMonth} this month`],
    ['Available permission', s.permissionThisMonth, '1 hour, this month only'],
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
  const sum = (key: Exclude<keyof Summary, 'month' | 'next'>) => rows.reduce((n, r) => n + r[key], 0);
  const shown = rows.filter((r) => `${r.name} ${r.code} ${r.department}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <section className={`${card} my-6`}>
      <h3 className="font-serif text-lg font-bold">Staff leave: CL, On-Duty and Loss of Pay</h3>
      <div className="my-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {([['CL taken this year', sum('clYear')], ['Overall CL available', sum('overallCl')], ['On duty taken', sum('odYear')], ['Loss of pay taken', sum('lopYear')]] as const).map(([label, value]) => (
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
            <tr>{['Staff', 'Department', 'Available CL', 'Overall CL', 'CL taken', 'OD taken', 'LOP taken', 'Permission'].map((h) => <th key={h} className="px-2 py-2 font-semibold">{h}</th>)}</tr>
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
  const [hours, setHours] = useState<{ periods: Period[]; staff: Staff[]; clUsed?: string | null; split?: Split | null; slotsPassed?: string[] } | null>(null);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [works, setWorks] = useState<Work[]>([]);
  const [proof, setProof] = useState<File | null>(null);
  const [sent, setSent] = useState<number | null>(null);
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

  // a permission time that is over today cannot be chosen
  const passed = hours?.slotsPassed || [];
  useEffect(() => { if (passed.includes(f.slot)) { const open = ['morning', 'evening'].find((s) => !passed.includes(s)); if (open) setF((v) => ({ ...v, slot: open })); } }, [passed.join(), f.slot]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <p className="p-4 text-sm text-gray-600" role="status">{error || 'Loading...'}</p>;

  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });
  const allGiven = !!hours && hours.periods.every((p) => chosen[p.key]) && works.every((w) => w.name.trim() && w.facultyId);
  const setWork = (i: number, change: Partial<Work>) => setWorks(works.map((w, n) => (n === i ? { ...w, ...change } : w)));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.from) { setError('Choose the date.'); return; }
    if (proof && proof.size > 5 * 1024 * 1024) { setError('The proof file must be 5 MB or less.'); return; }
    setBusy(true);
    setError('');
    try {
      if (proof) setSent(0);
      await uploadRequest('/api/v1/staff-leave/forms', { kind, ...f, to, half, substitutes: chosen, departmentWork: works, proof: proof ? await readFile(proof) : undefined }, (n) => proof && setSent(n));
      setProof(null);
      (e.target as HTMLFormElement).reset();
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
      setSent(null);
    }
  };
  const field = (label: string, node: ReactNode, wide = false) => (
    <label className={`block ${wide ? 'md:col-span-2' : ''}`}><span className="mb-1 block text-xs font-semibold text-gray-600">{label}</span>{node}</label>
  );
  const auto = (value: string) => <input className={`${input} bg-gray-100`} value={value || '-'} readOnly />;
  // the chosen date's month decides; before a date is chosen, this month
  const clTaken = kind === 'cl' ? (f.from ? hours?.clUsed : data.clUsed) : null;
  const leaveType = clTaken && f.leaveType === 'CL' ? '' : f.leaveType;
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
            <Pick value={leaveType} placeholder="Choose the type of leave" onChange={(leaveType) => setF({ ...f, leaveType })} options={[['CL', clTaken ? 'Casual Leave (CL), already used' : 'Casual Leave (CL)', !!clTaken], ['ML', 'Medical Leave (ML)'], ['Special', 'Special Leave / Vacation Leave'], ['LOP', 'Loss Of Pay (LOP)']]} />
          ))}
          {kind === 'permission' ? (
            <>
              {field('Permission date', <DateField label="Permission date" min={data.today} value={f.from} onChange={(from) => setF({ ...f, from })} />)}
              {field('Time', (
                <Pick value={f.slot} onChange={(slot) => setF({ ...f, slot })} options={[['morning', passed.includes('morning') ? 'Morning, 9.30 AM to 10.30 AM (already over)' : 'Morning, 9.30 AM to 10.30 AM', passed.includes('morning')], ['evening', passed.includes('evening') ? 'Evening, 3.45 PM to 4.45 PM (already over)' : 'Evening, 3.45 PM to 4.45 PM', passed.includes('evening')]]} />
              ))}
            </>
          ) : (
            <>
              {field('From date', <DateField label="From date" min={data.today} value={f.from} onChange={(from) => setF({ ...f, from, to: f.to && f.to < from ? '' : f.to })} />)}
              {field('To date (leave empty for one day)', <DateField label="To date" min={f.from} value={f.to} onChange={(to) => setF({ ...f, to })} />)}
              {kind === 'cl' && to === f.from && field('Full day or half day', (
                <Pick value={f.half} onChange={(half) => setF({ ...f, half })} options={[['', 'Full day'], ['morning', 'Half day, morning (before lunch)'], ['afternoon', 'Half day, evening (after lunch)']]} />
              ))}
            </>
          )}
          {kind === 'od' && field('Place', <input required className={input} value={f.place} onChange={set('place')} />, true)}
          {field(kind === 'cl' ? 'Reason for leave' : 'Purpose', <textarea required rows={2} className={input} value={f.purpose} onChange={set('purpose')} />, true)}
          {kind === 'cl' && field('Address with phone no. while on leave', <textarea rows={2} className={input} placeholder={data.me.phone || ''} value={f.address} onChange={set('address')} />, true)}
          {field('Supporting proof (optional): PDF, PNG or JPG, up to 5 MB',
            <FileField file={proof} onPick={setProof} progress={sent} accept="application/pdf,image/png,image/jpeg" className={input} />, true)}
        </div>

        <h3 className="mb-2 mt-5 text-sm font-bold">Your classes and who takes them</h3>
        {!f.from && <p className="text-sm text-gray-500">Choose the date to see your class hours.</p>}
        {hours && !hours.periods.length && <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-600">You have no class hours {when}. You can submit the form.</p>}
        <ul className="divide-y">
          {hours?.periods.map((p) => (
            <li key={p.key} className="grid gap-2 py-2 md:grid-cols-2 md:items-center">
              <p className="text-sm"><span className="font-semibold">{day(p.date)} · Period {p.periodLabel}</span> <span className="text-gray-500">({p.start} to {p.end})</span><span className="block text-xs text-gray-600">{p.className} · {p.subject}</span></p>
              <Pick label={`Staff to take period ${p.periodLabel} on ${day(p.date)}`} placeholder="Choose a staff member" value={chosen[p.key] || ''} onChange={(id) => setChosen({ ...chosen, [p.key]: id })}
                options={hours.staff.filter((s) => canCover(s, p.classId)).map((s) => [String(s.id), `${s.name}${s.busy.includes(p.key) ? ' (not free)' : ''}`, s.busy.includes(p.key)])} />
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
                options={(hours?.staff || []).filter((s) => s.own).map((s) => [String(s.id), s.name])} />
            ))}
            {field('Work description', <textarea rows={2} maxLength={1000} className={input} value={w.description} onChange={(e) => setWork(i, { description: e.target.value })} />, true)}
            <button type="button" onClick={() => setWorks(works.filter((_, n) => n !== i))} className={`${no} w-fit`}><Trash2 className="h-4 w-4" /> Remove</button>
          </div>
        ))}
        {hours && <div><button type="button" onClick={() => setWorks([...works, { name: '', description: '', facultyId: '' }])} className={small}><Plus className="h-4 w-4" /> Add work</button></div>}
        {clTaken && <p className="mt-3 text-sm text-red-600" role="alert">You have already used your casual leave for {clTaken}. Choose another type of leave.</p>}
        {leaveType === 'CL' && !!f.from && !!hours?.split?.lop.days && <p className="mt-3 text-sm font-medium text-amber-700" role="status">{splitText(hours.split)}</p>}
        {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
        <button type="submit" disabled={busy || !allGiven || (kind === 'cl' && !leaveType)} className="mt-4 rounded-lg bg-[#511414] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">Submit form</button>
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
  const key = `${hour.date}|${hour.periodSlotId}|${hour.masterId}`;
  useEffect(() => {
    api(`/periods?${new URLSearchParams({ kind: form.kind, from: hour.date, to: hour.date })}`).then((d) => setStaff(d.staff)).catch(problem);
  }, [form.kind, hour.date]);
  return (
    <Pick label="Give this class to someone else" placeholder="Give it to someone else" className="mt-1 max-w-xs" value="" onChange={(id) => api(`/hours/${hour.id}`, 'PUT', { facultyId: Number(id) }).then(done).catch(problem)}
      options={staff.filter((s) => s.id !== hour.substituteId && canCover(s, hour.classId)).map((s) => [String(s.id), `${s.name}${s.busy.includes(key) ? ' (not free)' : ''}`, s.busy.includes(key)])} />
  );
}

function ReassignWork({ form, index, current, done }: { form: Form; index: number; current: number; done: () => void }) {
  const [staff, setStaff] = useState<Staff[]>([]);
  useEffect(() => {
    api(`/periods?${new URLSearchParams({ kind: form.kind, from: form.from_date, to: form.from_date })}`).then((d) => setStaff(d.staff)).catch(problem);
  }, [form.kind, form.from_date]);
  return (
    <Pick label="Give this work to someone else" placeholder="Give it to someone else" className="mt-1 max-w-xs" value="" onChange={(id) => api(`/forms/${form.id}/work/${index}`, 'PUT', { facultyId: Number(id) }).then(done).catch(problem)}
      options={staff.filter((s) => s.own && s.id !== current).map((s) => [String(s.id), s.name])} />
  );
}

/** Back early: cancel the days of an approved leave that are not needed. */
function ReturnDays({ x, today, done }: { x: Form; today: string; done: () => void }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState('');
  const [reason, setReason] = useState('');
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={small}><CalendarDays className="h-4 w-4" /> Cancel remaining days</button>;
  const send = () => api(`/forms/${x.id}/return`, 'PUT', { from, reason }).then(() => { setOpen(false); done(); }).catch(problem);
  return (
    <div className="flex w-full flex-wrap items-end gap-2 rounded-lg bg-gray-50 p-3">
      <label className="text-xs font-semibold">I am back from
        <input type="date" value={from} min={returnFrom(x, today)} max={x.to_date} onChange={(e) => setFrom(e.target.value)} className={`${input} mt-1`} />
      </label>
      <label className="min-w-40 flex-1 text-xs font-semibold">Reason
        <input value={reason} onChange={(e) => setReason(e.target.value)} className={`${input} mt-1`} />
      </label>
      <button type="button" disabled={!from || !reason.trim()} onClick={send} className={`${yes} disabled:opacity-50`}>Send</button>
      <button type="button" onClick={() => setOpen(false)} className={small}>Close</button>
    </div>
  );
}

function FormRow({ x, reload, others, children }: { x: Form; reload: () => void; others?: boolean; children?: ReactNode }) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{others ? `${x.name} · ${x.department} · ` : ''}{NAMES[x.kind]} · {dates(x)}{x.details.half ? ` (half day, ${x.details.half})` : ''}</p>
          <p className="text-xs text-gray-500"><span className="font-semibold">Reason:</span> {x.details.purpose}{x.remarks ? ` · ${x.remarks}` : ''}</p>
          {x.details.earlyReturn && (
            <p className="text-xs font-semibold text-orange-700">Days from {day(x.details.earlyReturn.from)} to {day(x.details.earlyReturn.originalTo)}: {RETURN_WORD[x.details.earlyReturn.status]}. {x.details.earlyReturn.reason}{x.details.earlyReturn.remarks ? ` · ${x.details.earlyReturn.remarks}` : ''}</p>
          )}
          {!!x.split?.lop.days && <p className="text-xs font-medium text-amber-700">{splitText(x.split)}</p>}
        </div>
        {x.atFcse ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Waiting for Head / FCSE</span> : <Badge status={x.status} />}
        {x.hasProof && <button type="button" onClick={() => downloadProof(x.id).catch(problem)} className={small}><Paperclip className="h-4 w-4" /> Proof</button>}
        {IN_FORCE.includes(x.status) && <button type="button" onClick={() => downloadStaffForm(x.id).catch(problem)} className={small}><Download className="h-4 w-4" /> Download</button>}
        {IN_FORCE.includes(x.status) && <button type="button" onClick={() => downloadStaffForm(x.id, true).catch(problem)} className={small}><Printer className="h-4 w-4" /> Print</button>}
        {children}
      </div>
      {!!x.details.departmentWork?.length && (
        <ul className="mt-2 space-y-1 border-l-2 pl-3">
          {x.details.departmentWork.map((w: { name: string; description: string; faculty: string; facultyId: number; status?: Hour['status'] }, i: number) => (
            <li key={i} className="text-xs text-gray-600">Department work: <span className="font-semibold">{w.name}</span>{w.description ? `, ${w.description}` : ''} → <span className="font-semibold">{w.faculty}</span>
              {w.status && <span className={w.status === 'rejected' ? 'text-red-600' : w.status === 'accepted' ? 'text-green-700' : ''}> ({HOUR_WORD[w.status]})</span>}
              {!others && w.status === 'rejected' && !DEAD.includes(x.status) && <ReassignWork form={x} index={i} current={w.facultyId} done={reload} />}
            </li>
          ))}
        </ul>
      )}
      {!!x.hours?.length && (
        <ul className="mt-2 space-y-1 border-l-2 pl-3">
          {x.hours.map((h) => (
            <li key={h.id} className="text-xs text-gray-600">
              {day(h.date)}, period {h.periodLabel}, {h.className}, {h.subject}: <span className="font-semibold">{h.substitute}</span>
              <span className={h.status === 'rejected' ? 'text-red-600' : h.status === 'accepted' ? 'text-green-700' : ''}> ({HOUR_WORD[h.status]})</span>
              {!others && h.status === 'rejected' && !DEAD.includes(x.status) && <Reassign form={x} hour={h} done={reload} />}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

type StudentRow = {
  id: number; startDate: string; endDate: string; totalDays: string; leaveType: string; leaveSubType?: string; reason: string; attachment?: string | null; overall_status: string;
  cancel_status?: string | null; cancel_reason?: string | null; cancel_remarks?: string | null; waitingAs?: Stage | null;
  mentor_approval_status?: string; class_incharge_approval_status?: string; department_admin_approval_status?: string;
  class?: { name?: string; section?: string } | null; deptAdminApprover?: { Name: string } | null;
  student?: { firstName: string; lastName: string; rollNumber?: string }; mentorApprover?: { Name: string } | null; classInchargeApprover?: { Name: string } | null;
};
type Stage = 'mentor' | 'class-incharge' | 'dept-admin' | 'cancellations';
const STAGE_TITLE = { mentor: "My mentees' leave requests", 'class-incharge': "My class's leave requests" };
const STUDENT_LEAVE = '/api/v1/student-leaves/approvals';

const studentCall = async (path: string, method = 'GET', body?: unknown) => {
  const res = await fetch(`${STUDENT_LEAVE}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || 'Something went wrong. Try again.');
  return json.data;
};

/** Where a leave has got to, in words. */
function StudentStatus({ r }: { r: StudentRow }) {
  if (r.overall_status !== 'pending') return <Badge status={r.overall_status} />;
  const step = r.mentor_approval_status === 'pending' ? 'Mentor' : r.class_incharge_approval_status === 'pending' ? 'Class Incharge' : 'HOD';
  return <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Waiting for {step}</span>;
}

/** One student leave. With `stage` it waits for this login at that step, and has the buttons to answer it. */
function StudentLeaveRow({ r, stage, reload }: { r: StudentRow; stage?: Stage | null; reload: () => void }) {
  const cancelling = stage === 'cancellations';
  const decide = async (action: 'approved' | 'rejected') => {
    const remarks = action === 'approved' ? '' : await askText(cancelling ? 'Why are you refusing the cancellation?' : 'Why are you rejecting this leave?');
    if (remarks === null) return;
    if (cancelling && action === 'approved' && !await ask(`Cancel the approved leave of ${r.student?.firstName} ${r.student?.lastName}?`)) return;
    studentCall(`/${r.id}/${cancelling ? 'cancellation' : stage}/${action}`, 'PATCH', { remarks }).then(reload).catch(problem);
  };
  const approvedBy = [
    r.mentor_approval_status === 'approved' && r.mentorApprover && `${r.mentorApprover.Name} (mentor)`,
    r.class_incharge_approval_status === 'approved' && r.classInchargeApprover && `${r.classInchargeApprover.Name} (class incharge)`,
    r.department_admin_approval_status === 'approved' && r.deptAdminApprover && `${r.deptAdminApprover.Name} (HOD)`,
  ].filter(Boolean).join(', ');
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm font-semibold">{r.student?.firstName} {r.student?.lastName} <span className="font-normal text-gray-500">{r.student?.rollNumber}{r.class ? ` · ${[r.class.name, r.class.section].filter(Boolean).join(' ')}` : ''}</span></p>
        <p className="text-xs text-gray-600">{r.leaveType}{r.leaveSubType ? ` (${r.leaveSubType})` : ''} · {day(r.startDate)}{r.endDate !== r.startDate ? ` to ${day(r.endDate)}` : ''} · {Number(r.totalDays)} day{Number(r.totalDays) === 1 ? '' : 's'}</p>
        <p className="break-words text-sm"><span className="font-semibold">Reason:</span> {r.reason}</p>
        {r.cancel_reason && <p className="break-words text-sm text-red-700"><span className="font-semibold">Why cancel:</span> {r.cancel_reason}</p>}
        {r.overall_status === 'cancelled' && !r.cancel_reason && r.cancel_remarks && <p className="text-xs text-red-700">{r.cancel_remarks}</p>}
        {approvedBy && <p className="text-xs text-green-700">Approved by {approvedBy}</p>}
        {!r.attachment && <p className="text-xs text-gray-500">No document attached</p>}
      </div>
      {r.attachment && <a href={getStudentDocumentUrl(r.attachment)} target="_blank" rel="noreferrer" className={small}><Paperclip className="h-4 w-4" /> View document</a>}
      {r.overall_status === 'approved' && (
        <>
          <button type="button" onClick={() => downloadStudentLeave(r.id).catch(problem)} className={small}><Download className="h-4 w-4" /> Download</button>
          <button type="button" onClick={() => downloadStudentLeave(r.id, true).catch(problem)} className={small}><Printer className="h-4 w-4" /> Print</button>
        </>
      )}
      {!stage ? <StudentStatus r={r} /> : (
        <>
          <button type="button" onClick={() => decide('approved')} className={yes}><Check className="h-4 w-4" /> {cancelling ? 'Cancel the leave' : 'Approve'}</button>
          <button type="button" onClick={() => decide('rejected')} className={no}><X className="h-4 w-4" /> {cancelling ? 'Refuse' : 'Reject'}</button>
        </>
      )}
    </li>
  );
}

/** Student leaves waiting for this login as mentor or class incharge, or with `done` those it approved. */
export function StudentLeaves({ stage, done }: { stage: 'mentor' | 'class-incharge'; done?: boolean }) {
  const [rows, setRows] = useState<StudentRow[]>([]);
  const load = useCallback(() => studentCall(`/${done ? 'done' : 'pending'}/${stage}`).then(setRows).catch(problem), [stage, done]);
  useEffect(() => { load(); }, [load]);
  if (!rows.length) return null;
  return (
    <section className={card}>
      <h3 className="font-serif text-lg font-bold">{STAGE_TITLE[stage]}{done ? ' you approved' : ''}</h3>
      <ul className="divide-y">{rows.map((r) => <StudentLeaveRow key={r.id} r={r} stage={done ? null : stage} reload={load} />)}</ul>
    </section>
  );
}

const STUDENT_FILTERS = [['', 'All requests'], ['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled']] as [string, string][];

/** The HOD's tab: what waits for the HOD first, then every student leave of the department. */
function DepartmentStudentLeaves({ rows, reload }: { rows: StudentRow[] | null; reload: () => void }) {
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const waiting = rows?.filter((r) => r.waitingAs) || [];
  const words = search.trim().toLowerCase();
  const shown = rows?.filter((r) => (!status || r.overall_status === status)
    && (!words || `${r.student?.firstName} ${r.student?.lastName} ${r.student?.rollNumber || ''} ${r.class?.name || ''}`.toLowerCase().includes(words))) || [];
  if (!rows) return <p className="p-4 text-sm text-gray-600" role="status">Loading...</p>;
  return (
    <div className="space-y-5">
      <section className={card}>
        <h3 className="font-serif text-lg font-bold">Waiting for you</h3>
        {!waiting.length && <p className="text-sm text-gray-500">No student leave is waiting for you.</p>}
        <ul className="divide-y">{waiting.map((r) => <StudentLeaveRow key={r.id} r={r} stage={r.waitingAs} reload={reload} />)}</ul>
      </section>
      <section className={card}>
        <h3 className="font-serif text-lg font-bold">All student leave requests</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <input className={input} placeholder="Search student, roll number or class" aria-label="Search student leave" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Pick label="Show" value={status} onChange={setStatus} options={STUDENT_FILTERS} />
        </div>
        <p className="mt-2 text-xs text-gray-500">{shown.length} request{shown.length === 1 ? '' : 's'}</p>
        <ul className="max-h-[70vh] divide-y overflow-y-auto">{shown.map((r) => <StudentLeaveRow key={r.id} r={r} reload={reload} />)}</ul>
      </section>
    </div>
  );
}

type OldLeave = { id: number; leaveType: string; startDate: string; endDate: string; reason: string; applicant?: { name?: string } };

/** Requests an older version of the mobile app sent: they are not forms, so they are decided here. */
function OlderRequests() {
  const [rows, setRows] = useState<OldLeave[]>([]);
  const load = useCallback(() => fetch('/api/v1/leave/pending-approvals').then((r) => r.json()).then((j) => setRows(Array.isArray(j.data) ? j.data : [])).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  const decide = async (id: number, status: 'approved' | 'rejected') => await ask(`${status === 'approved' ? 'Approve' : 'Reject'} this request?`) && fetch(`/api/v1/leave/${id}/status`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
  }).then(async (res) => { if (!res.ok) window.alert((await res.json().catch(() => ({}))).error || 'Something went wrong. Try again.'); load(); }).catch(problem);
  if (!rows.length) return null;
  return (
    <section className={card}>
      <h3 className="font-serif text-lg font-bold">Requests sent from the older app</h3>
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{r.applicant?.name} <span className="font-normal text-gray-500">· {r.leaveType} leave</span></p>
              <p className="text-xs text-gray-600">{day(String(r.startDate).slice(0, 10))} to {day(String(r.endDate).slice(0, 10))} · {r.reason}</p>
            </div>
            <button type="button" onClick={() => decide(r.id, 'approved')} className={yes}><Check className="h-4 w-4" /> Approve</button>
            <button type="button" onClick={() => decide(r.id, 'rejected')} className={no}><X className="h-4 w-4" /> Reject</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type GivenWork = { key: string; formId: number; index: number; answer: Hour['status']; canAnswer: boolean; kind: Kind; name: string; from: string; to: string; work: string; description: string };
type Queue = { works?: GivenWork[]; waiting: Form[]; approved: Form[]; rejected?: Form[]; classes: { id: number; date: string; periodLabel: string; className: string; subject: string; name: string; kind: Kind }[] };

/** Leave Application: my requests, my approvals, what waits for me, and what I have approved. */
export function LeaveApplication({ role }: { role: 'faculty' | 'hod' | 'office' }) {
  const { user } = useAuth();
  const staff = role !== 'office';
  // a notification opens the tab it is about
  const [query] = useSearchParams();
  const asked = query.get('tab');
  const [tab, setTab] = useState(asked || (staff ? 'requests' : 'approvals'));
  useEffect(() => { if (asked) setTab(asked); }, [asked]);
  const [mine, setMine] = useState<Mine | null>(null);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [students, setStudents] = useState<StudentRow[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    if (role === 'hod') studentCall('/department').then(setStudents).catch((e) => setError(e.message));
    if (staff) api('/me').then(setMine).catch((e) => setError(e.message));
    api('/approvals').then(setQueue).catch((e) => setError(e.message));
  }, [staff, role]);
  useEffect(() => { load(); }, [load]);

  const answer = (id: number, action: 'accept' | 'reject') => fetch(`/api/v1/hour-alterations/${id}/substitute-response`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
  }).then(async (res) => { if (!res.ok) window.alert((await res.json().catch(() => ({}))).error || 'Something went wrong. Try again.'); load(); }).catch(problem);
  const answerWork = (w: GivenWork, accept: boolean) => api(`/forms/${w.formId}/work/${w.index}`, 'PUT', { accept }).then(load).catch(problem);
  const decide = async (row: Form, approve: boolean) => {
    const remarks = approve ? '' : await askText('Why are you rejecting this form?');
    if (remarks === null) return;
    if (approve && !await ask(`Approve the ${NAMES[row.kind]} form of ${row.name}?`)) return;
    api(`/forms/${row.id}/decision`, 'PUT', { approve, remarks }).then(load).catch(problem);
  };
  const decideReturn = async (row: Form, approve: boolean) => {
    const remarks = approve ? '' : await askText('Why are you refusing this request?');
    if (remarks === null) return;
    if (approve && !await ask(`Cancel the days from ${day(row.details.earlyReturn.from)} for ${row.name}?`)) return;
    api(`/forms/${row.id}/return/decision`, 'PUT', { approve, remarks }).then(load).catch(problem);
  };
  const cancel = async (x: Form) => {
    const approved = x.status === 'approved';
    const reason = approved ? await askText('Why do you want to cancel this approved leave? The Super Admin decides.') : '';
    if (reason === null || (!approved && !await ask('Cancel this request?'))) return;
    api(`/forms/${x.id}/cancel`, 'PUT', { reason }).then(load).catch(problem);
  };
  const cancelOlder = async (o: Older) => {
    const approved = o.status === 'approved';
    const reason = approved ? await askText('Why do you want to cancel this approved leave? The Super Admin decides.') : '';
    if (reason === null || (!approved && !await ask('Cancel this request?'))) return;
    api(`/older/${o.id}/cancel`, 'PUT', { reason }).then(load).catch(problem);
  };
  const list = (rows: Form[] | undefined, none: string, others: boolean, actions?: (x: Form) => ReactNode) => (
    <section className={card}>
      {rows && !rows.length && <p className="text-sm text-gray-500">{none}</p>}
      <ul className="divide-y">{rows?.map((x) => <FormRow key={x.id} x={x} others={others} reload={load}>{actions?.(x)}</FormRow>)}</ul>
    </section>
  );
  const tabs = [
    ...(staff ? [['requests', 'My Requests', 0], ['mine', 'My Approvals', 0]] : []),
    ['approvals', 'Approvals', (queue?.waiting.length || 0) + (queue?.classes.length || 0) + (queue?.works?.filter((w) => w.canAnswer).length || 0)],
    ['approved', 'Approved', 0],
    ...(role === 'office' ? [['rejected', 'Rejected', 0]] : []),
    ...(role === 'hod' ? [['students', 'Student Leave Requests', students?.filter((r) => r.waitingAs).length || 0]] : []),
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

      {tab === 'requests' && list(mine?.forms, mine?.older?.length ? 'No form yet.' : 'You have not applied for anything yet.', false, (x) => !DEAD.includes(x.status) && x.status !== 'cancel_requested' && (
        x.details.earlyReturn?.status !== 'requested' && (
          <>
            {mine && canReturn(x, mine.today) && <ReturnDays x={x} today={mine.today} done={load} />}
            <button type="button" onClick={() => cancel(x)} className={no}><X className="h-4 w-4" /> {x.status === 'approved' ? 'Request cancellation' : 'Cancel'}</button>
          </>
        )
      ))}
      {tab === 'requests' && !!mine?.older?.length && (
        <section className={card}>
          <h3 className="font-serif text-lg font-bold">Leave from the older screen</h3>
          <p className="text-xs text-gray-500">These count in your balance too.</p>
          <ul className="divide-y">
            {mine.older.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{o.leaveType} leave · {day(o.from)}{o.to !== o.from ? ` to ${day(o.to)}` : ''}</p>
                  <p className="text-xs text-gray-500">{o.reason}</p>
                </div>
                <Badge status={o.status} />
                <button type="button" onClick={() => cancelOlder(o)} className={no}><X className="h-4 w-4" /> {o.status === 'approved' ? 'Request cancellation' : 'Cancel'}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tab === 'mine' && list(mine?.forms.filter((x) => IN_FORCE.includes(x.status)), 'No approved leave or permission yet.', false)}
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
                  <li key={w.key} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{w.work} <span className="font-normal text-gray-500">· from {w.name} · {NAMES[w.kind]}</span></p>
                      <p className="text-xs text-gray-600">{day(w.from)}{w.to !== w.from ? ` to ${day(w.to)}` : ''}{w.description ? ` · ${w.description}` : ''}</p>
                    </div>
                    {w.canAnswer ? (
                      <>
                        <button type="button" onClick={() => answerWork(w, true)} className={yes}><Check className="h-4 w-4" /> Accept</button>
                        <button type="button" onClick={() => answerWork(w, false)} className={no}><X className="h-4 w-4" /> Cannot take it</button>
                      </>
                    ) : w.answer === 'accepted' && <span className="text-xs font-semibold text-green-700">Accepted</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {list(queue?.waiting, 'No leave forms are waiting for you.', true, (x) => (x.details.earlyReturn?.status === 'requested' ? (
            <>
              <button type="button" onClick={() => decideReturn(x, true)} className={yes}><Check className="h-4 w-4" /> Cancel those days</button>
              <button type="button" onClick={() => decideReturn(x, false)} className={no}><X className="h-4 w-4" /> Refuse</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => decide(x, true)} className={yes}><Check className="h-4 w-4" /> Approve</button>
              <button type="button" onClick={() => decide(x, false)} className={no}><X className="h-4 w-4" /> Reject</button>
            </>
          )))}
          {role !== 'faculty' && user?.role !== 'secretary' && <OlderRequests />}
          {role === 'faculty' && <StudentLeaves stage="mentor" />}
          {role === 'faculty' && <StudentLeaves stage="class-incharge" />}
        </div>
      )}
      {tab === 'approved' && (
        <div className="space-y-5">
          {list(queue?.approved, 'You have not approved or accepted any staff request yet.', true)}
          {role === 'faculty' && <StudentLeaves stage="mentor" done />}
          {role === 'faculty' && <StudentLeaves stage="class-incharge" done />}
        </div>
      )}
      {tab === 'rejected' && list(queue?.rejected, 'You have not rejected any form yet.', true)}
      {tab === 'students' && role === 'hod' && <DepartmentStudentLeaves rows={students} reload={load} />}
    </div>
  );
}
