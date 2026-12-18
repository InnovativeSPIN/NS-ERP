import { useEffect, useMemo, useState } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { addCollegeHeader } from "@/utils/collegeHeader";
import { recordDownload } from "@/utils/recordDownload";

type Klass = { id: number; name: string; section: string | null; semester: number; academicYear: string | null; department: string | null };
type Student = { id: number; regNo: string; name: string };
type Mark = { studentId: number; date: string; status: string; subjectId: number; subjectCode: string | null; subjectName: string | null };

const CODES: Record<string, string> = { present: "P", absent: "A", late: "L", od: "OD", medical_leave: "ML", duty_leave: "DL" };
const ATTENDED = new Set(["present", "late", "od", "duty_leave"]);
const LEGEND = "P Present   A Absent   L Late   OD On duty   ML Medical leave   DL Duty leave   - Not marked";
const ROMAN = ["", "I", "II", "III", "IV", "V"];
const today = () => new Date().toLocaleDateString("en-CA");
const short = (date: string) => date.split("-").reverse().slice(0, 2).join("/");
const long = (date: string) => date.split("-").reverse().join("-");

// one day can hold several hours: "P" when they all agree, otherwise "P4 A2"
const cell = (statuses?: string[]) => {
  if (!statuses?.length) return "-";
  const counts = new Map<string, number>();
  for (const s of statuses) counts.set(CODES[s] || s, (counts.get(CODES[s] || s) || 0) + 1);
  if (counts.size === 1) return [...counts.keys()][0];
  return [...counts].map(([code, n]) => `${code}${n}`).join(" ");
};

