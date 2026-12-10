import { CourseTemplates } from '@/components/common/CourseTemplates';
import { useEffect, useState } from 'react';
import { AdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import { Button } from '@/pages/admin/superadmin/components/ui/button';
import { Input } from '@/pages/admin/superadmin/components/ui/input';
import { toast } from '@/components/ui/sonner';
import type { CollegeSettings, HourTime } from '@/hooks/useCollegeSettings';

const PERCENTAGES = [
  { key: 'minimum', label: 'Minimum attendance (%)' },
  { key: 'medical', label: 'Minimum with a medical report (%)' },
  { key: 'condonation', label: 'Condonation from (%)' },
] as const;

const GROUPS = [
  { key: 'junior', label: 'First and second years' },
  { key: 'senior', label: 'Third and fourth years' },
] as const;

const TIMES: { key: keyof HourTime; label: string }[] = [
  { key: 'start', label: 'Hour starts' },
  { key: 'deadline', label: 'Mark by' },
  { key: 'cutoff', label: 'HOD permission until' },
];

export default function SuperAdminSettings() {
  const [data, setData] = useState<CollegeSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/v1/college-settings')
      .then((response) => response.json())
      .then((result) => {
        if (result.success) setData(result.data);
        else toast.error(result.error || 'Could not load the settings');
      })
      .catch(() => toast.error('Could not load the settings'));
  }, []);

  const save = async (body: Partial<CollegeSettings>) => {
    setSaving(true);
    try {
      const response = await fetch('/api/v1/college-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (result.success) {
        setData(result.data);
        toast.success('Saved');
      } else {
        toast.error(result.error || 'Could not save');
      }
    } catch {
      toast.error('Could not save');
    } finally {
      setSaving(false);
    }
  };

  const setPercentage = (key: keyof CollegeSettings['percentages'], value: number) =>
    setData((d) => d && { ...d, percentages: { ...d.percentages, [key]: value } });

  const setTime = (group: 'junior' | 'senior', index: number, key: keyof HourTime, value: string) =>
    setData((d) => d && {
      ...d,
      timings: { ...d.timings, [group]: d.timings[group].map((row, i) => (i === index ? { ...row, [key]: value } : row)) },
    });

  return (
    <AdminLayout>
      <div className="space-y-6">
        <CourseTemplates canReplace />
        <div>
          <h1 className="text-2xl font-bold text-foreground">College Settings</h1>
          <p className="text-muted-foreground">Attendance rules used across the whole app</p>
        </div>

        {!data ? (
          <p className="text-muted-foreground">Loading...</p>
        ) : (
          <>
            <section className="rounded-xl border border-border bg-card p-4 sm:p-6 space-y-4">
              <h2 className="text-lg font-semibold">Attendance percentage</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                {PERCENTAGES.map(({ key, label }) => (
                  <label key={key} className="space-y-1 text-sm font-medium">
                    <span>{label}</span>
                    <Input type="number" min={0} max={100} value={data.percentages[key]}
                      onChange={(e) => setPercentage(key, Number(e.target.value))} />
                  </label>
                ))}
              </div>
              <Button disabled={saving} onClick={() => save({ percentages: data.percentages })}>Save percentages</Button>
            </section>

            <section className="rounded-xl border border-border bg-card p-4 sm:p-6 space-y-4">
              <h2 className="text-lg font-semibold">Time limits for marking attendance</h2>
              <div className="grid gap-6 xl:grid-cols-2">
                {GROUPS.map(({ key: group, label }) => (
                  <div key={group} className="overflow-x-auto">
                    <h3 className="mb-2 font-medium">{label}</h3>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-muted-foreground">
                          <th className="py-1 pr-2">Hour</th>
                          {TIMES.map((t) => <th key={t.key} className="py-1 pr-2">{t.label}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {data.timings[group].map((row, index) => (
                          <tr key={index}>
                            <td className="py-1 pr-2 font-medium">{index + 1}</td>
                            {TIMES.map((t) => (
                              <td key={t.key} className="py-1 pr-2">
                                <Input type="time" aria-label={`${label}, hour ${index + 1}, ${t.label}`} value={row[t.key]}
                                  onChange={(e) => setTime(group, index, t.key, e.target.value)} />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
              <Button disabled={saving} onClick={() => save({ timings: data.timings })}>Save time limits</Button>
            </section>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
