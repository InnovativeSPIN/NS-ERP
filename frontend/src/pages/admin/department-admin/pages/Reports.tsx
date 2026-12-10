import { useAttendanceMinimums } from '@/hooks/useCollegeSettings';
import { downloadTablePdf } from '@/utils/pdfReport';
import { useState } from "react";
import { MainLayout } from "@/pages/admin/department-admin/components/layout/MainLayout";
import { motion } from "framer-motion";
import { Button } from "@/pages/admin/department-admin/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/pages/admin/department-admin/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/pages/admin/department-admin/components/ui/tabs";
import {
  BarChart3,
  Users,
  TrendingUp,
  Download,
  AlertTriangle,
  FileText,
  PieChart,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart as RechartsPie,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { useLiveData, downloadCsv, NO_REPORTS, type Reports as LiveReports } from '@/hooks/useLiveData';
import { useAuth } from '@/contexts/AuthContext';
import { ComprehensiveAttendanceReports } from '@/components/attendance/ComprehensiveAttendanceReports';

const GRADE_COLORS = ['#e6d5b8', '#22c55e', '#84cc16', '#eab308', '#f59e0b', '#f97316', '#fb7185', '#ef4444', '#b91c1c', '#7f1d1d'];

export default function Reports() {
  const minimums = useAttendanceMinimums();
  const { authToken } = useAuth();
  const [month, setMonth] = useState('all');
  const [report] = useLiveData<LiveReports>(`/insights/reports${month === 'all' ? '' : `?month=${month}`}`, NO_REPORTS);
  const { attendance: attendanceData, performance: performanceData, shortage: shortageStudents, summary } = report;
  const gradeDistribution = report.grades.map((g, i) => ({ ...g, color: GRADE_COLORS[i % GRADE_COLORS.length] }));
  const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <MainLayout>
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <div>
          <h1 className="page-header font-serif">Reports & Analytics</h1>
          <p className="text-muted-foreground -mt-4">
            Generate and view academic reports
          </p>
        </div>
        <Button className="w-fit" onClick={() => downloadCsv(`monthly-report-${month}.csv`, Object.entries(summary).map(([item, value]) => ({
          Item: item.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), Value: value,
        })))}>
          <FileText className="w-4 h-4 mr-2" />
          Generate Monthly Report
        </Button>
      </motion.div>

      <Tabs defaultValue="attendance" className="w-full">
        <TabsList className="mb-6">
          <TabsTrigger value="attendance" className="flex items-center gap-2">
            <Users className="w-4 h-4" />
            Attendance
          </TabsTrigger>
          <TabsTrigger value="performance" className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4" />
            Performance
          </TabsTrigger>
          <TabsTrigger value="consolidated" className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4" />
            Consolidated
          </TabsTrigger>
        </TabsList>

        <TabsContent value="attendance">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Section-wise Attendance Chart */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="widget-card"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="section-title mb-0">Section-wise Attendance</h3>
                <Select value={month} onValueChange={setMonth}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="Month" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All months</SelectItem>
                    {report.months.map((m) => <SelectItem key={m} value={m}>{monthName(m)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={attendanceData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                    }}
                  />
                  <Bar dataKey="attendance" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </motion.div>

            {/* Shortage Students */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="widget-card"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="section-title mb-0 flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-warning" />
                  Shortage Students (below {minimums.minimum}%, or {minimums.medical}% with a medical report)
                </h3>
                <Button variant="outline" size="sm" disabled={!shortageStudents.length} onClick={() => downloadCsv('shortage-students.csv', shortageStudents)}>
                  <Download className="w-4 h-4 mr-2" />
                  Export
                </Button>
              </div>
              <div className="space-y-3">
                {shortageStudents.map((student, index) => (
                  <motion.div
                    key={student.rollNo}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.2 + index * 0.1 }}
                    className="flex items-center justify-between p-3 bg-destructive/5 rounded-lg border border-destructive/20"
                  >
                    <div>
                      <p className="font-medium text-foreground">{student.name}</p>
                      <p className="text-xs text-muted-foreground">{student.rollNo}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-destructive">
                        {student.attendance}%
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {student.shortage} classes short
                      </p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </div>
          <ComprehensiveAttendanceReports authToken={authToken} />
        </TabsContent>

        <TabsContent value="performance">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Average Marks Chart */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="widget-card"
            >
              <h3 className="section-title">Average Marks by Assessment</h3>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={performanceData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                    }}
                  />
                  <Bar dataKey="avg" fill="hsl(var(--secondary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </motion.div>

            {/* Grade Distribution */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="widget-card"
            >
              <h3 className="section-title flex items-center gap-2">
                <PieChart className="w-5 h-5 text-secondary" />
                Grade Distribution
              </h3>
              <ResponsiveContainer width="100%" height={300}>
                <RechartsPie>
                  <Pie
                    data={gradeDistribution}
                    cx="50%"
                    cy="50%"
                    outerRadius={100}
                    dataKey="value"
                    label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                  >
                    {gradeDistribution.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </RechartsPie>
              </ResponsiveContainer>
            </motion.div>
          </div>
        </TabsContent>

        <TabsContent value="consolidated">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="widget-card"
          >
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="section-title mb-0">Monthly Consolidated Report</h3>
                <p className="text-sm text-muted-foreground">
                  Complete summary of all academic activities
                </p>
              </div>
              <Button onClick={() => downloadTablePdf('Monthly Consolidated Report', `consolidated-report-${month}.pdf`, [
                {
                  heading: 'Summary',
                  head: ['Item', 'Value'],
                  rows: Object.entries(summary).map(([item, value]) => [item.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), value as number]),
                },
                {
                  heading: 'Departments',
                  head: ['Department', 'Students', 'Faculty', 'Attendance %', 'Pass rate %'],
                  rows: report.departments.map((d: any) => [d.dept, d.students, d.faculty, d.attendance, d.passRate]),
                },
              ])}>
                <Download className="w-4 h-4 mr-2" />
                Download PDF
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
              <div className="p-4 bg-primary/5 rounded-lg border border-primary/20 text-center">
                <p className="text-3xl font-bold text-primary">{summary.students}</p>
                <p className="text-sm text-muted-foreground">Total Students</p>
              </div>
              <div className="p-4 bg-secondary/5 rounded-lg border border-secondary/20 text-center">
                <p className="text-3xl font-bold text-secondary">{summary.avgAttendance}%</p>
                <p className="text-sm text-muted-foreground">Avg. Attendance</p>
              </div>
              <div className="p-4 bg-success/5 rounded-lg border border-success/20 text-center">
                <p className="text-3xl font-bold text-success">{summary.avgScore}</p>
                <p className="text-sm text-muted-foreground">Avg. Score</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="p-4 bg-muted/30 rounded-lg">
                <h4 className="font-semibold text-foreground mb-2">Key Highlights</h4>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li>Total classes conducted: {summary.classesConducted}</li>
                  <li>Syllabus coverage: {summary.syllabusCoverage}% completed</li>
                  <li>Internal assessments with marks entered: {summary.internalAssessments}</li>
                  <li>Students with shortage: {summary.shortageCount} (needs attention)</li>
                  <li>Average class strength: {summary.avgClassStrength} students</li>
                </ul>
              </div>
            </div>
          </motion.div>
        </TabsContent>
      </Tabs>
    </MainLayout>
  );
}


