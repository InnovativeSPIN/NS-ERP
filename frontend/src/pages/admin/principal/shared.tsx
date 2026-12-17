// Pieces shared by the Principal portal pages
import { options, sameValue } from '../../../utils/canon';
import { ReactNode, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useLiveData } from '@/hooks/useLiveData';
import { downloadTablePdf } from '@/utils/pdfReport';
import { HEADER_URL } from '@/utils/collegeHeader';
import { recordDownload } from '@/utils/recordDownload';

export interface Student {
  id: number; regNo: string; rollNo: string; name: string; gender: string; department: string; branch: string;
  programme: string; year: string; semester: number; section: string; classId: number; batch: string;
  status: string; phone: string; email: string; admissionNo: string;
}
export interface Faculty {
  id: number; code: string; name: string; department: string; designation: string; qualification: string;
  status: string; type: string; email: string; phone: string; gender: string;
}

/** null while loading */
export const useData = <T,>(path: string) => useLiveData<T | null>(path, null);

export const YEARS = ['I', 'II', 'III', 'IV'];

/** The same pages serve the executive panel and an HOD's panel; `to` gives a page's address in the current one */
export function usePortal() {
  const hod = useLocation().pathname.startsWith('/admin/department-admin');
  // the HOD panel already has its own "attendance" page
  const to = (page: string) => (hod ? `/admin/department-admin/${page.replace(/^attendance/, 'department-attendance')}` : `/admin/executive/${page}`);
  return { hod, to };
}
export const field = 'rounded-md border border-gray-300 bg-white px-3 py-2 text-sm';
export const button = 'rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50';
export const primary = 'rounded-md bg-[#511414] px-3 py-2 text-sm font-medium text-white hover:bg-[#511414] disabled:opacity-50';
export const today = () => new Date().toLocaleDateString('en-CA');
export const shownDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

export const Title = ({ title, about, children }: { title: string; about?: string; children?: ReactNode }) => (
  <div className="flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-2xl font-bold text-foreground">{title}</h1>
      {about && <p className="text-muted-foreground">{about}</p>}
    </div>
    {children && <div className="flex flex-wrap items-end gap-2">{children}</div>}
  </div>
);

export const Panel = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <section className="min-w-0 rounded-xl border bg-white p-4 shadow-sm">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-bold text-foreground">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

export const Stat = ({ label, value, hint, onClick, active }: { label: string; value: ReactNode; hint?: string; onClick?: () => void; active?: boolean }) => {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={`rounded-xl border bg-white p-4 text-left shadow-sm ${onClick ? 'hover:border-[#511414]' : ''} ${active ? 'border-[#511414] ring-1 ring-[#511414]' : ''}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-gray-900">{value}</p>
      {hint && <p className="text-xs text-gray-500">{hint}</p>}
    </Tag>
  );
};

export const Select = ({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) => (
  <label className="min-w-0 max-w-full text-xs font-semibold text-gray-600">
    {label}
    <select className={`${field} mt-1 block max-w-full`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">All</option>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  </label>
);

/**
 * Filter drop-downs over `rows`. Starting values come from the address (?department=CSE), so a click on a
 * dashboard number opens the matching list. The branch box appears only for S&H (first years).
 */
export function useFilters<T>(rows: T[], keys: [keyof T & string, string][]) {
  const [params] = useSearchParams();
  const [picked, setPicked] = useState<Record<string, string>>(() => Object.fromEntries(keys.map(([k]) => [k, params.get(k) || ''])));
  const match = (row: T, skip?: string) => keys.every(([k]) => k === skip || !picked[k] || sameValue(k, row[k], picked[k]));
  const filtered = rows.filter((r) => match(r));
  const order = (a: string, b: string) => (YEARS.indexOf(a) - YEARS.indexOf(b)) || a.localeCompare(b, undefined, { numeric: true });
  const bar = (
    <>
      {keys.filter(([k]) => k !== 'branch' || picked.department === 'S&H' || rows.every((r) => (r as { department?: string }).department === 'S&H')).map(([k, label]) => (
        <Select
          key={k} label={label} value={picked[k]}
          options={options(k, rows.map((r) => r[k])).sort(order)}
          onChange={(v) => setPicked((p) => ({ ...p, [k]: v, ...(k === 'department' ? { branch: '', section: '' } : {}) }))}
        />
      ))}
      <button className={button} onClick={() => setPicked(Object.fromEntries(keys.map(([k]) => [k, ''])))}>Reset</button>
    </>
  );
  return { filtered, bar, picked, setPicked };
}

const escape = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export async function downloadExcel(name: string, head: string[], rows: unknown[][]) {
  const res = await fetch('/api/v1/principal/export', {
    method: 'POST',
    headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ head, rows }),
  });
  if (!res.ok) return window.alert('Could not download the Excel file');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await res.blob());
  link.download = `${name}.xlsx`;
  link.click();
  URL.revokeObjectURL(link.href);
  recordDownload(`${name}.xlsx`);
}

const print = (title: string, head: string[], rows: unknown[][]) => {
  const page = window.open('', '_blank');
  if (!page) return;
  page.document.write(`<title>${escape(title)}</title><style>body{font:12px sans-serif}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:3px 6px;text-align:left}</style><img src="${new URL(HEADER_URL, location.href).href}" style="display:block;width:100%;max-width:190mm;margin:0 auto 8px" alt=""><h3>${escape(title)} (${rows.length})</h3><table><tr>${head.map((h) => `<th>${escape(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${escape(c)}</td>`).join('')}</tr>`).join('')}</table>`);
  // wait for the header image, or the page prints without it
  page.onload = () => page.print();
  page.document.close();
};

