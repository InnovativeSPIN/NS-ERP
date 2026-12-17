import { CSV_HEADER } from "@/utils/collegeHeader";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "@/components/ui/sonner";

type Staff = { facultyId: number; name: string; code: string; weeklyAssigned: number; hoursTaken: number; coveredForOthers: number; handedOver: number; coachingHours: number };
type Transfer = {
  date: string; period: string; className: string; subjectCode: string; fromId: number; fromName: string;
  toId: number; toName: string; reason: string; reasonType: string; status: string;
};
type Coaching = {
  id: number; date: string; hour: number; className: string; subjectCode: string; facultyId: number | null; facultyName: string | null;
  subjectStaffName: string | null; note: string | null; handoverReason: string | null; cancelled: boolean; canChange: boolean;
};
type Data = { staff: Staff[]; transfers: Transfer[]; coaching: Coaching[]; colleagues: { facultyId: number; name: string }[]; isHod: boolean };

const today = () => new Date().toLocaleDateString("en-CA");
// coaching and transfers already planned are shown too
const inTwoWeeks = () => new Date(Date.now() + 14 * 86400000).toLocaleDateString("en-CA");
const csvCell = (value: unknown) => {
  const text = String(value ?? "");
  // a leading = + - @ would run as a formula in a spreadsheet
  return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

/** Hours taken and transferred: a faculty member sees their own, an HOD the department's staff. */
export function WorkloadReport({ authToken }: { authToken: string | null }) {
  const [from, setFrom] = useState(`${today().slice(0, 8)}01`);
  const [to, setTo] = useState(inTwoWeeks());
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [changed, setChanged] = useState(0);
  const [handover, setHandover] = useState<{ id: number; facultyId: string; reasonType: string; reason: string } | null>(null);

  useEffect(() => {
    if (!authToken || !from || !to) return;
    let current = true;
    fetch(`/api/v1/attendance/workload?from=${from}&to=${to}`, { headers: { Authorization: `Bearer ${authToken}` } })
      .then((res) => res.json())
      .then((json) => {
        if (!current) return;
        if (!json.success) throw new Error(json.error || json.message || "Could not load the workload");
        setData(json.data);
        setError("");
      })
      .catch((err) => { if (current) { setData(null); setError(err.message); } });
    return () => { current = false; };
  }, [authToken, from, to, changed]);

  const change = async (id: number, body: object) => {
    try {
      const response = await fetch(`/api/v1/attendance/internal-exams/coaching/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify(body),
      });
      const json = await response.json();
      if (!json.success) throw new Error(json.error || json.message || "Could not save");
      toast.success("Coaching class updated");
      setHandover(null);
      setChanged((n) => n + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    }
  };

  const download = () => {
    if (!data) return;
    const lines = [
      ["Staff", "Code", "Assigned hours per week", "Hours taken", "Covered for others", "Handed over", "Coaching hours"],
      ...data.staff.map((s) => [s.name, s.code, s.weeklyAssigned, s.hoursTaken, s.coveredForOthers, s.handedOver, s.coachingHours]),
      [],
      ["Date", "Period", "Class", "Subject", "From", "To", "Reason type", "Reason", "Status"],
      ...data.transfers.map((t) => [t.date, t.period, t.className, t.subjectCode, t.fromName, t.toName, t.reasonType, t.reason, t.status]),
      [],
      ["Coaching date", "Hour", "Class", "Subject", "Taken by", "Subject staff", "Hand-over reason", "Cancelled"],
      ...data.coaching.map((c) => [c.date, c.hour, c.className, c.subjectCode, c.facultyName, c.subjectStaffName, c.handoverReason, c.cancelled ? "Yes" : ""]),
    ];
    const url = URL.createObjectURL(new Blob(["\ufeff" + CSV_HEADER + lines.map((l) => l.map(csvCell).join(",")).join("\r\n")], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `workload_${from}_to_${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const field = "h-9 rounded-lg border border-border bg-card px-2 text-sm";
  const head = "text-left p-2.5 font-semibold";

  return (
    <div className="space-y-6">
      <div className="widget-card space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 className="section-title mb-0">Workload</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" aria-label="From date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={field} />
            <input type="date" aria-label="To date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={field} />
            <button type="button" onClick={download} disabled={!data} className={`${field} px-3 font-semibold flex items-center gap-1.5 disabled:opacity-50`}>
              <Download className="w-3.5 h-3.5" /> Download
            </button>
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="border-b">
                <th className={head}>Staff</th>
                <th className={head}>Assigned per week</th>
                <th className={head}>Hours taken</th>
                <th className={head}>Covered for others</th>
                <th className={head}>Handed over</th>
                <th className={head}>Coaching</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data?.staff.map((s) => (
                <tr key={s.facultyId}>
                  <td className="p-2.5">{s.name}<span className="text-muted-foreground"> {s.code}</span></td>
                  <td className="p-2.5">{s.weeklyAssigned}</td>
                  <td className="p-2.5">{s.hoursTaken}</td>
                  <td className="p-2.5 font-semibold">{s.coveredForOthers}</td>
                  <td className="p-2.5">{s.handedOver}</td>
                  <td className="p-2.5 font-semibold">{s.coachingHours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="widget-card space-y-4">
        <h3 className="section-title mb-0">Coaching classes</h3>
        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="border-b">
                <th className={head}>Date</th>
                <th className={head}>Class</th>
                <th className={head}>Taken by</th>
                <th className="p-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {!data?.coaching.length ? (
                <tr><td colSpan={4} className="p-6 text-center text-muted-foreground">No coaching classes in these dates.</td></tr>
              ) : data.coaching.map((c) => (
                <tr key={c.id} className={c.cancelled ? "opacity-50" : ""}>
                  <td className="p-2.5 whitespace-nowrap">{c.date}<span className="block text-muted-foreground">Hour {c.hour}</span></td>
                  <td className="p-2.5">{c.className}<span className="block text-muted-foreground">{c.subjectCode}</span></td>
                  <td className="p-2.5">
                    {c.cancelled ? "Cancelled" : c.facultyName || <span className="font-semibold text-destructive">Needs a staff member</span>}
                    <span className="block text-xs text-muted-foreground">{c.note || c.handoverReason}</span>
                  </td>
                  <td className="p-2.5">
                    {handover?.id === c.id ? (
                      <div className="flex flex-wrap justify-end gap-2">
                        <select aria-label="Staff member" value={handover.facultyId} onChange={(e) => setHandover({ ...handover, facultyId: e.target.value })} className={field}>
                          <option value="">Choose staff</option>
                          {data.colleagues.filter((s) => s.facultyId !== c.facultyId).map((s) => <option key={s.facultyId} value={s.facultyId}>{s.name}</option>)}
                        </select>
                        {!data.isHod && (
                          <>
                            <select aria-label="Reason type" value={handover.reasonType} onChange={(e) => setHandover({ ...handover, reasonType: e.target.value })} className={field}>
                              {["Leave", "On Duty", "Other"].map((type) => <option key={type}>{type}</option>)}
                            </select>
                            <input aria-label="Reason" placeholder="Reason" value={handover.reason} maxLength={200}
                              onChange={(e) => setHandover({ ...handover, reason: e.target.value })} className={field} />
                          </>
                        )}
                        <button type="button" disabled={!handover.facultyId || (!data.isHod && !handover.reason.trim())} onClick={() => change(c.id, handover)}
                          className={`${field} font-semibold disabled:opacity-50`}>Save</button>
                        <button type="button" onClick={() => setHandover(null)} className={field}>Close</button>
                      </div>
                    ) : c.canChange && (
                      <div className="flex justify-end gap-2">
                        {!c.cancelled && (
                          <button type="button" onClick={() => setHandover({ id: c.id, facultyId: "", reasonType: "Leave", reason: "" })} className={`${field} font-semibold`}>
                            {data.isHod ? "Assign" : "Hand over"}
                          </button>
                        )}
                        {data.isHod && (
                          <button type="button" onClick={() => change(c.id, { cancelled: !c.cancelled })} className={field}>{c.cancelled ? "Restore" : "Cancel"}</button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="widget-card space-y-4">
        <h3 className="section-title mb-0">Transferred hours</h3>
        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="border-b">
                <th className={head}>Date</th>
                <th className={head}>Class</th>
                <th className={head}>From</th>
                <th className={head}>Taken by</th>
                <th className={head}>Reason</th>
                <th className={head}>Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {!data?.transfers.length ? (
                <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No transferred hours in these dates.</td></tr>
              ) : data.transfers.map((t) => (
                <tr key={`${t.date}-${t.period}-${t.className}`}>
                  <td className="p-2.5 whitespace-nowrap">{t.date}<span className="block text-muted-foreground">Period {t.period}</span></td>
                  <td className="p-2.5">{t.className}<span className="block text-muted-foreground">{t.subjectCode}</span></td>
                  <td className="p-2.5">{t.fromName}</td>
                  <td className="p-2.5">{t.toName}</td>
                  <td className="p-2.5"><span className="font-semibold">{t.reasonType}</span><span className="block text-muted-foreground">{t.reason}</span></td>
                  <td className={`p-2.5 font-semibold ${t.status === "Taken" ? "text-success" : t.status === "Not entered" ? "text-destructive" : ""}`}>{t.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
