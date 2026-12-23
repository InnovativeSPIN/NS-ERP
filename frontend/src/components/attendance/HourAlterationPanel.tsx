import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/sonner";
import { ArrowLeftRight, CheckCircle2, XCircle, Send } from "lucide-react";

interface Props {
  authToken: string | null;
  currentFacultyId?: number;
}

export function HourAlterationPanel({ authToken, currentFacultyId }: Props) {
  const [date, setDate] = useState(new Date().toLocaleDateString('en-CA'));
  const [slots, setSlots] = useState<any[]>([]);
  const [substitutes, setSubstitutes] = useState<any[]>([]);
  const [selectedSlotKey, setSelectedSlotKey] = useState("");
  const [substituteId, setSubstituteId] = useState("");
  const [reason, setReason] = useState("");
  const [reasonType, setReasonType] = useState("Leave");
  const [requests, setRequests] = useState<any[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadSlotsAndSubs = async () => {
    if (!authToken || !date) return;
    try {
      const res = await fetch(`/api/v1/hour-alterations/my-slots/${date}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (json.success && json.data) {
        setSlots(json.data.slots || []);
        setSubstitutes(json.data.substitutes || []);
      }
    } catch { /* ignore */ }
  };

  const loadRequests = async () => {
    if (!authToken) return;
    try {
      const res = await fetch("/api/v1/hour-alterations", {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (json.success) setRequests(json.data || []);
    } catch { /* ignore */ }
  };

  useEffect(() => {
    loadSlotsAndSubs();
  }, [date, authToken]);

  useEffect(() => {
    loadRequests();
  }, [authToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const slot = slots.find(s => String(s.slotId) === selectedSlotKey);
    if (!slot || !substituteId || !reason.trim()) {
      toast.error("Please select an hour, substitute faculty, and reason");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hour-alterations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          classId: slot.classId,
          masterId: slot.masterId,
          subjectId: slot.subjectId,
          periodSlotId: slot.periodSlotId,
          alterationDate: date,
          substituteFacultyId: Number(substituteId),
          reason,
          reasonType,
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Request sent. The timetable changes as soon as your colleague accepts.");
        setSelectedSlotKey("");
        setSubstituteId("");
        setReason("");
        loadRequests();
      } else {
        toast.error(json.error || json.message || "Failed to submit alteration");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubstituteRespond = async (id: number, action: "accept" | "reject") => {
    const res = await fetch(`/api/v1/hour-alterations/${id}/substitute-response`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ action }),
    });
    const json = await res.json();
    if (json.success) {
      toast.success(`Alteration ${action.replace(/e?$/, 'ed')}`);
      loadRequests();
    } else {
      toast.error(json.error || json.message || "Failed to respond");
    }
  };

  return (
    <div className="space-y-6">
      <div className="widget-card space-y-4">
        <h3 className="section-title mb-0 flex items-center gap-2">
          <ArrowLeftRight className="w-5 h-5 text-primary" />
          Request Faculty Hour Alteration (Substitute Allocation)
        </h3>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="space-y-1.5">
            <Label>Alteration Date</Label>
            <Input type="date" value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Scheduled Hour</Label>
            <Select value={selectedSlotKey} onValueChange={v => { setSelectedSlotKey(v); setSubstituteId(""); }}>
              <SelectTrigger>
                <SelectValue placeholder={slots.length ? "Select hour" : "No scheduled hours"} />
              </SelectTrigger>
              <SelectContent>
                {slots.map(s => (
                  <SelectItem key={s.slotId} value={String(s.slotId)}>
                    P{s.periodLabel}: {s.subjectCode} ({s.className})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Substitute Faculty</Label>
            <Select value={substituteId} onValueChange={setSubstituteId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose substitute" />
              </SelectTrigger>
              <SelectContent>
                {substitutes.filter(f => { const slot = slots.find(s => String(s.slotId) === selectedSlotKey); return slot && (f.own || f.classes.includes(slot.classId)); }).map(f => (
                  <SelectItem key={f.faculty_id} value={String(f.faculty_id)}>
                    {f.Name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Reason Type</Label>
            <Select value={reasonType} onValueChange={setReasonType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["Leave", "On Duty", "Work"].map(type => <SelectItem key={type} value={type}>{type}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Reason</Label>
            <Textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason for hour alteration..." rows={1} />
          </div>
          <div className="md:col-span-2 lg:col-span-5 flex justify-end">
            <Button type="submit" disabled={submitting}>
              <Send className="w-4 h-4 mr-1.5" />
              Submit Hour Alteration
            </Button>
          </div>
        </form>
      </div>

      <div className="widget-card space-y-4">
        <h3 className="section-title mb-0">Hour Alteration Requests</h3>
        <div className="overflow-x-auto border rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="border-b">
                <th className="text-left p-3 font-semibold">Date & Period</th>
                <th className="text-left p-3 font-semibold">Class / Subject</th>
                <th className="text-left p-3 font-semibold">Requested By</th>
                <th className="text-left p-3 font-semibold">Substitute</th>
                <th className="text-center p-3 font-semibold">Substitute Status</th>
                <th className="text-center p-3 font-semibold">Timetable</th>
                <th className="text-right p-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {requests.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No hour alteration requests found.</td></tr>
              ) : requests.map(r => {
                const isSubstitute = currentFacultyId && Number(r.substitute_faculty_id) === Number(currentFacultyId);
                return (
                  <tr key={r.id} className="hover:bg-muted/30">
                    <td className="p-3">{r.alteration_date} (Period {r.period?.period_label || r.period_slot_id})</td>
                    <td className="p-3">{r.class?.name} — {r.subject?.subject_code}</td>
                    <td className="p-3">{r.requestingFaculty?.Name}</td>
                    <td className="p-3">{r.substituteFaculty?.Name}</td>
                    <td className="p-3 text-center capitalize font-medium">{r.substitute_status}</td>
                    <td className="p-3 text-center font-medium">{r.hod_status === "approved" ? "Updated" : r.hod_status === "rejected" || r.substitute_status === "rejected" ? "Not changed" : "Waiting"}</td>
                    <td className="p-3 text-right space-x-1">
                      {isSubstitute && r.substitute_status === "pending" && (
                        <>
                          <Button size="sm" variant="outline" className="text-success" onClick={() => handleSubstituteRespond(r.id, "accept")}>
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Accept
                          </Button>
                          <Button size="sm" variant="outline" className="text-destructive" onClick={() => handleSubstituteRespond(r.id, "reject")}>
                            <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