/** A table with search, sorting, pages, Excel, PDF and print. */
export function DataTable<T extends object>({ name, columns, rows, onRow, selected, search = true, exports = true, empty = 'Nothing to show.' }: {
  name: string; columns: [keyof T & string, string][]; rows: T[]; onRow?: (row: T) => void;
  selected?: (row: T) => boolean; search?: boolean; exports?: boolean; empty?: string;
}) {
  const [text, setText] = useState('');
  const [sort, setSort] = useState<{ key: string; up: boolean } | null>(null);
  const [page, setPage] = useState(0);
  const SIZE = 25;

  const shown = useMemo(() => {
    const q = text.trim().toLowerCase();
    const found = q ? rows.filter((r) => Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(q))) : rows;
    if (!sort) return found;
    return [...found].sort((a: any, b: any) => String(a[sort.key] ?? '').localeCompare(String(b[sort.key] ?? ''), undefined, { numeric: true }) * (sort.up ? 1 : -1));
  }, [rows, text, sort]);
  const pages = Math.max(1, Math.ceil(shown.length / SIZE));
  const at = Math.min(page, pages - 1);

  const head = columns.map(([, label]) => label);
  const body = () => shown.map((r: any) => columns.map(([k]) => r[k] ?? ''));

  return (
    <div className="space-y-3">
      {(search || exports) && (
        <div className="flex flex-wrap items-center gap-2">
          {search && <input aria-label={`Search ${name}`} className={`${field} min-w-[200px] flex-1`} placeholder="Search name, roll number, phone…" value={text} onChange={(e) => { setText(e.target.value); setPage(0); }} />}
          {exports && (
            <div className="ml-auto flex gap-2">
              <button className={button} onClick={() => downloadExcel(name, head, body())} disabled={!shown.length}>Excel</button>
              <button className={button} onClick={() => downloadTablePdf(`${name} (${shown.length})`, `${name}.pdf`, [{ head, rows: body() }], true)} disabled={!shown.length}>PDF</button>
              <button className={button} onClick={() => print(name, head, body())} disabled={!shown.length}>Print</button>
            </div>
          )}
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              {columns.map(([k, label]) => (
                <th key={k} className="whitespace-nowrap px-3 py-2 font-semibold" aria-sort={sort?.key === k ? (sort.up ? 'ascending' : 'descending') : 'none'}>
                  <button onClick={() => setSort({ key: k, up: sort?.key === k ? !sort.up : true })}>{label}{sort?.key === k ? (sort.up ? ' ▲' : ' ▼') : ''}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(at * SIZE, (at + 1) * SIZE).map((row: any, i) => (
              <tr
                key={i} className={`border-t ${onRow ? 'cursor-pointer hover:bg-rose-50' : ''} ${selected?.(row) ? 'bg-rose-50' : ''}`}
                onClick={onRow && (() => onRow(row))} tabIndex={onRow ? 0 : undefined}
                onKeyDown={onRow && ((e) => { if (e.key === 'Enter') onRow(row); })}
              >
                {columns.map(([k]) => <td key={k} className="px-3 py-2">{row[k] === '' || row[k] == null ? '-' : String(row[k])}</td>)}
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-gray-500">{empty}</td></tr>}
          </tbody>
        </table>
      </div>
      {shown.length > SIZE && (
        <div className="flex items-center justify-end gap-2 text-sm text-gray-600">
          {at * SIZE + 1}–{Math.min(shown.length, (at + 1) * SIZE)} of {shown.length}
          <button className={button} disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</button>
          <button className={button} disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}

export const Loading = () => <p className="py-12 text-center text-gray-500">Loading…</p>;
