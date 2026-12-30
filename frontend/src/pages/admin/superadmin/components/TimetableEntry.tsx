import { EffectiveFrom } from '@/components/common/EffectiveFrom';
import { hourName, breakIdList } from '@/utils/periodColumns';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { BulkUpload } from '@/components/common/BulkUpload';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/pages/admin/superadmin/components/ui/dialog';
import { Button } from '@/pages/admin/superadmin/components/ui/button';
import { api } from '@/hooks/useLiveData';
import { toast } from '@/components/ui/sonner';

interface Options {
  classes: { id: number; name: string; department_id: number; department: string }[];
  subjects: { id: number; name: string; code: string; department_id: number; shared: number }[];
  faculty: { id: number; name: string; department_id: number }[];
  periods: { id: number; label: string; start_time: string; end_time: string }[];
}
interface ClassMaster {
  master: { id: number; academic_year: string; semester: number; status: string; effective_from: string | null } | null;
  filled: { day: string; period: number }[];
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const EMPTY = { day: 'Monday', period: '', subject: '', faculty: '', room: '', type: 'theory' };
const field = 'mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm';
const thisYear = () => {
  const now = new Date();
  const start = now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${start + 1}`;
};

/** Add Timetable, add periods and bulk upload, all into Timetable Master. */
export default function TimetableEntry({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Options>({ classes: [], subjects: [], faculty: [], periods: [] });
  const [classId, setClassId] = useState('');
  const [current, setCurrent] = useState<ClassMaster | null>(null);
  const [year, setYear] = useState(thisYear);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  const fail = (e: Error) => toast.error(e.message);
  useEffect(() => {
    if (open) api('/timetable-master/admin/options').then((b) => setOptions(b.data)).catch(fail);
  }, [open]);

  const loadClass = (id: string) => (id ? api(`/timetable-master/admin/class/${id}`).then((b) => setCurrent(b.data)).catch(fail) : Promise.resolve(setCurrent(null)));

  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      await loadClass(classId);
      onSaved();
    } catch (e: any) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const cls = options.classes.find((c) => String(c.id) === classId);
  const subjects = options.subjects.filter((s) => s.department_id === cls?.department_id || s.shared);
  // Only the hours are offered: seven, or the ones between the class's intervals and lunch
  const breaks = breakIdList((current?.master as any)?.break_period_ids);
  const hourPeriods = options.periods.filter((p) => (breaks.length ? !breaks.includes(p.id) : p.id <= 7));
  const taken = (period: number) => current?.filled.some((f) => f.day === form.day && f.period === period);
  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value });

  const addPeriod = (e: React.FormEvent) => {
    e.preventDefault();
    act(async () => {
      await api('/timetable-master/admin/periods', {
        method: 'POST',
        body: JSON.stringify({
          class_id: Number(classId), day: form.day, period_slot_id: Number(form.period), subject_id: Number(form.subject),
          faculty_id: Number(form.faculty), room: form.room || null, session_type: form.type, is_lab_session: form.type === 'lab',
        }),
      });
      setForm({ ...EMPTY, day: form.day });
    }, 'Period added');
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" className="h-9 gap-1.5" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> Add Timetable
      </Button>
      <BulkUpload entity="timetable" label="periods" onDone={onSaved} />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Timetable</DialogTitle>
            <DialogDescription>Saved in Timetable Master, where the HOD can also edit it.</DialogDescription>
          </DialogHeader>
          <label className="text-sm font-medium">Class
            <select className={field} value={classId} onChange={(e) => { setClassId(e.target.value); setCurrent(null); setForm(EMPTY); loadClass(e.target.value); }}>
              <option value="">Choose a class</option>
              {options.classes.map((c) => <option key={c.id} value={c.id}>{c.department} — {c.name}</option>)}
            </select>
          </label>

          {current && !current.master && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">This class has no timetable yet.</p>
              <label className="text-sm font-medium">Academic year<input className={field} value={year} onChange={(e) => setYear(e.target.value)} /></label>
              <Button disabled={busy} onClick={() => act(() => api(`/timetable-master/admin/class/${classId}`, { method: 'POST', body: JSON.stringify({ academic_year: year }) }), 'Timetable created')}>
                Create timetable
              </Button>
            </div>
          )}

          {current?.master && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm">
                <span>{current.master.academic_year}, semester {current.master.semester} · <b className="capitalize">{current.master.status}</b> · {current.filled.length} periods</span>
                <span className="flex items-center gap-2">Effective from <EffectiveFrom masterId={current.master.id} value={current.master.effective_from} /></span>
                {current.master.status !== 'active' && (
                  <Button size="sm" variant="outline" disabled={busy || !current.filled.length} onClick={() => act(() => api(`/timetable-master/${current.master!.id}/activate`, { method: 'PATCH' }), 'Timetable activated')}>
                    Activate
                  </Button>
                )}
              </div>
              <form onSubmit={addPeriod} className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">Day
                  <select className={field} value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value, period: '' })}>{DAYS.map((d) => <option key={d}>{d}</option>)}</select>
                </label>
                <label className="text-sm font-medium">Period
                  <select required className={field} value={form.period} onChange={set('period')}>
                    <option value="">Choose</option>
                    {hourPeriods.map((p) => <option key={p.id} value={p.id} disabled={taken(p.id)}>Hour {hourName(breaks, p.id)} ({String(p.start_time).slice(0, 5)} - {String(p.end_time).slice(0, 5)}){taken(p.id) ? ' filled' : ''}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium sm:col-span-2">Subject
                  <select required className={field} value={form.subject} onChange={set('subject')}>
                    <option value="">Choose</option>
                    {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium sm:col-span-2">Faculty
                  <select required className={field} value={form.faculty} onChange={set('faculty')}>
                    <option value="">Choose</option>
                    {options.faculty.map((f) => <option key={f.id} value={f.id}>{f.name}{f.department_id === cls?.department_id ? '' : ' (other department)'}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium">Room<input className={field} maxLength={50} value={form.room} onChange={set('room')} /></label>
                <label className="text-sm font-medium">Type
                  <select className={field} value={form.type} onChange={set('type')}><option value="theory">Theory</option><option value="lab">Lab</option></select>
                </label>
                <Button type="submit" disabled={busy} className="sm:col-span-2">Add period</Button>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
