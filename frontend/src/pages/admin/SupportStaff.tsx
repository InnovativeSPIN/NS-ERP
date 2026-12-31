// Non-teaching staff and workers. Everyone allowed here can view and download; canEdit is the Super Admin.
import { useState } from 'react';
import { Edit2, Eye, Trash2, UserCheck, UserMinus } from 'lucide-react';
import { api, useLiveData } from '@/hooks/useLiveData';
import { downloadTablePdf } from '@/utils/pdfReport';
import { recordDownload } from '@/utils/recordDownload';
import { ask, notify } from '@/utils/dialog';

const CATEGORIES = ['Office', 'Lab Assistant', 'Attender', 'Electrician', 'Gardener', 'Cleaning', 'Other'];

const FIELDS = [
  ['name', 'Name'], ['category', 'Category'], ['designation', 'Designation'], ['department', 'Department'], ['staff_code', 'Staff code'],
  ['gender', 'Gender'], ['phone', 'Phone'], ['alternate_phone', 'Other phone'], ['email', 'Email'], ['qualification', 'Qualification'],
  ['date_of_birth', 'Date of birth'], ['blood_group', 'Blood group'], ['father_name', "Father's name"], ['status', 'Status'], ['address', 'Address'],
] as const;

type Person = { id?: number; login?: string | null; view?: boolean } & Partial<Record<(typeof FIELDS)[number][0], string | null>>;

const input = 'rounded-md border border-gray-300 bg-white px-3 py-2 text-sm';
const button = 'rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50';

