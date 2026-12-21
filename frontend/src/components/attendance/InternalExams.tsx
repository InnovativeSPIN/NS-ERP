import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { ask } from '@/utils/dialog';

type Exam = { id: number; date: string; subjectCode: string; subjectName: string; endsAfterHour: number };
type Cycle = { id: number; semester: number; number: number; from_date: string; to_date: string; exams: Exam[] };
type Data = {
  cycles: Cycle[];
  semesters: { semester: number; classes: string }[];
  subjects: { semester: number; id: number; code: string; name: string }[];
};

const call = async (authToken: string, path: string, method = "GET", body?: object) => {
  const response = await fetch(`/api/v1/attendance/internal-exams${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) throw new Error(result?.error || result?.message || "Something went wrong");
  return result.data;
};

const field = "h-9 rounded-lg border border-border bg-card px-2 text-sm";
const button = "h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50";

/** HOD: internal exam durations and the exam of each day. Coaching classes follow from these. */
export function InternalExams({ authToken }: { authToken: string | null }) {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ semester: "", number: "1", fromDate: "", toDate: "" });
  const [exam, setExam] = useState<Record<number, { date: string; subjectId: string; endsAfterHour: string }>>({});

  const load = useCallback(() => {
    if (authToken) call(authToken, "").then(setData).catch((err) => toast.error(err.message));
  }, [authToken]);
  useEffect(load, [load]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const addCycle = () => run(async () => {
    await call(authToken!, "", "POST", form);
    setForm({ ...form, fromDate: "", toDate: "" });
    toast.success("Exam duration saved");
  });

  const addExam = (cycle: Cycle) => run(async () => {
    const entry = exam[cycle.id];
    const saved = await call(authToken!, `/${cycle.id}/exams`, "POST", { ...entry, endsAfterHour: entry.endsAfterHour || 3 });
    setExam({ ...exam, [cycle.id]: { date: "", subjectId: "", endsAfterHour: entry.endsAfterHour } });
    toast.success(`Exam saved. ${saved.coachingHours} coaching hour(s)${saved.needStaff ? `, ${saved.needStaff} need a staff member (see Workload)` : ""}.`);
  });

  const remove = async (path: string, question: string) => {
    if (await ask(question)) run(async () => { await call(authToken!, path, "DELETE"); });
  };

  if (!data) return <p className="widget-card text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className="space-y-6">
      <div className="widget-card space-y-3">
        <h3 className="section-title mb-0">New internal exam duration</h3>
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="grid gap-1">Class year
            <select value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} className={field}>
              <option value="">Choose</option>
              {data.semesters.map((s) => <option key={s.semester} value={s.semester}>Semester {s.semester} ({s.classes})</option>)}
            </select>
          </label>
          <label className="grid gap-1">Internal
            <select value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} className={field}>
              <option value="1">Internal 1</option>
              <option value="2">Internal 2</option>
            </select>
          </label>
          <label className="grid gap-1">From
            <input type="date" value={form.fromDate} onChange={(e) => setForm({ ...form, fromDate: e.target.value })} className={field} />
          </label>
          <label className="grid gap-1">To
            <input type="date" value={form.toDate} min={form.fromDate} onChange={(e) => setForm({ ...form, toDate: e.target.value })} className={field} />
          </label>
          <button type="button" onClick={addCycle} disabled={busy || !form.semester || !form.fromDate || !form.toDate} className={button}>Save</button>
        </div>
        <p className="text-xs text-muted-foreground">
          Between these dates any staff member can mark attendance by the day's timetable. Attendance up to the end of Internal 1 counts as Internal 1.
        </p>
      </div>

      {data.cycles.map((cycle) => {
        const entry = exam[cycle.id] || { date: "", subjectId: "", endsAfterHour: "3" };
        const set = (change: Partial<typeof entry>) => setExam({ ...exam, [cycle.id]: { ...entry, ...change } });
        return (
          <div key={cycle.id} className="widget-card space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="section-title mb-0">Internal {cycle.number}, semester {cycle.semester}
                <span className="block text-xs font-normal text-muted-foreground">{cycle.from_date} to {cycle.to_date}</span>
              </h3>
              <button type="button" disabled={busy} onClick={() => remove(`/${cycle.id}`, "Delete this exam duration with its exams and coaching classes?")}
                aria-label="Delete exam duration" className="h-9 px-3 rounded-lg border text-destructive"><Trash2 className="w-4 h-4" /></button>
            </div>
            <ul className="divide-y border rounded-lg text-sm">
              {!cycle.exams.length && <li className="p-3 text-muted-foreground">No exams added yet.</li>}
              {cycle.exams.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 p-2.5">
                  <span><span className="font-semibold">{e.date}</span> · {e.subjectCode} {e.subjectName}
                    <span className="text-muted-foreground"> · hours 1 to {e.endsAfterHour}</span></span>
                  <button type="button" disabled={busy} onClick={() => remove(`/exams/${e.id}`, "Remove this exam and its coaching classes?")}
                    aria-label={`Remove exam on ${e.date}`} className="text-destructive"><Trash2 className="w-4 h-4" /></button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <label className="grid gap-1">Exam date
                <input type="date" value={entry.date} min={cycle.from_date} max={cycle.to_date} onChange={(e) => set({ date: e.target.value })} className={field} />
              </label>
              <label className="grid gap-1">Subject
                <select value={entry.subjectId} onChange={(e) => set({ subjectId: e.target.value })} className={`${field} max-w-xs`}>
                  <option value="">Choose</option>
                  {data.subjects.filter((s) => s.semester === cycle.semester).map((s) => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1">Exam ends after
                <select value={entry.endsAfterHour} onChange={(e) => set({ endsAfterHour: e.target.value })} className={field}>
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>Hour {n}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => addExam(cycle)} disabled={busy || !entry.date || !entry.subjectId} className={button}>Add exam</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
