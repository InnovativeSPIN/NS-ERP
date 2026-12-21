import { useClassBranch } from '@/components/BranchSelect';
import { useState } from 'react';
import { MainLayout } from '@/pages/admin/department-admin/components/layout/MainLayout';
import { api, useLiveData } from '@/hooks/useLiveData';
import { toast } from '@/components/ui/sonner';
import { ask } from '@/utils/dialog';

interface Incharge {
  id: number;
  class_id: number;
  faculty_id: number;
  academic_year: string;
  faculty?: { Name: string; designation?: string };
}

const thisAcademicYear = () => {
  const now = new Date();
  const start = now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1; // June onwards
  return `${start}-${start + 1}`;
};
const field = 'rounded-md border border-border bg-background px-3 py-2 text-sm';

export default function ClassInchargeManagement() {
  const { inBranch, branchFilter } = useClassBranch();
  const [year, setYear] = useState(thisAcademicYear);
  const [people] = useLiveData<{ faculty: { id: number; name: string }[]; classes: { id: number; name: string }[] }>('/insights/department-people', { faculty: [], classes: [] });
  const [incharges, reload] = useLiveData<Incharge[]>(`/department-admin/class-incharges?academic_year=${year}`, []);
  const [chosen, setChosen] = useState<Record<number, string>>({});

  const send = async (path: string, init: RequestInit, done: string) => {
    try {
      await api(path, init);
      toast.success(done);
      reload();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const start = Number(thisAcademicYear().slice(0, 4));
  const years = [start - 1, start, start + 1].map((y) => `${y}-${y + 1}`);

  return (
    <MainLayout>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-header font-serif">Class In-charge</h1>
          <p className="text-muted-foreground -mt-4">Choose who looks after each class of your department</p>
        </div>
        {branchFilter}
        <label className="text-sm font-medium">Academic year{' '}
          <select className={field} value={year} onChange={(e) => { setYear(e.target.value); setChosen({}); }}>
            {years.map((y) => <option key={y}>{y}</option>)}
          </select>
        </label>
      </div>
      <div className="widget-card overflow-x-auto">
        <table className="w-full text-left text-sm [&_th]:pr-4 [&_td]:pr-4">
          <thead><tr className="border-b border-border text-muted-foreground">{['Class', 'Current in-charge', 'Assign', ''].map((h) => <th key={h} className="pb-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {people.classes.filter((x) => inBranch(x.id)).map((c) => {
              const now = incharges.find((i) => i.class_id === c.id);
              const value = chosen[c.id] ?? String(now?.faculty_id ?? '');
              return (
                <tr key={c.id} className="border-b border-border/50 last:border-0">
                  <td className="py-3 font-semibold text-foreground">{c.name}</td>
                  <td className="py-3">{now ? now.faculty?.Name : <span className="text-warning">Not assigned</span>}</td>
                  <td className="py-3">
                    <select aria-label={`In-charge of ${c.name}`} className={field} value={value} onChange={(e) => setChosen({ ...chosen, [c.id]: e.target.value })}>
                      <option value="">Choose faculty</option>
                      {people.faculty.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  </td>
                  <td className="py-3 whitespace-nowrap space-x-2 text-right">
                    <button
                      type="button"
                      className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                      disabled={!value || Number(value) === now?.faculty_id}
                      onClick={() => send('/department-admin/class-incharges', { method: 'POST', body: JSON.stringify({ class_id: c.id, faculty_id: Number(value), academic_year: year }) }, `In-charge of ${c.name} saved`)}
                    >
                      Save
                    </button>
                    {now && (
                      <button
                        type="button"
                        className="rounded-md border border-border px-3 py-2 text-sm font-medium"
                        onClick={async () => {
                          if (!await ask(`Remove ${now.faculty?.Name} as in-charge of ${c.name}?`)) return;
                          setChosen({ ...chosen, [c.id]: '' });
                          send(`/department-admin/class-incharges/${now.id}`, { method: 'DELETE' }, 'In-charge removed');
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {people.classes.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-muted-foreground">No classes in your department.</td></tr>}
          </tbody>
        </table>
      </div>
    </MainLayout>
  );
}
