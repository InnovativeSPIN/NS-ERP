// First-year students sit under Science and Humanities (S&H); this narrows its lists to one branch.
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';

const BRANCHES = ['CSE', 'AI&DS', 'IT', 'EEE', 'ECE', 'MECH', 'CIVIL'];

const list = (url: string): Promise<any[]> =>
  fetch(url, { headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } })
    .then((r) => r.json()).then((j) => j.data || []).catch(() => []);

export function useBranches() {
  const [departments, setDepartments] = useState<any[]>([]);
  useEffect(() => { list('/api/v1/departments').then(setDepartments); }, []);
  const find = (name: string) => departments.find((d) => d.short_name === name);
  const branches: { id: number; name: string }[] = BRANCHES.filter(find).map((name) => ({ id: find(name).id, name }));
  return {
    shId: find('S&H')?.id as number | undefined,
    branches,
    branchName: (id: unknown) => branches.find((b) => b.id === Number(id))?.name,
  };
}

/** value is 'all' or a department id. */
export function BranchSelect({ value, onChange, allLabel = 'All branches', className = '' }: {
  value: string; onChange: (value: string) => void; allLabel?: string; className?: string;
}) {
  const { branches } = useBranches();
  return (
    <select aria-label="S&H branch" value={value} onChange={(e) => onChange(e.target.value)}
      className={`h-10 rounded-md border border-border bg-card px-3 text-sm text-foreground ${className}`}>
      <option value="all">{allLabel}</option>
      {branches.map((b) => <option key={b.id} value={String(b.id)}>{b.name}</option>)}
    </select>
  );
}

/** Form field shown only while the chosen department is S&H. */
export function BranchField({ departmentId, value, onChange }: {
  departmentId: unknown; value: unknown; onChange: (id: number) => void;
}) {
  const { shId, branches } = useBranches();
  if (!shId || Number(departmentId) !== shId) return null;
  return (
    <label className="block space-y-2 text-sm font-medium">
      <span className="block">Branch</span>
      <select required value={String(value || '')} onChange={(e) => onChange(Number(e.target.value))}
        className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm text-foreground">
        <option value="" disabled>Select branch</option>
        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
    </label>
  );
}

/**
 * For the S&H department head's pages: `branchFilter` is the dropdown (nothing for other departments)
 * and `inBranch(classId)` says whether a class belongs to the chosen branch. The choice follows across pages.
 */
export function useClassBranch() {
  const [branch, setBranch] = useState(() => sessionStorage.getItem('shBranch') || 'all');
  const [byClass, setByClass] = useState(new Map<number, number>());
  const { shId } = useBranches();
  const user = useAuth().user as any;
  const isSH = !!shId && Number(user?.department_id || user?.departmentId || user?.department?.id) === shId;
  useEffect(() => {
    if (isSH) list('/api/v1/classes').then((rows) => setByClass(new Map(
      rows.filter((c) => c.branch_department_id).map((c) => [Number(c.id), Number(c.branch_department_id)]))));
  }, [isSH]);
  const choose = (value: string) => { sessionStorage.setItem('shBranch', value); setBranch(value); };
  return {
    branch,
    inBranch: (classId: unknown) => !byClass.size || branch === 'all' || byClass.get(Number(classId)) === Number(branch),
    branchFilter: byClass.size ? <BranchSelect value={branch} onChange={choose} /> : null,
  };
}
