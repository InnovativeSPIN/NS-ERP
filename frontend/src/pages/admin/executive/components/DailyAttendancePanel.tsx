import { BranchSelect } from "@/components/BranchSelect";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { GenderAbsenceChart, GenderCounts, LeavePerson } from "./GenderAbsenceChart";
import { Calendar, CheckCircle2, Clock, AlertTriangle, Users, Building2, RefreshCw } from "lucide-react";

interface DailyAttendanceData {
  date: string;
  dayName: string;
  overview: {
    gender: GenderCounts;
    totalStrength: number;
    totalScheduledPeriods: number;
    markedPeriods: number;
    pendingPeriods: number;
    totalPresent: number;
    totalAbsent: number;
    totalNotMarked: number;
    attendancePercentage: number;
    firstHour: {
      totalClasses: number;
      markedClasses: number;
      pendingClasses: number;
      totalStrength: number;
      present: number;
      absent: number;
      percentage: number;
    };
  };
  departmentWise: any[];
  yearSectionWise: any[];
  faculty: {
    college: { gender: GenderCounts; onLeave: LeavePerson[] };
    departments: { departmentId: number; shortName: string; fullName: string; gender: GenderCounts; onLeave: LeavePerson[] }[];
  };
}

export function DailyAttendancePanel({ onSummaryLoaded }: { onSummaryLoaded?: (pct: number) => void }) {
  const [date, setDate] = useState(new Date().toLocaleDateString('en-CA'));
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [yearFilter, setYearFilter] = useState("ALL");
  const [branch, setBranch] = useState("all");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DailyAttendanceData | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/v1/executive/daily-attendance?date=${date}`);
      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
        onSummaryLoaded?.(json.data.overview.attendancePercentage);
      }
    } catch { /* ignore */ } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [date]);

  const ov = data?.overview;
  const fh = ov?.firstHour;
  const filteredSections = (data?.yearSectionWise || []).filter(r =>
    (deptFilter === "ALL" || r.department === deptFilter) &&
    (yearFilter === "ALL" || r.year === yearFilter) &&
    (deptFilter !== "S&H" || branch === "all" || String(r.branchId) === branch)
  );

  return (
    <div className="widget-card space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="section-title !mb-0 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-primary" />
            Daily Attendance & First-Hour Monitoring
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Students present (attended at least half of their marked hours), absent and not yet marked, by department, year and section.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Daily attendance date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-9 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground"
          />
          <button
            onClick={load}
            disabled={loading}
            className="h-9 px-3 rounded-lg border border-border bg-muted/30 hover:bg-muted/60 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Overview & First-Hour Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-3 rounded-xl border bg-muted/20">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase">Total Strength</p>
          <p className="text-xl font-bold mt-1">{ov?.totalStrength ?? 0}</p>
          <p className="text-[10px] text-muted-foreground">Active students</p>
        </div>
        <div className="p-3 rounded-xl border bg-success/10 border-success/20">
          <p className="text-[10px] font-semibold text-success uppercase">Daily Present</p>
          <p className="text-xl font-bold text-success mt-1">{ov?.totalPresent ?? 0}</p>
          <p className="text-[10px] text-muted-foreground">{ov?.attendancePercentage ?? 0}% of marked hours</p>
        </div>
        <div className="p-3 rounded-xl border bg-destructive/10 border-destructive/20">
          <p className="text-[10px] font-semibold text-destructive uppercase">Daily Absent</p>
          <p className="text-xl font-bold text-destructive mt-1">{ov?.totalAbsent ?? 0}</p>
          <p className="text-[10px] text-muted-foreground">{ov?.totalNotMarked ?? 0} students not marked</p>
        </div>
        <div className="p-3 rounded-xl border bg-primary/10 border-primary/20">
          <p className="text-[10px] font-semibold text-primary uppercase">Marked / Scheduled</p>
          <p className="text-xl font-bold text-primary mt-1">{ov?.markedPeriods ?? 0} / {ov?.totalScheduledPeriods ?? 0}</p>
          <p className="text-[10px] text-muted-foreground">{ov?.pendingPeriods ?? 0} pending hours</p>
        </div>
        <div className="p-3 rounded-xl border bg-warning/10 border-warning/30 col-span-2">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold text-warning uppercase flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> First-Hour (Period I) Monitor
            </p>
            <span className="text-xs font-bold text-foreground">{fh?.percentage ?? 0}%</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs">
            <span>Marked: <strong className="text-success">{fh?.markedClasses ?? 0}/{fh?.totalClasses ?? 0}</strong></span>
            <span>Pending: <strong className="text-destructive">{fh?.pendingClasses ?? 0}</strong></span>
            <span>P: <strong>{fh?.present ?? 0}</strong> / A: <strong>{fh?.absent ?? 0}</strong></span>
          </div>
        </div>
      </div>

      {data && (
        <GenderAbsenceChart date={data.date} college={data.overview.gender} departments={data.departmentWise} classes={data.yearSectionWise} />
      )}
      {data?.faculty && (
        <GenderAbsenceChart audience="faculty" date={data.date} college={data.faculty.college.gender} departments={data.faculty.departments} />
      )}

      {/* Department-Wise Summary Table */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5">
          <Building2 className="w-3.5 h-3.5 text-primary" /> Department-wise Daily Attendance ({data?.dayName || ""})
        </h3>
        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-muted/50">
              <tr className="border-b">
                <th className="text-left p-2.5 font-semibold">Department</th>
                <th className="text-center p-2.5 font-semibold">Strength</th>
                <th className="text-center p-2.5 font-semibold">Marked / Sched</th>
                <th className="text-center p-2.5 font-semibold">Pending</th>
                <th className="text-center p-2.5 font-semibold text-success">Present</th>
                <th className="text-center p-2.5 font-semibold text-destructive">Absent</th>
                <th className="text-center p-2.5 font-semibold">Not Marked</th>
                <th className="text-center p-2.5 font-semibold">Hours %</th>
                <th className="text-center p-2.5 font-semibold">1st Hour (P-I)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(data?.departmentWise || []).map((d: any) => (
                <tr key={d.departmentId} className="hover:bg-muted/30">
                  <td className="p-2.5 font-semibold">{d.shortName} <span className="text-muted-foreground font-normal">({d.fullName})</span></td>
                  <td className="p-2.5 text-center">{d.totalStrength}</td>
                  <td className="p-2.5 text-center">{d.markedPeriods} / {d.scheduledPeriods}</td>
                  <td className="p-2.5 text-center font-semibold text-warning">{d.pendingPeriods}</td>
                  <td className="p-2.5 text-center text-success font-semibold">{d.present}</td>
                  <td className="p-2.5 text-center text-destructive font-semibold">{d.absent}</td>
                  <td className="p-2.5 text-center">{d.notMarked}</td>
                  <td className="p-2.5 text-center font-bold">{d.percentage}%</td>
                  <td className="p-2.5 text-center">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      d.firstHourTotal === 0 ? "bg-muted text-muted-foreground" :
                      d.firstHourPending === 0 ? "bg-success/10 text-success" : "bg-warning/10 text-warning"
                    }`}>
                      {d.firstHourTotal === 0 ? "No Class" : `${d.firstHourMarked}/${d.firstHourTotal} (${d.firstHourPercentage}%)`}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Year & Section-Wise Breakdown */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-primary" /> Year & Section-wise Daily Breakdown
          </h3>
          <div className="flex gap-2">
            <select
              aria-label="Filter section table by department"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-8 rounded border border-border bg-card px-2 text-xs"
            >
              <option value="ALL">All Departments</option>
              {[...new Set((data?.yearSectionWise || []).map(r => r.department))].map(dep => (
                <option key={dep} value={dep}>{dep}</option>
              ))}
            </select>
            {deptFilter === "S&H" && <BranchSelect value={branch} onChange={setBranch} className="!h-8 !text-xs" />}
            <select
              aria-label="Filter section table by year"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="h-8 rounded border border-border bg-card px-2 text-xs"
            >
              <option value="ALL">All Years</option>
              {["I Year", "II Year", "III Year", "IV Year"].map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="overflow-x-auto max-h-64 overflow-y-auto border rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-muted sticky top-0 z-10">
              <tr className="border-b">
                <th className="text-left p-2.5 font-semibold">Class / Section</th>
                <th className="text-left p-2.5 font-semibold">Dept & Year</th>
                <th className="text-center p-2.5 font-semibold">Strength</th>
                <th className="text-center p-2.5 font-semibold">Marked / Pending</th>
                <th className="text-center p-2.5 font-semibold text-success">Present</th>
                <th className="text-center p-2.5 font-semibold text-destructive">Absent</th>
                <th className="text-center p-2.5 font-semibold">Not Marked</th>
                <th className="text-center p-2.5 font-semibold">Hours %</th>
                <th className="text-left p-2.5 font-semibold">First Hour (Period I)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredSections.map((r: any) => (
                <tr key={r.classId} className="hover:bg-muted/30">
                  <td className="p-2.5 font-semibold">{r.className} (Sec {r.section})</td>
                  <td className="p-2.5">{r.department} • {r.year}</td>
                  <td className="p-2.5 text-center">{r.strength}</td>
                  <td className="p-2.5 text-center">{r.markedPeriods} marked / <span className="text-warning font-semibold">{r.pendingPeriods} pending</span></td>
                  <td className="p-2.5 text-center text-success font-semibold">{r.present}</td>
                  <td className="p-2.5 text-center text-destructive font-semibold">{r.absent}</td>
                  <td className="p-2.5 text-center">{r.notMarked}</td>
                  <td className="p-2.5 text-center font-bold">{r.percentage}%</td>
                  <td className="p-2.5">
                    {r.firstHourStatus === "marked" ? (
                      <span className="inline-flex items-center gap-1 text-success font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Marked ({r.firstHourPresent}/{r.firstHourPresent + r.firstHourAbsent})
                      </span>
                    ) : r.firstHourStatus === "pending" ? (
                      <span className="inline-flex items-center gap-1 text-destructive font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" /> Pending ({r.firstHourFaculty || "Faculty"})
                      </span>
                    ) : (
                      <span className="text-muted-foreground">No 1st hour scheduled</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
