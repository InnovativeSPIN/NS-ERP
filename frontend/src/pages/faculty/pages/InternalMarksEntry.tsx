import { useAttendanceMinimums } from '@/hooks/useCollegeSettings';
import { Fragment, useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Button } from "@/pages/faculty/components/ui/button";
import { Input } from "@/pages/faculty/components/ui/input";
import {
    ClipboardList,
    Search,
    Save,
    Download,
    Filter,
    Eye
} from "lucide-react";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/pages/faculty/components/ui/select";
import { toast } from "@/pages/faculty/hooks/use-toast";
import { ask } from '@/utils/dialog';

interface Field { key: string; label: string; to: number }
interface Sheet { n: number; label: string; fields: Field[]; attendance?: { field: string; marks: number }; separate?: boolean }
interface Row {
    id: number;
    regNo: string;
    name: string;
    attended: number;
    conducted: number;
    manualHours?: boolean;
    /** from the attendance register: shown for reference, never part of a mark */
    register?: { attended: number; conducted: number };
    hours: { attended: number | null; total: number | null; percentage: number | null };
    parts: Record<string, number>;
    earlierTotal: number | null;
    marks: { dbStatus: string };
}
type Entry = Record<string, string>;

const round = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const shown = (v: number | null | undefined) => (v === null || v === undefined ? "—" : String(v));
const validMark = (v: string) => v === "" || (/^\d{0,3}(\.\d{0,2})?$/.test(v) && Number(v) <= 100);

// the same rule as backend/utils/markSchemes.js, for the figures shown while typing (the server recalculates on save)
function preview(sheet: Sheet, row: Row, entry: Entry) {
    const attendanceMark = sheet.attendance && row.conducted
        ? round((row.attended / row.conducted) * sheet.attendance.marks) : null;
    const converted: Record<string, number | null> = {};
    let sum = 0;
    let complete = true;
    for (const f of sheet.fields) {
        const needsAttendance = sheet.attendance?.field === f.key;
        if (!entry[f.key] || (needsAttendance && attendanceMark === null)) {
            converted[f.key] = null;
            complete = false;
            continue;
        }
        const value = (Number(entry[f.key]) * f.to) / 100 + (needsAttendance ? attendanceMark! : 0);
        converted[f.key] = round(value);
        sum += value;
    }
    return { attendanceMark, converted, complete, total: complete && !sheet.separate ? round(sum) : null };
}

// project reviews are added up as they are; an exam that counts for 100 needs no second column
const isProject = (sheet: Sheet) => sheet.label === "Project reviews";
const hasConverted = (sheet: Sheet, f: Field) => !isProject(sheet) && (f.to !== 100 || sheet.attendance?.field === f.key);
const outOf = (sheet: Sheet, f: Field) => f.to + (sheet.attendance?.field === f.key ? sheet.attendance.marks : 0);

