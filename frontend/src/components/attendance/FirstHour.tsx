import { useCallback, useEffect, useState } from "react";
import { Clock, RefreshCw } from "lucide-react";
import { toast } from "@/components/ui/sonner";

type Window = { applies: boolean; away: boolean; hour: number | null; state: "open" | "permission" | "closed"; deadline: string; graceEnd: string; permission: string | null };

const call = async (path: string, method = "GET", body?: object) => {
  const response = await fetch(`/api/v1/attendance${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("authToken")}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) throw new Error(result?.error || result?.message || "Something went wrong");
  return result.data;
};

const message = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong");
const hourQuery = (hour: { classId: number | string; subjectId: number | string; periodSlotId: number | string }) =>
  `classId=${hour.classId}&subjectId=${hour.subjectId}&periodSlotId=${hour.periodSlotId}`;

/** Shown to faculty above an hour: its deadline, and asking the HOD when it has passed. */
export function FirstHourNotice({ classId, subjectId, periodSlotId }: { classId: number | string; subjectId: number | string; periodSlotId: number | string }) {
  const [info, setInfo] = useState<Window | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    call(`/first-hour/window?${hourQuery({ classId, subjectId, periodSlotId })}`).then(setInfo).catch(() => setInfo(null));
  }, [classId, subjectId, periodSlotId]);

  // Re-check every half minute: the time passes and the HOD may answer
  useEffect(() => {
    setInfo(null);
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);

  if (!info?.applies) return null;

  const ask = async () => {
    setBusy(true);
    try {
      await call("/first-hour/permission", "POST", { classId, subjectId, periodSlotId, reason });
      toast.success("Request sent to your HOD");
      setReason("");
      load();
    } catch (error) {
      toast.error(message(error));
    } finally {
      setBusy(false);
    }
  };

  const text = info.away
    ? "You are on leave or marked absent for this day, so you cannot mark attendance."
    : info.state === "open"
      ? `Hour ${info.hour}: enter or change this attendance before ${info.deadline}.`
      : info.state === "closed"
        ? `Hour ${info.hour} attendance closed at ${info.graceEnd}. Ask your HOD to enter or correct it.`
        : info.permission === "approved"
          ? `Your HOD allowed it: submit before ${info.graceEnd}.`
          : info.permission === "pending"
            ? `Waiting for your HOD's permission. It must be given and used before ${info.graceEnd}.`
            : `The ${info.deadline} deadline has passed.${info.permission === "rejected" ? " Your HOD rejected the request." : ""} You need your HOD's permission (until ${info.graceEnd}).`;

  return (
    <div role="status" className={`rounded-xl border p-3 mb-6 space-y-2 ${!info.away && (info.state === "open" || info.permission === "approved") ? "bg-muted/30" : "bg-warning/10 border-warning/40"}`}>
      <p className="text-sm font-medium flex items-center gap-2"><Clock className="w-4 h-4" /> {text}</p>
      {!info.away && info.state === "permission" && (!info.permission || info.permission === "rejected") && (
        <div className="flex flex-col sm:flex-row gap-2">
          <input aria-label="Reason for the HOD" value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for the HOD" className="h-9 flex-1 rounded-lg border border-border bg-card px-3 text-sm" />
          <button type="button" onClick={ask} disabled={busy || !reason.trim()}
            className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50">
            Ask HOD permission
          </button>
        </div>
      )}
    </div>
  );
}

type Hour = {
  classId: number; className: string; subjectId: number; subjectCode: string; periodSlotId: number;
  facultyId: number; facultyName: string; markedStudents: number; permission: string | null; reason: string | null;
  hour: number; deadline: string; graceEnd: string; state: Window["state"]; away: boolean; canEnter: boolean; automatic: boolean;
};
type Pending = {
  date: string; hour: number; classId: number; className: string; subjectId: number; subjectCode: string;
  periodSlotId: number; labGroup: string; facultyId: number; facultyName: string; canEnter: boolean;
};
type Entry = { classId: number; className: string; subjectId: number; subjectCode: string; periodSlotId: number; facultyId: number; facultyName: string; date?: string };
type Today = { holiday: boolean; hours: Hour[] };
type Student = { studentId: number; rollNumber: string; name: string; status: string };

const STATUSES = ["present", "absent", "late", "od", "medical_leave", "duty_leave"];

/** Hours past their cut-off with no attendance. They leave the list only when the attendance is saved. */
function PendingList({ rows, busy, onEnter }: { rows: Pending[]; busy?: boolean; onEnter?: (row: Pending) => void }) {
  if (!rows.length) return null;
  return (
    <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 space-y-2">
      <h3 className="text-sm font-bold text-destructive">Pending attendance ({rows.length})</h3>
      <div className="max-h-64 overflow-auto">
        <table className="w-full text-xs">
          <tbody className="divide-y">
            {rows.map((row) => (
              <tr key={`${row.date}-${row.classId}-${row.periodSlotId}-${row.labGroup}`}>
                <td className="py-1.5 pr-3 whitespace-nowrap">{new Date(`${row.date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, hour {row.hour}</td>
                <td className="py-1.5 pr-3 font-semibold">{row.className}{row.labGroup && ` (batch ${row.labGroup})`}</td>
                <td className="py-1.5 pr-3">{row.subjectCode}</td>
                <td className="py-1.5 pr-3">{row.facultyName}</td>
                <td className="py-1.5 text-right">
                  {row.canEnter && onEnter && (
                    <button type="button" disabled={busy} onClick={() => onEnter(row)} className="px-2.5 h-7 rounded border bg-card font-semibold">Enter</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Faculty and class in-charges: what is still pending (the class's HOD enters it). */
export function PendingHoursNotice() {
  const [rows, setRows] = useState<Pending[]>([]);
  useEffect(() => {
    call("/pending-hours").then(setRows).catch(() => setRows([]));
  }, []);
  if (!rows.length) return null;
  return <div className="mb-6"><PendingList rows={rows.map((row) => ({ ...row, canEnter: false }))} /></div>;
}

type ExamHour = Entry & { hour: number; labGroup: string | null; marked: boolean; mine: boolean };

/** During internal exams any staff member marks a class by the day's timetable. */
export function ExamDayAttendance() {
  const [hours, setHours] = useState<ExamHour[]>([]);
  const [editing, setEditing] = useState<{ hour: ExamHour; students: Student[] } | null>(null);
  const [classId, setClassId] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    call("/exam-day-hours").then(setHours).catch(() => setHours([]));
  }, []);
  useEffect(load, [load]);
  if (!hours.length) return null;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(false);
    }
  };
  const open = (hour: ExamHour) => run(async () => {
    const students: Student[] = await call(`/first-hour/roster?${hourQuery(hour)}`);
    setEditing({ hour, students: students.map((s) => ({ ...s, status: s.status || "present" })) });
  });
  const save = () => run(async () => {
    if (!editing) return;
    const { hour, students } = editing;
    await call("", "POST", {
      classId: hour.classId, subjectId: hour.subjectId, periodSlotId: hour.periodSlotId,
      attendanceDate: new Date().toLocaleDateString("en-CA"),
      students: students.map((s) => ({ studentId: s.studentId, status: s.status })),
    });
    toast.success(`Attendance saved for ${hour.className}`);
    setEditing(null);
    load();
  });

  const classes = [...new Map(hours.map((h) => [h.classId, h.className])).entries()];
  return (
    <div className="widget-card space-y-3 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="section-title mb-0">Internal exam attendance (today)</h3>
        <select aria-label="Exam class" value={classId} onChange={(e) => { setClassId(e.target.value); setEditing(null); }}
          className="h-9 rounded-lg border border-border bg-card px-2 text-sm">
          <option value="">Choose a class</option>
          {classes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>
      {classId && (
        <ul className="divide-y border rounded-lg text-sm">
          {hours.filter((h) => h.classId === Number(classId)).map((h) => (
            <li key={`${h.periodSlotId}-${h.subjectId}-${h.labGroup}`} className="flex items-center justify-between gap-3 p-2.5">
              <span>Hour {h.hour} · {h.subjectCode}{h.labGroup && ` (batch ${h.labGroup})`}</span>
              {h.marked && !h.mine ? <span className="text-success font-semibold">Entered</span> : (
                <button type="button" disabled={busy} onClick={() => open(h)} className="px-3 h-8 rounded border font-semibold">
                  {h.marked ? "Correct" : "Mark"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <RosterEditor title={`${editing.hour.className} · hour ${editing.hour.hour} · ${editing.hour.subjectCode}`} students={editing.students}
          busy={busy} onChange={(students) => setEditing({ ...editing, students })} onCancel={() => setEditing(null)} onSave={save} />
      )}
    </div>
  );
}

function RosterEditor({ title, students, busy, onChange, onCancel, onSave }: {
  title: string; students: Student[]; busy: boolean; onChange: (students: Student[]) => void; onCancel: () => void; onSave: () => void;
}) {
  return (
    <div className="border rounded-lg p-3 space-y-3">
      <p className="text-sm font-bold">{title}</p>
      <div className="max-h-80 overflow-y-auto divide-y border rounded-lg">
        {students.map((student, index) => (
          <label key={student.studentId} className="flex items-center justify-between gap-3 p-2 text-xs">
            <span>{student.rollNumber} · {student.name}</span>
            <select value={student.status} aria-label={`Status of ${student.name}`}
              onChange={(e) => onChange(students.map((s, i) => (i === index ? { ...s, status: e.target.value } : s)))}
              className="h-8 rounded border border-border bg-card px-2">
              {STATUSES.map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}
            </select>
          </label>
        ))}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="h-9 px-4 rounded-lg border text-sm font-semibold">Cancel</button>
        <button type="button" disabled={busy} onClick={onSave} className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold">
          Save attendance
        </button>
      </div>
    </div>
  );
}

/** HOD: today's hours, who has entered them, permission requests, and entering them directly. */
export function FirstHourPanel() {
  const [today, setToday] = useState<Today | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ hour: Entry; students: Student[] } | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [hourFilter, setHourFilter] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);

  const load = useCallback(() => {
    call("/first-hour/today").then((data) => { setToday(data); setError(""); }).catch((err) => setError(message(err)));
    call("/pending-hours").then(setPending).catch(() => setPending([]));
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      load();
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(false);
    }
  };

  const decide = (hour: Hour, action: "approve" | "reject") => run(async () => {
    await call("/first-hour/permission", "PATCH", { ...hour, action });
    toast.success(action === "approve" ? `${hour.facultyName} may enter it now` : "Request rejected");
  });

  const open = (hour: Entry) => run(async () => {
    const students: Student[] = await call(`/first-hour/roster?${hourQuery(hour)}${hour.date ? `&date=${hour.date}` : ""}`);
    setEditing({ hour, students: students.map((s) => ({ ...s, status: s.status || "present" })) });
  });

  const save = () => run(async () => {
    if (!editing) return;
    const { hour, students } = editing;
    await call("", "POST", {
      classId: hour.classId, subjectId: hour.subjectId, periodSlotId: hour.periodSlotId, facultyId: hour.facultyId,
      attendanceDate: hour.date || new Date().toLocaleDateString("en-CA"),
      students: students.map((s) => ({ studentId: s.studentId, status: s.status })),
    });
    toast.success(`Attendance saved for ${hour.className}`);
    setEditing(null);
  });

  if (error) return <p role="alert" className="widget-card text-sm text-destructive">{error}</p>;
  if (!today) return <p className="widget-card text-sm text-muted-foreground">Loading…</p>;

  // waiting requests first, then by hour
  const shown = today.hours
    .filter((h) => (!hourFilter || h.hour === Number(hourFilter)) && (!onlyOpen || !h.markedStudents || h.permission === "pending"))
    .sort((a, b) => Number(b.permission === "pending") - Number(a.permission === "pending") || a.hour - b.hour || a.className.localeCompare(b.className));

  return (
    <div className="widget-card space-y-4">
      <PendingList rows={pending} busy={busy} onEnter={open} />

      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-bold">Hours today</h2>
          <p className="text-xs text-muted-foreground">
            Staff enter each hour before its deadline, then with your permission until the cut-off. After that the hour
            stays pending until the class's HOD enters it. Hours of staff who are away wait for you.
          </p>
        </div>
        <button type="button" onClick={load} className="h-9 px-3 rounded-lg border border-border text-xs font-semibold flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <select aria-label="Hour" value={hourFilter} onChange={(e) => setHourFilter(e.target.value)} className="h-9 rounded-lg border border-border bg-card px-2">
          <option value="">All hours</option>
          {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>Hour {n}</option>)}
        </select>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> Only not entered or waiting
        </label>
      </div>

      {!shown.length ? (
        <p className="text-sm text-muted-foreground py-6 text-center">{today.holiday ? "Today is a holiday." : "No hours to show."}</p>
      ) : (
        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-muted/50">
              <tr className="border-b">
                <th className="text-left p-2.5">Hour</th>
                <th className="text-left p-2.5">Class</th>
                <th className="text-left p-2.5">Subject</th>
                <th className="text-left p-2.5">Faculty</th>
                <th className="text-left p-2.5">Attendance</th>
                <th className="text-left p-2.5">Request</th>
                <th className="text-right p-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((hour) => (
                <tr key={`${hour.classId}-${hour.periodSlotId}-${hour.subjectId}-${hour.facultyId}`}>
                  <td className="p-2.5 whitespace-nowrap"><span className="font-semibold">{hour.hour}</span><span className="block text-muted-foreground">{hour.deadline} / {hour.graceEnd}</span></td>
                  <td className="p-2.5 font-semibold">{hour.className}</td>
                  <td className="p-2.5">{hour.subjectCode}</td>
                  <td className="p-2.5">{hour.facultyName}{hour.away && <span className="block font-semibold text-destructive">Away</span>}</td>
                  <td className={`p-2.5 font-semibold ${hour.markedStudents && !hour.automatic ? "text-success" : "text-destructive"}`}>
                    {hour.automatic ? `Marked absent (${hour.markedStudents})` : hour.markedStudents ? `Entered (${hour.markedStudents})` : "Not entered"}
                  </td>
                  <td className="p-2.5">
                    {hour.permission ? <span className="capitalize font-semibold">{hour.permission}</span> : "—"}
                    {hour.reason && <span className="block text-muted-foreground">{hour.reason}</span>}
                  </td>
                  <td className="p-2.5">
                    <div className="flex justify-end gap-2">
                      {!hour.away && hour.state === "permission" && hour.permission !== "approved" && (
                        <button type="button" disabled={busy} onClick={() => decide(hour, "approve")} className="px-2.5 h-7 rounded border font-semibold text-success">Allow</button>
                      )}
                      {hour.state === "permission" && hour.permission === "pending" && (
                        <button type="button" disabled={busy} onClick={() => decide(hour, "reject")} className="px-2.5 h-7 rounded border font-semibold text-destructive">Reject</button>
                      )}
                      {hour.canEnter && (
                        <button type="button" disabled={busy} onClick={() => open(hour)} className="px-2.5 h-7 rounded border font-semibold">
                          {hour.markedStudents ? "Correct" : "Enter"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <RosterEditor title={`${editing.hour.className} · ${editing.hour.subjectCode} · ${editing.hour.facultyName}`} students={editing.students}
          busy={busy} onChange={(students) => setEditing({ ...editing, students })} onCancel={() => setEditing(null)} onSave={save} />
      )}
    </div>
  );
}
