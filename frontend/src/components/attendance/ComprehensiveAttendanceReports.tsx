import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { downloadCsv } from "@/hooks/useLiveData";
import { Download, BookOpen, Users, Building2, FlaskConical } from "lucide-react";

interface Props {
  authToken: string | null;
}

export function ComprehensiveAttendanceReports({ authToken }: Props) {
  const [sessionType, setSessionType] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<{ subjectWise: any[]; studentWise: any[]; classWise: any[] }>({
    subjectWise: [],
    studentWise: [],
    classWise: [],
  });

  const loadReports = async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (sessionType !== "all") params.set("sessionType", sessionType);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      const res = await fetch(`/api/v1/attendance/reports/comprehensive?${params.toString()}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await res.json();
      if (json.success && json.data) setData(json.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, [sessionType, startDate, endDate, authToken]);

  return (
    <div className="widget-card space-y-5 mt-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="section-title mb-0">Subject-wise, Laboratory, Student-wise & Class-wise Attendance Reports</h3>
          <p className="text-xs text-muted-foreground mt-1">
            Detailed present, absent, OD, and percentage breakdowns across theory and laboratory subjects.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={sessionType} onValueChange={setSessionType}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Theory & Lab</SelectItem>
              <SelectItem value="theory">Theory Only</SelectItem>
              <SelectItem value="lab">Laboratory Only</SelectItem>
            </SelectContent>
          </Select>
          <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-36" />
          <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="w-36" />
        </div>
      </div>

      <Tabs defaultValue="subject" className="w-full">
        <TabsList>
          <TabsTrigger value="subject" className="flex items-center gap-1.5">
            <BookOpen className="w-4 h-4" /> Subject & Lab Wise
          </TabsTrigger>
          <TabsTrigger value="student" className="flex items-center gap-1.5">
            <Users className="w-4 h-4" /> Student Wise
          </TabsTrigger>
          <TabsTrigger value="class" className="flex items-center gap-1.5">
            <Building2 className="w-4 h-4" /> Class Wise
          </TabsTrigger>
        </TabsList>

        <TabsContent value="subject" className="space-y-3 mt-4">
          <div className="flex justify-end">
            <Button variant="outline" size="sm" disabled={!data.subjectWise?.length} onClick={() => downloadCsv("subject-wise-attendance.csv", data.subjectWise)}>
              <Download className="w-4 h-4 mr-1.5" /> Export Subject CSV
            </Button>
          </div>
          <div className="overflow-x-auto border rounded-lg">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr className="border-b">
                  <th className="text-left p-3 font-semibold">Subject</th>
                  <th className="text-left p-3 font-semibold">Type / Batch</th>
                  <th className="text-left p-3 font-semibold">Class</th>
                  <th className="text-center p-3 font-semibold">Hours</th>
                  <th className="text-center p-3 font-semibold text-success">Present</th>
                  <th className="text-center p-3 font-semibold text-destructive">Absent</th>
                  <th className="text-center p-3 font-semibold">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {loading ? (
                  <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">Loading subject reports...</td></tr>
                ) : data.subjectWise.length === 0 ? (
                  <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No subject attendance data found.</td></tr>
                ) : data.subjectWise.map((row, idx) => (
                  <tr key={`${row.subjectId}_${row.classId}_${row.labGroup}_${idx}`} className="hover:bg-muted/30">
                    <td className="p-3 font-medium">{row.subjectCode} — {row.subjectName}</td>
                    <td className="p-3">
                      {row.isLaboratory ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-info/10 text-info text-xs font-semibold">
                          <FlaskConical className="w-3 h-3" /> Lab ({row.labGroup})
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-muted text-xs font-medium">Theory</span>
                      )}
                    </td>
                    <td className="p-3">{row.className}</td>
                    <td className="p-3 text-center">{row.sessionsConducted}</td>
                    <td className="p-3 text-center text-success font-semibold">{row.presentCount}</td>
                    <td className="p-3 text-center text-destructive font-semibold">{row.absentCount}</td>
                    <td className="p-3 text-center font-bold">{row.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="student" className="space-y-3 mt-4">
          <div className="flex justify-end">
            <Button variant="outline" size="sm" disabled={!data.studentWise?.length} onClick={() => downloadCsv("student-wise-attendance.csv", data.studentWise)}>
              <Download className="w-4 h-4 mr-1.5" /> Export Student CSV
            </Button>
          </div>
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto border rounded-lg">
            <table className="w-full text-sm">
              <thead className="bg-muted sticky top-0 z-10">
                <tr className="border-b">
                  <th className="text-left p-3 font-semibold">Roll No</th>
                  <th className="text-left p-3 font-semibold">Student</th>
                  <th className="text-left p-3 font-semibold">Class / Batch</th>
                  <th className="text-center p-3 font-semibold">Total</th>
                  <th className="text-center p-3 font-semibold text-success">Present</th>
                  <th className="text-center p-3 font-semibold text-destructive">Absent</th>
                  <th className="text-center p-3 font-semibold">Internal 1</th>
                  <th className="text-center p-3 font-semibold">Internal 2</th>
                  <th className="text-center p-3 font-semibold">Attendance %</th>
                  <th className="text-center p-3 font-semibold">Eligibility</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.studentWise.map((s) => (
                  <tr key={s.studentId} className="hover:bg-muted/30">
                    <td className="p-3 font-mono text-xs">{s.rollNumber}</td>
                    <td className="p-3 font-medium">{s.name}</td>
                    <td className="p-3 text-xs">{s.className} {s.labGroup ? `(Batch ${s.labGroup})` : ""}</td>
                    <td className="p-3 text-center">{s.totalClasses}</td>
                    <td className="p-3 text-center text-success font-semibold">{s.presentCount}</td>
                    <td className="p-3 text-center text-destructive font-semibold">{s.absentCount}</td>
                    <td className="p-3 text-center">{s.internal1 == null ? "—" : `${s.internal1}%`}</td>
                    <td className="p-3 text-center">{s.internal2 == null ? "—" : `${s.internal2}%`}</td>
                    <td className="p-3 text-center font-bold">{s.percentage}%</td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        s.eligibility === "Eligible" ? "bg-success/10 text-success" :
                        s.eligibility === "Condonation" ? "bg-warning/10 text-warning" :
                        "bg-destructive/10 text-destructive"
                      }`}>
                        {s.eligibility}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="class" className="space-y-3 mt-4">
          <div className="flex justify-end">
            <Button variant="outline" size="sm" disabled={!data.classWise?.length} onClick={() => downloadCsv("class-wise-attendance.csv", data.classWise)}>
              <Download className="w-4 h-4 mr-1.5" /> Export Class CSV
            </Button>
          </div>
          <div className="overflow-x-auto border rounded-lg">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr className="border-b">
                  <th className="text-left p-3 font-semibold">Class</th>
                  <th className="text-center p-3 font-semibold">Semester</th>
                  <th className="text-center p-3 font-semibold">Students</th>
                  <th className="text-center p-3 font-semibold">Sessions</th>
                  <th className="text-center p-3 font-semibold text-success">Present</th>
                  <th className="text-center p-3 font-semibold text-destructive">Absent</th>
                  <th className="text-center p-3 font-semibold">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.classWise.map((c) => (
                  <tr key={c.classId} className="hover:bg-muted/30">
                    <td className="p-3 font-medium">{c.className}</td>
                    <td className="p-3 text-center">Sem {c.semester}</td>
                    <td className="p-3 text-center">{c.totalStudents}</td>
                    <td className="p-3 text-center">{c.sessionsConducted}</td>
                    <td className="p-3 text-center text-success font-semibold">{c.presentCount}</td>
                    <td className="p-3 text-center text-destructive font-semibold">{c.absentCount}</td>
                    <td className="p-3 text-center font-bold">{c.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