export function InternalMarksEntry() {
    const minimums = useAttendanceMinimums();
    const [assignments, setAssignments] = useState<any[]>([]);
    const [students, setStudents] = useState<Row[]>([]);
    const [sheets, setSheets] = useState<Sheet[]>([]);
    const [sheet, setSheet] = useState<Sheet | null>(null); // the loaded one
    const [regulation, setRegulation] = useState("");
    const [loadingStudents, setLoadingStudents] = useState(false);
    const [saving, setSaving] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [batchStatus, setBatchStatus] = useState<string>("draft");
    const [rejectionReason, setRejectionReason] = useState<string | null>(null);
    const [filters, setFilters] = useState({ subject: "", category: "", department: "", year: "" });
    const [entries, setEntries] = useState<Record<number, Entry>>({});
    // hours start from the attendance register; once the staff types them, theirs are saved
    const [totalHours, setTotalHours] = useState("");
    const [typedHours, setTypedHours] = useState(false);
    const fixedHours = regulation === "2025"; // always 45
    const withHours = (row: Row): Row => {
        const attended = entries[row.id]?.attended;
        if (!typedHours || !attended) return row;
        const conducted = Number(fixedHours ? 45 : totalHours) || 0;
        const percentage = conducted ? round((Number(attended) / conducted) * 100) : null;
        return { ...row, attended: Number(attended), conducted, hours: { attended: Number(attended), total: conducted, percentage } };
    };
    const hoursPayload = (id: number) => (typedHours ? { attended: entries[id]?.attended ?? "" } : {});

    const api = async (path: string, body?: unknown) => {
        const token = localStorage.getItem("authToken");
        const res = await fetch(`/api/v1/faculty/academics/${path}`, {
            method: body ? "POST" : "GET",
            headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: body ? JSON.stringify(body) : undefined,
        });
        return res.json();
    };
    const fail = (title: string, description?: string) => toast({ title, description, variant: "destructive" });

    useEffect(() => {
        api("my-subjects")
            .then((result) => result.success && setAssignments(result.data || []))
            .catch((error) => console.error("Error fetching assignments:", error));
    }, []);

    const uniqueSubjects = Array.from(
        new Map(assignments.map(a => [a.subject?.id, a.subject])).values()
    ).filter(Boolean);
    const filteredClasses = assignments
        .filter(a => String(a.subject_id) === filters.subject)
        .map(a => a.class)
        .filter(Boolean);
    const uniqueYears = Array.from(new Set(assignments.map(a => a.academic_year))).filter(Boolean);

    const assignment = assignments.find(a =>
        String(a.subject_id) === filters.subject && String(a.class_id) === filters.department
        && (!filters.year || a.academic_year === filters.year));
    const selection = {
        subjectId: Number(filters.subject),
        classId: Number(filters.department),
        semester: assignment?.semester,
        academicYear: filters.year,
        internalNumber: Number(filters.category),
    };

    // which mark sheets exist depends on the regulation and subject type of the allocation
    useEffect(() => {
        setSheets([]);
        setRegulation("");
        if (!filters.subject || !filters.department || !filters.year) return;
        let stale = false;
        api(`assessment/scheme?classId=${filters.department}&subjectId=${filters.subject}&academicYear=${filters.year}`)
            .then((result) => {
                if (stale) return;
                if (!result.success) return fail("No mark sheet", result.error);
                setSheets(result.sheets);
                setRegulation(result.regulation);
                setFilters((f) => (result.sheets.some((s: Sheet) => String(s.n) === f.category)
                    ? f : { ...f, category: String(result.sheets[0]?.n ?? "") }));
            });
        return () => { stale = true; };
    }, [filters.subject, filters.department, filters.year]);

    const handleFilterChange = (key: string, value: string) => {
        setFilters((prev) => ({ ...prev, [key]: value, ...(key === "subject" ? { department: "" } : {}) }));
        setSheet(null); // what is on screen no longer matches the filters
    };

    const handleLoadStudents = async () => {
        if (!filters.subject || !filters.category || !filters.department || !filters.year) {
            fail("Missing Filters", "Please select all filters to load students.");
            return;
        }
        if (!selection.semester) {
            fail("Error", "Could not identify semester for selection.");
            return;
        }
        try {
            setLoadingStudents(true);
            const result = await api(`assessment/students?${new URLSearchParams(Object.entries(selection).map(([k, v]) => [k, String(v)]))}`);
            if (!result.success || !result.sheet) return void fail("Error", result.error || "Failed to load students.");
            setStudents(result.data || []);
            setSheet(result.sheet);
            setBatchStatus(result.status || "draft");
            setRejectionReason(result.rejectionReason || null);
            const rows: Row[] = result.data || [];
            setTypedHours(rows.some((s) => s.manualHours));
            setTotalHours(String(Math.max(0, ...rows.map((s) => s.hours?.total || 0)) || ""));
            setEntries(Object.fromEntries(rows.map((s) => [s.id, {
                ...Object.fromEntries(result.sheet.fields.map((f: Field) => [f.key, s.parts[f.key] === undefined ? "" : String(s.parts[f.key])])),
                attended: s.hours?.attended == null ? "" : String(Math.round(s.hours.attended)),
            }])));
        } catch (error: any) {
            fail("Error", error.message || "An unexpected error occurred.");
        } finally {
            setLoadingStudents(false);
        }
    };

    const setMark = (id: number, key: string, value: string) => {
        if (validMark(value)) setEntries((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));
    };

    const columns = () => ["Roll number", "Name", ...(sheet?.fields.map((f) => f.label) || [])];

    const downloadMarksTemplate = () => {
        const cell = (v: unknown) => {
            const text = String(v ?? "");
            const guarded = /^[=+\-@]/.test(text) ? `'${text}` : text;
            return /[",\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
        };
        const rows = [columns(), ...students.map((s) => [s.regNo, s.name, ...sheet!.fields.map((f) => entries[s.id]?.[f.key])])];
        const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "internal-marks-template.csv";
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    const importMarks = async (file: File) => {
        const lines = (await file.text()).replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
        // roll numbers and marks hold no commas; only the name column may be quoted
        const table = lines.map((l) => l.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)!.map((c) => c.replace(/,$/, "").replace(/^"|"$/g, "").trim()));
        const headings = (table[0] || []).map((h) => h.toLowerCase());
        const at = columns().map((c) => headings.indexOf(c.toLowerCase()));
        const problems: string[] = [];
        if (at[0] < 0 || at.slice(2).every((i) => i < 0)) problems.push("The columns do not match this mark sheet. Use the downloaded template.");
        const next: Record<number, Entry> = {};
        if (!problems.length) table.slice(1).forEach((row, i) => {
            const roll = row[at[0]] || "";
            const student = students.find((s) => String(s.regNo).toLowerCase() === roll.toLowerCase());
            if (!student) return void problems.push(`Row ${i + 2}: roll number "${roll}" is not in this class`);
            const entry = { ...entries[student.id] };
            sheet!.fields.forEach((f, n) => {
                const value = at[n + 2] < 0 ? "" : row[at[n + 2]] || "";
                if (!validMark(value)) problems.push(`Row ${i + 2}: ${f.label} must be a number from 0 to 100`);
                else if (value) entry[f.key] = value;
            });
            next[student.id] = entry;
        });
        if (problems.length || !Object.keys(next).length) {
            fail("Nothing was filled in", problems.slice(0, 5).join("; ") || "The file has no rows.");
            return;
        }
        setEntries((prev) => ({ ...prev, ...next }));
        toast({ title: `Filled marks for ${Object.keys(next).length} students`, description: "Check the table, then press Save Draft." });
    };

    const handleSaveDraft = async () => {
        setSaving(true);
        try {
            const result = await api("assessment/marks/save", {
                ...selection,
                totalHours: Number(totalHours),
                marks: students.map((s) => {
                    const { attended: _, ...parts } = entries[s.id] || {};
                    return { studentId: s.id, parts, ...hoursPayload(s.id) };
                }),
            });
            if (!result.success) {
                fail("Error", result.error || "Failed to save draft.");
                return false;
            }
            toast({ title: "Draft Saved", description: "Internal marks draft saved successfully." });
            return true;
        } catch (error: any) {
            fail("Error", error.message || "An unexpected error occurred.");
            return false;
        } finally {
            setSaving(false);
        }
    };

    const handleSubmitBatch = async () => {
        if (students.some((s) => !preview(sheet!, withHours(s), entries[s.id] || {}).complete)) {
            fail("Incomplete Fields", sheet!.attendance && students.some((s) => !withHours(s).conducted)
                ? "Some students have no attendance recorded for this subject, so the assignment mark cannot be worked out."
                : "Please fill in every mark for all students.");
            return;
        }
        if (!await ask("Are you sure you want to submit this marks batch to the Exam Cell? Editing will be locked.")) return;

        setSubmitting(true);
        try {
            if (!await handleSaveDraft()) return;
            const cls = filteredClasses.find(c => String(c.id) === filters.department);
            const result = await api("assessment/marks/submit", {
                ...selection,
                batch: cls ? [cls.name, cls.section].filter(Boolean).join("-") : "Class Batch",
            });
            if (!result.success) return void fail("Submission Failed", result.error || "Failed to submit marks.");
            toast({ title: "Marks Submitted", description: "Marks successfully submitted to the Exam Cell for review." });
            setBatchStatus("submitted");
        } catch (error: any) {
            fail("Error", error.message || "An unexpected error occurred.");
        } finally {
            setSubmitting(false);
        }
    };

    const isReadOnly = ["submitted", "under_review", "verified", "published"].includes(batchStatus);
    const noAttendance = students.filter((s) => !withHours(s).conducted).length;
    const head = "px-2 py-3 text-center whitespace-nowrap min-w-[80px]";
    const calc = "px-2 py-3 text-center font-semibold text-blue-700 bg-blue-50/30";

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="widget-card w-full overflow-x-auto"
        >
            <h3 className="section-title flex items-center gap-2 mb-6">
                <ClipboardList className="w-5 h-5 text-primary" />
                Internal Assessment Marks Entry
            </h3>

            {/* Filters Section */}
            <div className="bg-secondary/5 border border-secondary/10 rounded-xl p-6 mb-8">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                    <div className="space-y-2">
                        <label className="text-sm font-medium text-foreground">Subject</label>
                        <Select value={filters.subject} onValueChange={(val) => handleFilterChange("subject", val)}>
                            <SelectTrigger className="bg-white">
                                <SelectValue placeholder="Select Subject" />
                            </SelectTrigger>
                            <SelectContent>
                                {uniqueSubjects.map(sub => (
                                    <SelectItem key={sub.id} value={String(sub.id)}>
                                        {sub.name} ({sub.code})
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-medium text-foreground">Mark Sheet{regulation && ` (Regulation ${regulation})`}</label>
                        <Select value={filters.category} onValueChange={(val) => handleFilterChange("category", val)}>
                            <SelectTrigger className="bg-white">
                                <SelectValue placeholder={sheets.length ? "Select Sheet" : "Select class and year first"} />
                            </SelectTrigger>
                            <SelectContent>
                                {sheets.map((s) => (
                                    <SelectItem key={s.n} value={String(s.n)}>{s.label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-medium text-foreground">Class/Section</label>
                        <Select value={filters.department} onValueChange={(val) => handleFilterChange("department", val)} disabled={!filters.subject}>
                            <SelectTrigger className="bg-white">
                                <SelectValue placeholder={filters.subject ? "Select Class" : "Select Subject First"} />
                            </SelectTrigger>
                            <SelectContent>
                                {filteredClasses.map(cls => (
                                    <SelectItem key={cls.id} value={String(cls.id)}>
                                        {[cls.name, cls.section].filter(Boolean).join(" - ")} (Sem {cls.semester})
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-medium text-foreground">Academic Year</label>
                        <Select value={filters.year} onValueChange={(val) => handleFilterChange("year", val)}>
                            <SelectTrigger className="bg-white">
                                <SelectValue placeholder="Select Year" />
                            </SelectTrigger>
                            <SelectContent>
                                {uniqueYears.map(yr => (
                                    <SelectItem key={yr} value={yr}>
                                        {yr}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <div className="flex justify-end mt-6">
                    <Button onClick={handleLoadStudents} disabled={loadingStudents} className="flex items-center gap-2">
                        <Search className="w-4 h-4" />
                        {loadingStudents ? "Loading..." : "Load Students"}
                    </Button>
                </div>
            </div>

            {/* Batch Status Alert */}
            {sheet && (
                <div className={`p-4 mb-6 rounded-xl border flex items-center justify-between ${
                    batchStatus === "published" ? "bg-green-50 border-green-200 text-green-800" :
                    batchStatus === "verified" ? "bg-amber-50 border-amber-200 text-amber-800" :
                    batchStatus === "submitted" ? "bg-blue-50 border-blue-200 text-blue-800" :
                    batchStatus === "rejected" ? "bg-red-50 border-red-200 text-red-800" :
                    "bg-amber-50 border-amber-200 text-amber-800"
                }`}>
                    <div>
                        <span className="font-semibold text-sm mr-2">Batch Status:</span>
                        <span className="uppercase text-xs font-bold px-2.5 py-1 rounded-full bg-white/80 border border-current">
                            {batchStatus}
                        </span>
                        {batchStatus === "rejected" && rejectionReason && (
                            <p className="mt-2 text-sm font-medium text-red-700">
                                <span className="font-bold">Rejection Reason:</span> {rejectionReason}
                            </p>
                        )}
                    </div>
                    {isReadOnly && (
                        <span className="text-xs font-semibold italic opacity-85">
                            Editing locked for this batch.
                        </span>
                    )}
                </div>
            )}

            {/* Students Data Grid */}
            {sheet ? (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="space-y-6"
                >
                    <div>
                        <h4 className="font-bold text-lg text-foreground">{sheet.label} · Regulation {regulation}</h4>
                        <p className="text-sm text-muted-foreground">
                            Enter every mark out of 100. Hours start from the subject's attendance and can be typed over{fixedHours && " (always out of 45)"}; the rest is calculated.
                        </p>
                        <label className="mt-2 flex items-center gap-2 text-sm font-medium">
                            Total hours taken
                            <Input inputMode="numeric" className="h-9 w-24 text-center" value={fixedHours ? "45" : totalHours} disabled={fixedHours || isReadOnly}
                                onChange={(e) => { if (/^\d{0,3}$/.test(e.target.value)) { setTotalHours(e.target.value); setTypedHours(true); } }} />
                        </label>
                        {noAttendance > 0 && (
                            <p className="text-sm font-medium text-amber-700 mt-1">
                                No attendance is recorded for {noAttendance === students.length ? "this subject yet" : `${noAttendance} students`}.
                                {sheet.attendance && " Their assignment mark cannot be worked out until it is marked."}
                            </p>
                        )}
                    </div>

                    <div className="rounded-xl border border-border overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm text-left">
                                <thead className="bg-muted text-muted-foreground font-medium">
                                    <tr>
                                        <th className="px-4 py-3 whitespace-nowrap min-w-[120px]">Reg No</th>
                                        <th className="px-4 py-3 whitespace-nowrap min-w-[150px]">Name</th>
                                        <th className={`${head} bg-muted`}>ERP attendance<br /><span className="text-[10px]">(reference only)</span></th>
                                        <th className={head}>Hours</th>
                                        <th className={head}>Att %</th>
                                        {sheet.attendance && <th className={head}>Att. mark<br /><span className="text-[10px]">({sheet.attendance.marks})</span></th>}
                                        {sheet.fields.map((f) => (
                                            <Fragment key={f.key}>
                                                <th className={head}>{f.label}<br /><span className="text-[10px]">(out of 100)</span></th>
                                                {hasConverted(sheet, f) && <th className={`${head} bg-blue-50/50`}>{sheet.separate ? "Final" : "Conv."}<br /><span className="text-[10px]">({outOf(sheet, f)})</span></th>}
                                            </Fragment>
                                        ))}
                                        {!sheet.separate && <th className={`${head} font-bold bg-green-50/50`}>Total<br /><span className="text-[10px]">(100)</span></th>}
                                        {!sheet.separate && <th className={head}>Result</th>}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border bg-card">
                                    {students.map((student) => {
                                        const entry = entries[student.id] || {};
                                        const row = withHours(student);
                                        const calculated = preview(sheet, row, entry);
                                        const total = calculated.total ?? (sheet.fields.every((f) => !entry[f.key]) ? student.earlierTotal : null);
                                        const { total: hours, percentage } = row.hours;
                                        return (
                                            <tr key={student.id} className="hover:bg-muted/30 transition-colors">
                                                <td className="px-4 py-3 font-mono text-xs font-medium">{student.regNo}</td>
                                                <td className="px-4 py-3 font-medium text-foreground">{student.name}</td>
                                                <td className="px-2 py-3 text-center whitespace-nowrap text-muted-foreground bg-muted/40">
                                                    {student.register?.conducted
                                                        ? <>{student.register.attended} / {student.register.conducted}<div className="text-[11px]">{Math.round((student.register.attended / student.register.conducted) * 10000) / 100}%</div></>
                                                        : "—"}
                                                </td>
                                                <td className="px-2 py-3 text-center whitespace-nowrap" title={`${student.attended} of ${student.conducted} hours held`}>
                                                    <span className="inline-flex items-center gap-1">
                                                        <Input inputMode="numeric" aria-label={`Hours attended, ${student.regNo}`} className="h-9 w-16 text-center p-1"
                                                            value={entry.attended ?? ""} disabled={isReadOnly}
                                                            onChange={(e) => {
                                                                const value = e.target.value;
                                                                if (!/^\d{0,3}$/.test(value)) return;
                                                                setTypedHours(true);
                                                                setEntries((prev) => ({ ...prev, [student.id]: { ...prev[student.id], attended: value } }));
                                                            }} />
                                                        / {(fixedHours ? 45 : typedHours ? totalHours : hours) || "—"}
                                                    </span>
                                                </td>
                                                <td className={`px-2 py-3 text-center font-bold ${percentage !== null && percentage < minimums.minimum ? "text-red-500" : "text-green-600"}`}>
                                                    {percentage === null ? "—" : `${percentage}%`}
                                                </td>
                                                {sheet.attendance && <td className={calc}>{shown(calculated.attendanceMark)}</td>}
                                                {sheet.fields.map((f) => (
                                                    <Fragment key={f.key}>
                                                        <td className="px-2 py-3">
                                                            <Input
                                                                inputMode="decimal"
                                                                aria-label={`${f.label}, ${student.regNo}`}
                                                                value={entry[f.key] || ""}
                                                                disabled={isReadOnly}
                                                                onChange={(e) => setMark(student.id, f.key, e.target.value)}
                                                                className="h-9 text-center p-1 min-w-[64px]"
                                                                placeholder="0"
                                                            />
                                                        </td>
                                                        {hasConverted(sheet, f) && <td className={calc}>{shown(calculated.converted[f.key])}</td>}
                                                    </Fragment>
                                                ))}
                                                {!sheet.separate && (
                                                    <td className="px-2 py-3 text-center font-black text-green-800 text-lg bg-green-50/30">{shown(total)}</td>
                                                )}
                                                {!sheet.separate && (
                                                    <td className="px-2 py-3 text-center">
                                                        {total === null ? "—" : (
                                                            <span className={`font-bold px-2 py-1 rounded text-xs ${total >= 50 ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
                                                                {total >= 50 ? "Pass" : "Fail"}
                                                            </span>
                                                        )}
                                                    </td>
                                                )}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="flex justify-end pt-4 gap-4">
                        <Button variant="outline" onClick={() => setSheet(null)}>Cancel</Button>
                        <Button variant="outline" onClick={downloadMarksTemplate}>
                            <Download className="w-4 h-4 mr-2" /> Template
                        </Button>
                        {!isReadOnly && (
                            <label className="inline-flex items-center h-10 px-4 rounded-md border border-border text-sm font-medium cursor-pointer hover:bg-muted/40">
                                Bulk upload marks
                                <input type="file" accept=".csv" className="hidden" aria-label="Marks CSV file"
                                    onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) importMarks(file); }} />
                            </label>
                        )}
                        
                        {!isReadOnly && (
                            <>
                                <Button 
                                    onClick={handleSaveDraft} 
                                    disabled={saving}
                                    variant="outline" 
                                    className="border-primary text-primary hover:bg-primary/5 min-w-[120px]"
                                >
                                    <Save className="w-4 h-4 mr-2" />
                                    {saving ? "Saving..." : "Save Draft"}
                                </Button>
                                
                                <Button 
                                    onClick={handleSubmitBatch} 
                                    disabled={submitting}
                                    className="bg-success hover:bg-success/90 text-white min-w-[150px]"
                                >
                                    <ClipboardList className="w-4 h-4 mr-2" />
                                    {submitting ? "Submitting..." : "Submit to Exam Cell"}
                                </Button>
                            </>
                        )}
                    </div>
                </motion.div>
            ) : (
                <div className="border-2 border-dashed border-border rounded-xl p-12 text-center bg-muted/20">
                    <Filter className="w-12 h-12 mx-auto text-muted-foreground mb-4 opacity-50" />
                    <p className="font-medium text-foreground mb-2">
                        No Students Loaded
                    </p>
                    <p className="text-sm text-muted-foreground">
                        Please select the filters above and click "Load Students" to start entering marks.
                    </p>
                </div>
            )}
        </motion.div>
    );
}
