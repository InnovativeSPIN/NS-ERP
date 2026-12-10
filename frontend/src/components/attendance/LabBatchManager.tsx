import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { Users, Split, Save, Loader2 } from "lucide-react";

interface LabStudent {
  id: number;
  studentId: string;
  rollNumber: string;
  firstName: string;
  lastName: string;
  lab_group: string | null;
}

interface Props {
  classes: { id: number; name: string; section?: string }[];
  authToken: string | null;
}

export function LabBatchManager({ classes, authToken }: Props) {
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id ? String(classes[0].id) : "");
  const [students, setStudents] = useState<LabStudent[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedClassId && classes.length > 0) {
      setSelectedClassId(String(classes[0].id));
    }
  }, [classes, selectedClassId]);

  const fetchStudents = async (cid: string) => {
    if (!cid || !authToken) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/attendance/lab-batches/${cid}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (json.success) setStudents(json.data || []);
    } catch {
      toast.error("Failed to load class students");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedClassId) fetchStudents(selectedClassId);
  }, [selectedClassId, authToken]);

  const handleGroupChange = (studentId: number, grp: string) => {
    setStudents(prev => prev.map(s => (s.id === studentId ? { ...s, lab_group: grp === "NONE" ? null : grp } : s)));
  };

  const handleAutoSplit = async () => {
    if (!selectedClassId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/v1/attendance/lab-batches", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ classId: Number(selectedClassId), autoSplit: true }),
      });
      const json = await res.json();
      if (json.success) {
        setStudents(json.data || []);
        toast.success("Students split into Lab Batch A & Batch B");
      } else {
        toast.error(json.message || "Failed to split batches");
      }
    } catch {
      toast.error("Network error while splitting batches");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!selectedClassId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/v1/attendance/lab-batches", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          classId: Number(selectedClassId),
          allocations: students.map(s => ({ studentId: s.id, lab_group: s.lab_group })),
        }),
      });
      const json = await res.json();
      if (json.success) {
        setStudents(json.data || []);
        toast.success("Lab batch allocations saved");
      } else {
        toast.error(json.message || "Failed to save batches");
      }
    } catch {
      toast.error("Network error while saving batches");
    } finally {
      setSaving(false);
    }
  };

  const batchCounts = {
    A: students.filter(s => s.lab_group === "A").length,
    B: students.filter(s => s.lab_group === "B").length,
    C: students.filter(s => s.lab_group === "C").length,
    D: students.filter(s => s.lab_group === "D").length,
  };

  return (
    <div className="widget-card space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="section-title mb-0 flex items-center gap-2">
            <Users className="w-5 h-5 text-primary" />
            Laboratory Batch-wise Student Allocation
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            Assign students to Batch A / B / C / D for consecutive laboratory attendance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={selectedClassId} onValueChange={setSelectedClassId}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Select class" />
            </SelectTrigger>
            <SelectContent>
              {classes.map(c => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.name} {c.section ? `(${c.section})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={handleAutoSplit} disabled={saving || !students.length}>
            <Split className="w-4 h-4 mr-1.5" />
            Auto-Split A/B
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving || !students.length}>
            {saving ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Save className="w-4 h-4 mr-1.5" />}
            Save Batches
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        {(["A", "B", "C", "D"] as const).map(grp => (
          <div key={grp} className="p-3 rounded-lg border bg-muted/30 flex items-center justify-between">
            <span className="font-semibold">Batch {grp}</span>
            <span className="font-bold text-primary">{batchCounts[grp]} students</span>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="py-8 text-center text-sm text-muted-foreground">Loading students...</div>
      ) : (
        <div className="overflow-x-auto max-h-[380px] overflow-y-auto border rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-muted sticky top-0 z-10">
              <tr className="border-b">
                <th className="text-left p-3 font-semibold">Roll No</th>
                <th className="text-left p-3 font-semibold">Student Name</th>
                <th className="text-left p-3 font-semibold">Lab Batch</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {students.map(s => (
                <tr key={s.id} className="hover:bg-muted/30">
                  <td className="p-3 font-mono text-xs">{s.rollNumber}</td>
                  <td className="p-3 font-medium">{s.firstName} {s.lastName}</td>
                  <td className="p-3">
                    <Select value={s.lab_group || "NONE"} onValueChange={(v) => handleGroupChange(s.id, v)}>
                      <SelectTrigger className="w-36 h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="A">Batch A</SelectItem>
                        <SelectItem value="B">Batch B</SelectItem>
                        <SelectItem value="C">Batch C</SelectItem>
                        <SelectItem value="D">Batch D</SelectItem>
                        <SelectItem value="NONE">Unassigned</SelectItem>
                      </SelectContent>
                    </Select>
                  </td>
                </tr>
              ))}
              {students.length === 0 && (
                <tr>
                  <td colSpan={3} className="p-6 text-center text-muted-foreground">No active students in this class.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