export default function SupportStaff({ canEdit = false }: { canEdit?: boolean }) {
  const [people, reload] = useLiveData<Person[]>('/support-staff', []);
  const [allDepartments] = useLiveData<{ short_name: string }[]>('/departments', []);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [department, setDepartment] = useState('');
  const [status, setStatus] = useState('');
  const [login, setLogin] = useState('');
  const [open, setOpen] = useState<Person | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const text = search.trim().toLowerCase();
  const departments = [...new Set(people.map((p) => p.department).filter(Boolean))].sort() as string[];
  const shown = people.filter((p) => (!category || p.category === category) && (!department || p.department === department)
    && (!status || p.status === status) && (!login || (login === 'yes' ? !!p.login : !p.login))
    && (!text || [p.name, p.designation, p.department, p.phone, p.staff_code].some((v) => v?.toLowerCase().includes(text))));

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await work();
      setOpen(null);
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => api(open!.id ? `/support-staff/${open!.id}` : '/support-staff', { method: open!.id ? 'PUT' : 'POST', body: JSON.stringify(open) }));
  };
  const remove = async (p: Person) => {
    if (await ask(`Delete ${p.name} from the support staff list? Their login stops working.`)) run(() => api(`/support-staff/${p.id}`, { method: 'DELETE' }));
  };
  const setActive = async (p: Person, on: boolean) => {
    if (await ask(on ? `Make ${p.name} active again?` : `Relieve ${p.name} from work? Their login stops working.`)) {
      run(() => api(`/support-staff/${p.id}`, { method: 'PUT', body: JSON.stringify({ status: on ? 'active' : 'inactive' }) }));
    }
  };
  const show = (p: Person) => { setError(''); setOpen(p); };
  const editing = canEdit && !open?.view;
  const icon = 'rounded-md p-2 hover:bg-gray-100 disabled:opacity-50';

  const createLogins = async () => {
    if (!await ask('Create a login, name@nscet.org with the password faculty123, for support staff who have none? Existing passwords are not changed. They must change faculty123 at their first sign-in.', 'Create support staff logins')) return;
    run(async () => {
      const body = await api('/faculty/support-logins', { method: 'POST' }) as { message?: string };
      await notify(body?.message || 'Done', 'Support staff logins');
    });
  };

  const excel = async () => {
    setError('');
    const res = await fetch(`/api/v1/support-staff/export?category=${encodeURIComponent(category)}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` },
    });
    if (!res.ok) return setError('Could not download the Excel file');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await res.blob());
    link.download = 'support-staff.xlsx';
    link.click();
    URL.revokeObjectURL(link.href);
    recordDownload('support-staff.xlsx');
  };
  const pdf = () => downloadTablePdf(`Support staff${category ? ` - ${category}` : ''} (${shown.length})`, 'support-staff.pdf', [{
    head: ['Name', 'Category', 'Designation', 'Department', 'Phone', 'Date of birth', 'Blood group', 'Address'],
    rows: shown.map((p) => [p.name, p.category, p.designation, p.department, p.phone, p.date_of_birth, p.blood_group, p.address].map((v) => v || '-')),
  }], true);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Support Staff</h1>
          <p className="text-muted-foreground">Office, lab, attenders, electricians, gardeners and cleaning staff. {shown.length} of {people.length} shown.</p>
        </div>
        <div className="flex gap-2">
          <button className={button} onClick={excel}>Download Excel</button>
          <button className={button} onClick={pdf} disabled={!shown.length}>Download PDF</button>
          {canEdit && <button className={button} onClick={createLogins} disabled={busy}>Create logins</button>}
          {canEdit && <button className={`${button} !bg-[#511414] text-white`} onClick={() => { setError(''); setOpen({ category: 'Other', status: 'active' }); }}>Add person</button>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <input aria-label="Search support staff" className={`${input} min-w-[220px] flex-1`} placeholder="Search name, post, department, phone or code" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Category" className={input} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c} ({people.filter((p) => p.category === c).length})</option>)}
        </select>
        <select aria-label="Department" className={input} value={department} onChange={(e) => setDepartment(e.target.value)}>
          <option value="">All departments</option>
          {departments.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select aria-label="Status" className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <select aria-label="Login" className={input} value={login} onChange={(e) => setLogin(e.target.value)}>
          <option value="">With or without login</option>
          <option value="yes">Has a login</option>
          <option value="no">No login</option>
        </select>
      </div>

      {error && !open && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-600">
            <tr>{['Name', 'Category', 'Designation', 'Department', 'Phone', 'Login', ''].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} className="border-t">
                <td className="px-4 py-2 font-medium">{p.name}{p.status === 'inactive' && <span className="ml-2 text-xs text-gray-500">(inactive)</span>}</td>
                <td className="px-4 py-2">{p.category}</td>
                <td className="px-4 py-2">{p.designation || '-'}</td>
                <td className="px-4 py-2">{p.department || '-'}</td>
                <td className="px-4 py-2 whitespace-nowrap">{p.phone || '-'}</td>
                <td className="px-4 py-2">{p.login ? (p.login === 'yes' ? 'Yes' : p.login) : <span className="text-gray-400">None</span>}</td>
                <td className="px-4 py-2 text-right whitespace-nowrap">
                  <button className={icon} title="View" aria-label={`View ${p.name}`} onClick={() => show({ ...p, view: true })}><Eye className="h-4 w-4" /></button>
                  {canEdit && <>
                    <button className={icon} title="Edit" aria-label={`Edit ${p.name}`} onClick={() => show(p)}><Edit2 className="h-4 w-4" /></button>
                    <button className={icon} disabled={busy} title={p.status === 'inactive' ? 'Make active again' : 'Relieve from work'} aria-label={`${p.status === 'inactive' ? 'Make active' : 'Relieve'} ${p.name}`} onClick={() => setActive(p, p.status === 'inactive')}>
                      {p.status === 'inactive' ? <UserCheck className="h-4 w-4" /> : <UserMinus className="h-4 w-4" />}
                    </button>
                    <button className={icon} disabled={busy} title="Delete" aria-label={`Delete ${p.name}`} onClick={() => remove(p)}><Trash2 className="h-4 w-4 text-red-700" /></button>
                  </>}
                </td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-500">No one matches.</td></tr>}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4" onClick={() => setOpen(null)}>
          <form role="dialog" aria-label="Staff details" onSubmit={save} onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <h2 className="mb-4 text-lg font-bold">{editing ? (open.id ? 'Edit staff' : 'Add person') : open.name}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {FIELDS.map(([key, label]) => {
                const props = {
                  name: key, value: open[key] ?? '', disabled: !editing, className: `${input} mt-1 block w-full disabled:bg-gray-50`,
                  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setOpen({ ...open, [key]: e.target.value }),
                };
                const options = key === 'category' ? CATEGORIES : key === 'status' ? ['active', 'inactive'] : key === 'gender' ? ['', 'Male', 'Female']
                  // the saved one stays in the list even before the departments arrive
                  : key === 'department' ? [...new Set(['', ...allDepartments.map((d) => d.short_name), open.department ?? ''])] : null;
                return (
                  <label key={key} className={`text-sm font-medium text-gray-700 ${key === 'address' ? 'sm:col-span-2' : ''}`}>
                    {label}
                    {options
                      ? <select {...props}>{options.map((o) => <option key={o} value={o}>{o || '-'}</option>)}</select>
                      : <input {...props} required={key === 'name'} type={key === 'date_of_birth' ? 'date' : key === 'email' ? 'email' : 'text'} />}
                  </label>
                );
              })}
            </div>
            {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={button} onClick={() => setOpen(null)}>Close</button>
              {editing && <button type="submit" className={`${button} !bg-[#511414] text-white`} disabled={busy}>Save</button>}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
