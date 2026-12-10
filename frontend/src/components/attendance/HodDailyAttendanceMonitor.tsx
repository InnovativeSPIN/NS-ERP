import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { CheckCircle2, Clock, Bell, AlertTriangle, ShieldCheck, XCircle } from "lucide-react";

interface Props {
  authToken: string | null;
}

export function HodDailyAttendanceMonitor({ authToken }: Props) {
  const [date, setDate] = useState(new Date().toLocaleDateString('en-CA'));
  const [filter, setFilter] = useState<"all" | "pending" | "submitted" | "approved">("all");
  const [monitor, setMonitor] = useState<any>(null);
  const [corrections, setCorrections] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const loadData = async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      const [monRes, corRes] = await Promise.all([
        fetch(`/api/v1/attendance/hod/daily-monitor?date=${date}`, { headers: { Authorization: `Bearer ${authToken}` } }),
        fetch(`/api/v1/attendance/correction-requests`, { headers: { Authorization: `Bearer ${authToken}` } }),
      ]);
      const monJson = await monRes.json();
      const corJson = await corRes.json();
      if (monJson.success) setMonitor(monJson.data);
      if (corJson.success) setCorrections(corJson.data || []);
    } catch {
      toast.error("Failed to load HOD attendance monitor");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [date, authToken]);

  const handleApproveSession = async (slot: any) => {
    try {
      const res = await fetch("/api/v1/attendance/approve-session", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          classId: slot.classId,
          subjectId: slot.subjectId,
          attendanceDate: date,
          periodSlotId: slot.periodSlotId,
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Session attendance approved");
        loadData();
      } else {
        toast.error(json.message || "Failed to approve session");
      }
    } catch {
      toast.error("Error approving attendance");
    }
  };

  const handleReviewCorrection = async (id: number, action: "approve" | "reject") => {
    try {
      const res = await fetch(`/api/v1/attendance/correction-requests/${id}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ action, remarks: `Reviewed by HOD (${action}d)` }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(`Correction request ${action}d`);
        loadData();
      } else {
        toast.error(json.message || "Failed to review correction");
      }
    } catch {
      toast.error("Network error while reviewing correction");
    }
  };

  const handleNotifyPending = async () => {
    try {
      const res = await fetch("/api/v1/notifications/check-pending-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ date }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(`Sent ${json.notificationsCreated} pending-attendance alert(s) (${json.pendingCount} pending total)`);
      } else {
        toast.error("Failed to trigger notifications");
      }
    } catch {
      toast.error("Error sending pending reminders");
    }
  };

  const slots = (monitor?.slots || []).filter((s: any) => (filter === "all" ? true : s.status === filter));
  const summary = monitor?.summary || { totalScheduled: 0, marked: 0, pending: 0, approved: 0, firstHourTotal: 0, firstHourMarked: 0, firstHourPending: 0 };

  return (
    <div className="space-y-6">
      {/* Daily Monitor Header & Controls */}
      <div className="widget-card space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="section-title mb-0 flex items-center gap-2">
              <Clock className="w-5 h-5 text-primary" />
              HOD Daily Attendance & Pending Entries Monitor
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              Track scheduled hours, marked vs. pending attendance, first-hour status, and approve sessions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-40" />
            <Select value={filter} onValueChange={(v: any) => setFilter(v)}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Hours</SelectItem>
                <SelectItem value="pending">Pending Only</SelectItem>
                <SelectItem value="submitted">Submitted</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={handleNotifyPending}>
              <Bell className="w-4 h-4 mr-1.5" />
              Notify Pending Faculty
            </Button>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-center">
          <div className="p-3 rounded-lg border bg-muted/20">
            <p className="text-xl font-bold">{summary.totalScheduled}</p>
            <p className="text-xs text-muted-foreground">Scheduled Hours</p>
          </div>
          <div className="p-3 rounded-lg border bg-success/10 border-success/20">
            <p className="text-xl font-bold text-success">{summary.marked}</p>
            <p className="text-xs text-muted-foreground">Marked Hours</p>
          </div>
          <div className="p-3 rounded-lg border bg-destructive/10 border-destructive/20">
            <p className="text-xl font-bold text-destructive">{summary.pending}</p>
            <p className="text-xs text-muted-foreground">Pending Hours</p>
          </div>
          <div className="p-3 rounded-lg border bg-primary/10 border-primary/20">
            <p className="text-xl font-bold text-primary">{summary.approved}</p>
            <p className="text-xs text-muted-foreground">HOD Approved</p>
          </div>
          <div className="p-3 rounded-lg border bg-warning/10 border-warning/20">
            <p className="text-xl font-bold text-warning">{summary.firstHourMarked}/{summary.firstHourTotal}</p>
            <p className="text-xs text-muted-foreground">1st Hour Marked</p>
          </div>
        </div>

        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="border-b">
                <th className="text-left p-3 font-semibold">Class</th>
                <th className="text-left p-3 font-semibold">Period</th>
                <th className="text-left p-3 font-semibold">Subject</th>
                <th className="text-left p-3 font-semibold">Faculty</th>
                <th className="text-center p-3 font-semibold">Present / Total</th>
                <th className="text-center p-3 font-semibold">Status</th>
                <th className="text-right p-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loading ? (
                <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">Loading daily monitor...</td></tr>
              ) : slots.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No scheduled hours found for {date}.</td></tr>
              ) : slots.map((s: any) => (
                <tr key={`${s.classId}_${s.periodSlotId}_${s.subjectId}`} className="hover:bg-muted/30">
                  <td className="p-3 font-medium">{s.className}</td>
                  <td className="p-3">
                    Period {s.periodLabel}
                    {Number(s.periodSlotId) === 1 && (
                      <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-semibold">1st Hr</span>
                    )}
                  </td>
                  <td className="p-3">
                    {s.subjectCode} — {s.subjectName}
                    {s.isLabSession && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-info/10 text-info font-semibold">LAB {s.labGroup || ''}</span>}
                    {s.isAltered && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-warning/10 text-warning font-semibold">Altered</span>}
                  </td>
                  <td className="p-3 text-muted-foreground">{s.facultyName || "Unassigned"}</td>
                  <td className="p-3 text-center font-medium">
                    {s.status === "pending" ? `0 / ${s.totalStudents}` : `${s.presentCount} / ${s.markedCount}`}
                  </td>
                  <td className="p-3 text-center">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      s.status === "approved" ? "bg-success/10 text-success" :
                      s.status === "submitted" ? "bg-info/10 text-info" :
                      s.status === "correction_requested" ? "bg-warning/10 text-warning" :
                      "bg-destructive/10 text-destructive"
                    }`}>
                      {s.status.replace("_", " ")}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    {s.status !== "pending" && s.status !== "approved" && (
                      <Button size="sm" variant="outline" onClick={() => handleApproveSession(s)}>
                        <ShieldCheck className="w-3.5 h-3.5 mr-1" />
                        Approve
                      </Button>
                    )}
                    {s.status === "approved" && <span className="text-xs text-success font-medium">Verified</span>}
                    {s.status === "pending" && <span className="text-xs text-destructive font-medium">Awaiting Faculty</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Attendance Correction Approval Queue */}
      <div className="widget-card space-y-4">
        <h3 className="section-title mb-0 flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-warning" />
          Attendance Correction Requests ({corrections.filter(c => c.status === "pending").length} Pending)
        </h3>
        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="border-b">
                <th className="text-left p-3 font-semibold">Date & Period</th>
                <th className="text-left p-3 font-semibold">Class / Subject</th>
                <th className="text-left p-3 font-semibold">Faculty</th>
                <th className="text-left p-3 font-semibold">Reason & Changes</th>
                <th className="text-center p-3 font-semibold">Status</th>
                <th className="text-right p-3 font-semibold">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {corrections.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No attendance correction requests yet.</td></tr>
              ) : corrections.map((c: any) => (
                <tr key={c.id}>
                  <td className="p-3">{c.attendance_date} (P{c.periodLabel || c.period_slot_id})</td>
                  <td className="p-3">{c.class?.name} — {c.subject?.subject_code}</td>
                  <td className="p-3">{c.faculty?.Name}</td>
                  <td className="p-3 text-xs">
                    <p className="font-medium text-foreground">{c.reason}</p>
                    <p className="text-muted-foreground">{Array.isArray(c.proposed_changes) ? `${c.proposed_changes.length} student update(s)` : ""}</p>
                  </td>
                  <td className="p-3 text-center">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      c.status === "approved" ? "bg-success/10 text-success" :
                      c.status === "rejected" ? "bg-destructive/10 text-destructive" :
                      "bg-warning/10 text-warning"
                    }`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="p-3 text-right space-x-1">
                    {c.status === "pending" && (
                      <>
                        <Button size="sm" variant="outline" className="text-success" onClick={() => handleReviewCorrection(c.id, "approve")}>
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Approve
                        </Button>
                        <Button size="sm" variant="outline" className="text-destructive" onClick={() => handleReviewCorrection(c.id, "reject")}>
                          <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                        </Button>
                      </>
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