const field = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export function HodAttendanceReport({ authToken }: { authToken: string | null }) {
  const [classes, setClasses] = useState<Klass[]>([]);
  const [classId, setClassId] = useState("");
  const [kind, setKind] = useState<"overall" | "subject">("overall");
  const [subjectId, setSubjectId] = useState("");
  const [from, setFrom] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 30); return d.toLocaleDateString("en-CA"); });
  const [to, setTo] = useState(today);
  const [data, setData] = useState<{ students: Student[]; records: Mark[]; subjects?: { id: number; code: string; name: string }[] }>({ students: [], records: [] });
  const [loading, setLoading] = useState(false);

  const get = async (query: string) => {
    const res = await fetch(`/api/v1/attendance/hod/report${query}`, { headers: { Authorization: `Bearer ${authToken}` } });
    const json = await res.json();
    if (!res.ok || !json.success) throw new Error(json.message || json.error || "Could not load the report");
    return json.data;
  };

  useEffect(() => {
    if (!authToken) return;
    get("").then((d) => { setClasses(d.classes); setClassId((id) => id || String(d.classes[0]?.id || "")); })
      .catch((e) => toast.error(e.message));
  }, [authToken]);

  useEffect(() => {
    if (!authToken || !classId || !from || !to) return;
    let stale = false;
    setLoading(true);
    get(`?classId=${classId}&from=${from}&to=${to}`)
      .then((d) => { if (!stale) setData(d); })
      .catch((e) => { if (!stale) { setData({ students: [], records: [] }); toast.error(e.message); } })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [authToken, classId, from, to]);

  const subjects = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of data.subjects || []) map.set(String(s.id), [s.code, s.name].filter(Boolean).join(" - "));
    for (const r of data.records) map.set(String(r.subjectId), [r.subjectCode, r.subjectName].filter(Boolean).join(" - "));
    return [...map];
  }, [data]);
  const subject = subjects.find(([id]) => id === subjectId) || subjects[0];

  const { dates, rows } = useMemo(() => {
    const records = kind === "subject" ? data.records.filter((r) => String(r.subjectId) === subject?.[0]) : data.records;
    const dates = [...new Set(records.map((r) => r.date))].sort();
    const byStudent = new Map<number, Map<string, string[]>>();
    for (const r of records) {
      const days = byStudent.get(r.studentId) || new Map<string, string[]>();
      days.set(r.date, [...(days.get(r.date) || []), r.status]);
      byStudent.set(r.studentId, days);
    }
    const rows = !dates.length ? [] : data.students.map((s, i) => {
      const days = byStudent.get(s.id);
      const all = days ? [...days.values()].flat() : [];
      const present = all.filter((x) => ATTENDED.has(x)).length;
      const absent = all.filter((x) => x === "absent").length;
      return [String(i + 1), s.regNo, s.name, ...dates.map((d) => cell(days?.get(d))),
        String(present), String(absent), String(all.length - present - absent),
        all.length ? `${Math.round((present / all.length) * 1000) / 10}%` : "-"];
    });
    return { dates, rows };
  }, [data, kind, subject]);

  const klass = classes.find((c) => String(c.id) === classId);
  const head = ["S.No", "Reg. No.", "Student name", ...dates.map(short), "Present", "Absent", "Other", "%"];
  const subjectLabel = kind === "subject" ? subject?.[1] || "-" : "All subjects";

  const download = async () => {
    if (!klass || !rows.length) return;
    try {
      const doc = new jsPDF("landscape");
      let y = await addCollegeHeader(doc);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text(kind === "subject" ? "Subject-wise Attendance Report" : "Overall Attendance Report", doc.internal.pageSize.getWidth() / 2, y + 2, { align: "center" });
      y += 9;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      for (const line of [
        `Department: ${klass.department || "-"}     Class: ${klass.name}${klass.section ? ` (${klass.section})` : ""}`,
        `Year: ${ROMAN[Math.ceil(klass.semester / 2)] || "-"}     Semester: ${klass.semester}     Academic year: ${klass.academicYear || "-"}`,
        `Subject: ${subjectLabel}     Date: ${long(from)} to ${long(to)}`,
      ]) { doc.text(line, 14, y); y += 5; }
      autoTable(doc, {
        startY: y, head: [head], body: rows, theme: "grid",
        styles: { fontSize: 7, cellPadding: 1, halign: "center", valign: "middle" },
        headStyles: { fillColor: [81, 20, 20] },
        columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 27 }, 2: { cellWidth: 42, halign: "left" }, ...Object.fromEntries(dates.map((_, i) => [i + 3, { cellWidth: 12 }])) },
        horizontalPageBreak: true, horizontalPageBreakRepeat: [0, 1, 2],
      });
      let end = (doc as any).lastAutoTable.finalY + 6;
      if (end > doc.internal.pageSize.getHeight() - 8) { doc.addPage(); end = 15; }
      doc.setFontSize(8);
      doc.text(LEGEND, 14, end);
      const name = `attendance-${kind}-${klass.name}-${from}-to-${to}.pdf`.replace(/[^\w.-]+/g, "_");
      doc.save(name);
      recordDownload(name);
    } catch (e: any) {
      toast.error(e.message || "Could not create the PDF");
    }
  };

  return (
    <div className="widget-card space-y-4">
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6 items-end">
        <label className="text-xs font-medium space-y-1">Class
          <select className={field} value={classId} onChange={(e) => setClassId(e.target.value)}>
            {classes.map((c) => <option key={c.id} value={c.id}>Sem {c.semester} - {c.name}{c.section ? ` (${c.section})` : ""}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium space-y-1">Report
          <select className={field} value={kind} onChange={(e) => setKind(e.target.value as "overall" | "subject")}>
            <option value="overall">Overall attendance</option>
            <option value="subject">Subject-wise attendance</option>
          </select>
        </label>
        <label className="text-xs font-medium space-y-1">Subject
          <select className={field} value={subject?.[0] || ""} disabled={kind !== "subject" || !subjects.length} onChange={(e) => setSubjectId(e.target.value)}>
            {kind !== "subject" ? <option value="">All subjects</option> : subjects.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium space-y-1">From date
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-xs font-medium space-y-1">To date
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
        <Button onClick={download} disabled={loading || !rows.length}>
          <Download className="w-4 h-4 mr-2" /> Download PDF
        </Button>
      </div>
      <div className="overflow-x-auto border rounded-lg">
        <table className="w-full text-xs whitespace-nowrap">
          <thead className="bg-muted/50">
            <tr className="border-b">{head.map((h, i) => <th key={i} className="p-2 font-semibold text-center">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y">
            {loading ? <tr><td colSpan={head.length} className="p-6 text-center text-muted-foreground">Loading...</td></tr>
              : !rows.length ? <tr><td colSpan={head.length} className="p-6 text-center text-muted-foreground">No attendance was marked for this class between these dates.</td></tr>
              : rows.map((r) => <tr key={r[1]}>{r.map((v, i) => <td key={i} className={`p-2 ${i === 2 ? "text-left" : "text-center"}`}>{v}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">{LEGEND}</p>
    </div>
  );
}
