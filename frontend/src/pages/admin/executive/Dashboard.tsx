import { BranchSelect } from '@/components/BranchSelect';
import { executiveTitle } from '@/utils/executiveTitle';
import { executiveReports } from '@/utils/executiveReports';
import { academicSession } from '@/utils/academicSession';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { isViewOnly } from '@/utils/executiveTitle';
import { useToast } from '@/pages/admin/executive/components/ui/use-toast';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/pages/admin/executive/components/ui/dialog';
import {
  Users, GraduationCap, Building, ClipboardCheck, IndianRupee,
  ChevronDown, FileText, UserCheck, CalendarDays, Activity,
  Megaphone, CheckCircle2, AlertTriangle, Mail, ArrowUpRight,
  BookOpen, Bell, Calendar, LogOut, TrendingUp, TrendingDown,
  Award, BarChart2, GaugeCircle,
  Download,
  ChevronRight, Star, AlertCircle, Info,


} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell,
  LabelList, AreaChart, Area, RadarChart, Radar,
  PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';
import { AdminLayout } from '@/pages/admin/executive/components/layout/AdminLayout';
import { DailyAttendancePanel } from '@/pages/admin/executive/components/DailyAttendancePanel';
import { apiFetch } from '@/lib/apiFetch';
import { normalizeImageUrl } from '@/utils/imageUrl';

type StudentRecord = { departmentId?: number; gender?: string; year?: string | number };
type DepartmentOption = { id: number; short_name?: string; full_name?: string; name?: string };
type StaffRecord = { department_id?: number; gender?: string; designation?: string; role_id?: number };
const isTeachingStaff = (designation?: string, roleId?: number): boolean | null => { const value=String(designation||'').toLowerCase().trim(); if(roleId === 7)return true; if(!value)return null; if(/non[- ]?teaching|technical assistant|project assistant|lab assistant|technician|clerk|librarian|attender|office assistant/.test(value))return false; if(/professor|lecturer|instructor|teacher|principal|dean|hod|academic/.test(value))return true; return null; };
const studentYearOptions = ['All Years', 'I Year', 'II Year', 'III Year', 'IV Year'];
const studentYearValues: Record<string, string> = { 'I Year': '1', 'II Year': '2', 'III Year': '3', 'IV Year': '4' };

/* ??????????????????????????????????????????????
   DATA SETS
   ?????????????????????????????????????????????? */

const semesterOptions = ['Even Semester 2025', 'Odd Semester 2024', 'Even Semester 2024', 'Odd Semester 2023'];

const departmentOptions = ['All Departments', 'CSE', 'ECE', 'IT', 'AI & DS', 'EEE', 'Civil', 'Mech', 'S&H'];

const SH_DEPARTMENT = 'S&H';
const SH_DEFAULT_YEAR = 'I Year';
const SH_DEPARTMENTS_FOR_ALL_DEPT_CHART = ['CSE', 'ECE', 'IT', 'AI & DS', 'EEE', 'Civil', 'Mech'];

const yearToSemesters: Record<string, string[]> = {
  'I Year': ['1st Semester', '2nd Semester'],
  'II Year': ['3rd Semester', '4th Semester'],
  'III Year': ['5th Semester', '6th Semester'],
  'IV Year': ['7th Semester', '8th Semester'],
};

const yearOptions = ['All Years', 'I Year', 'II Year', 'III Year', 'IV Year'];

const semesterNumberToLabel = (n: number): string => {
  if (n === 1) return '1st Semester';
  if (n === 2) return '2nd Semester';
  if (n === 3) return '3rd Semester';
  if (n === 4) return '4th Semester';
  if (n === 5) return '5th Semester';
  if (n === 6) return '6th Semester';
  if (n === 7) return '7th Semester';
  if (n === 8) return '8th Semester';
  return `${n}th Semester`;
};

const labelToSemesterNumber = (label: string): number => {
  const m = label.match(/^(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
};

type AcademicRecord = { dept: string; result: number; attendance: number; year: string; semester: string };

// Filled from /executive/charts when the dashboard loads
let academicDataBySemester: Record<string, AcademicRecord[]> = {};

// icons for the activity feed, in turn
const activityStyles = [
  { icon: UserCheck, color: 'text-success bg-success/10' },
  { icon: Award, color: 'text-warning bg-warning/10' },
  { icon: Star, color: 'text-primary bg-primary/10' },
  { icon: CheckCircle2, color: 'text-secondary bg-secondary/10' },
];

const quickActions = [
  { label: 'Generate Reports', icon: FileText, color: 'text-primary', bg: 'bg-primary/10 hover:bg-primary hover:text-white', type: 'report' as const },
  { label: 'Approve Requests', icon: CheckCircle2, color: 'text-success', bg: 'bg-success/10 hover:bg-success hover:text-white', type: 'approve' as const },
  { label: 'Add Notice', icon: Megaphone, color: 'text-info', bg: 'bg-info/10 hover:bg-info hover:text-white', type: 'notice' as const },
  { label: 'View Analytics', icon: BarChart2, color: 'text-warning', bg: 'bg-warning/10 hover:bg-warning hover:text-white', type: 'analytics' as const },
];

/* ??????????????????????????????????????????????
   CUSTOM TOOLTIP
   ?????????????????????????????????????????????? */
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-card border border-border rounded-xl px-3 py-2 shadow-lg font-sans text-xs">
        <p className="font-bold text-foreground mb-1">{label}</p>
        {payload.map((p: any, i: number) => (
          <p key={i} className={`font-semibold chart-tooltip-value-${i}`}
            data-color={p.color || p.stroke}
            ref={(el) => { if (el) el.style.color = p.color || p.stroke || ''; }}>
            {p.name}: <span className="text-foreground">{p.value}{p.unit || ''}</span>
          </p>
        ))}
      </div>
    );
  }
  return null;
};

/* ??????????????????????????????????????????????
   MAIN COMPONENT
   ?????????????????????????????????????????????? */
export default function ExecutiveAdminDashboard() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const title = executiveTitle(user);
  const displayName = user?.name || title;
  const isSecretary = isViewOnly(user?.role); // secretary and Vice Principal
  const secretaryAvatar = isSecretary ? normalizeImageUrl((user as any)?.avatar || (user as any)?.profile_image_url) : null;

  /* dropdown states */
  const [selectedSemester, setSelectedSemester] = useState(semesterOptions[0]);
  const [selectedDepartment, setSelectedDepartment] = useState('All Departments');
  const [shBranch, setShBranch] = useState('all');
  const inShBranch = (s: any) => selectedDepartment !== 'S&H' || shBranch === 'all' || String(s.branch_department_id) === shBranch;
  const [selectedYear, setSelectedYear] = useState(studentYearOptions[0]);
  const [selectedStaffDepartment, setSelectedStaffDepartment] = useState('All Departments');
  const [chartView, setChartView] = useState<'result' | 'attendance'>('result');

  /* Academic Performance filters */
  const [academicDepartment, setAcademicDepartment] = useState('All Departments');
  const [academicYear, setAcademicYear] = useState('All Years');

  /* dropdown open states */
  const [semesterOpen, setSemesterOpen] = useState(false);
  const [yearOpen, setYearOpen] = useState(false);
  const [studentDepartmentOpen, setStudentDepartmentOpen] = useState(false);
  const [staffDepartmentOpen, setStaffDepartmentOpen] = useState(false);
  const [academicDeptOpen, setAcademicDeptOpen] = useState(false);
  const [academicYearOpen, setAcademicYearOpen] = useState(false);

  /* modal state */
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState('');
  const [modalBody, setModalBody] = useState<React.ReactNode>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);

  /* notification state */
  const [summary, setSummary] = useState<{ passRate: number; avgAttendance: number } | null>(null);
  const [notices, setNotices] = useState<{ id: number; title: string; message: string; priority?: string; createdAt: string }[]>([]);

  /* live clock */
  const [currentTime, setCurrentTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const [dashboardStats, setDashboardStats] = useState<any>(null);
  const [dashboardCharts, setDashboardCharts] = useState<any>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [liveActivities, setLiveActivities] = useState<any[]>([]);
  const [livePendingApprovals, setLivePendingApprovals] = useState<any[]>([]);
  const [liveApprovalsLoading, setLiveApprovalsLoading] = useState(false);
  const [liveDailyAttendancePct, setLiveDailyAttendancePct] = useState<number | null>(null);

  const fetchDashboardData = async () => {
    try {
      // Secretary Student Strength must load independently of other dashboard requests.
      if (isSecretary) {
        const studentsRaw = await apiFetch('/api/v1/students?limit=0');
        const studentsRes = await studentsRaw.json();
        if (studentsRes.success) setStudents(studentsRes.data || []);
      }

      const statsRaw = await apiFetch('/api/v1/executive/stats');
      const statsRes = await statsRaw.json();
      if (statsRes.success) setDashboardStats(statsRes.data);

      const approvalsRaw = await apiFetch('/api/v1/executive/pending-approvals');
      const approvalsRes = await approvalsRaw.json();
      if (approvalsRes.success) {
        setLivePendingApprovals(approvalsRes.data.leaveApplications || []);
      }

      const chartsRaw = await apiFetch('/api/v1/executive/charts');
      const chartsRes = await chartsRaw.json();
      if (chartsRes.success) {
        academicDataBySemester = chartsRes.data.academicDataBySemester || {};
        setDashboardCharts(chartsRes.data);
        const latest = Object.keys(academicDataBySemester)[0];
        const first = latest && academicDataBySemester[latest][0]?.semester;
        if (first) setSelectedSemester(first);
      }
      if (!isSecretary) {
        const studentsRaw = await apiFetch('/api/v1/students?limit=0');
        const studentsRes = await studentsRaw.json();
        if (studentsRes.success) setStudents(studentsRes.data || []);
      }
      const [departmentsRaw, staffRaw] = await Promise.all([
        apiFetch('/api/v1/departments'),
        apiFetch('/api/v1/faculty?limit=1000')
      ]);
      const [departmentsRes, staffRes] = await Promise.all([departmentsRaw.json(), staffRaw.json()]);
      if (departmentsRes.success) setDepartments(departmentsRes.data || []);
      if (staffRes.success) setStaff(staffRes.data || []);
      const [reportsRaw, noticesRaw] = await Promise.all([apiFetch('/api/v1/insights/reports'), apiFetch('/api/v1/announcements')]);
      const [reportsRes, noticesRes] = await Promise.all([reportsRaw.json(), noticesRaw.json()]);
      if (reportsRes.success) setSummary(reportsRes.data.summary);
      if (noticesRes.success) setNotices((noticesRes.data || []).slice(0, 5));
      const activitiesRaw = await apiFetch('/api/v1/executive/activities');
      const activitiesRes = await activitiesRaw.json();
      if (activitiesRes.success) setLiveActivities(activitiesRes.data.recentActivities || []);
    } catch (err) {
      console.error('Failed to fetch executive data', err);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  /* close dropdowns on outside click */
  useEffect(() => {
    const handler = () => { setSemesterOpen(false); setStudentDepartmentOpen(false); setStaffDepartmentOpen(false); setYearOpen(false); setAcademicDeptOpen(false); setAcademicYearOpen(false); };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  /* computed data */
  const academicData = Object.values(academicDataBySemester).flat().filter((r) => r.semester === selectedSemester);

  /* ??????????????????????????????????????????????
     ACADEMIC PERFORMANCE FILTERING
     ?????????????????????????????????????????????? */
  const academicSemesterRecords: AcademicRecord[] = Object.values(academicDataBySemester).flat();

  const availableAcademicYears = academicDepartment === SH_DEPARTMENT
    ? ['I Year']
    : yearOptions;

  useEffect(() => {
    if (academicDepartment === SH_DEPARTMENT && academicYear !== SH_DEFAULT_YEAR) {
      setAcademicYear(SH_DEFAULT_YEAR);
    }
  }, [academicDepartment]);

  const aggregateForKeys = (dept: string, sem: string): AcademicRecord | null => {
    const recs = academicSemesterRecords.filter((r) => r.dept === dept && r.semester === sem);
    if (!recs.length) return null;
    const result = Math.round(recs.reduce((s, r) => s + r.result, 0) / recs.length);
    const attendance = Math.round(recs.reduce((s, r) => s + r.attendance, 0) / recs.length);
    return { dept, year: '', semester: sem, result, attendance };
  };

  type AcademicChartRow = { label: string; result: number; attendance: number };
  const academicChartData: AcademicChartRow[] = (() => {
    if (academicDepartment === 'All Departments' && academicYear === 'All Years') {
      const deptsToShow = SH_DEPARTMENTS_FOR_ALL_DEPT_CHART;
      return deptsToShow.map((dept) => {
        const recs = academicSemesterRecords.filter((r) => r.dept === dept);
        const result = recs.length ? Math.round(recs.reduce((s, r) => s + r.result, 0) / recs.length) : 0;
        const attendance = recs.length ? Math.round(recs.reduce((s, r) => s + r.attendance, 0) / recs.length) : 0;
        return { label: dept, result, attendance };
      });
    }
    if (academicDepartment !== 'All Departments' && academicYear === 'All Years') {
      const recs = academicSemesterRecords.filter((r) => r.dept === academicDepartment);
      const result = recs.length ? Math.round(recs.reduce((s, r) => s + r.result, 0) / recs.length) : 0;
      const attendance = recs.length ? Math.round(recs.reduce((s, r) => s + r.attendance, 0) / recs.length) : 0;
      return [{ label: academicDepartment, result, attendance }];
    }
    if (academicDepartment !== 'All Departments' && academicYear !== 'All Years') {
      const semesters = yearToSemesters[academicYear] || [];
      return semesters.map((sem) => {
        const rec = aggregateForKeys(academicDepartment, sem);
        return { label: sem, result: rec?.result ?? 0, attendance: rec?.attendance ?? 0 };
      });
    }
    if (academicDepartment === 'All Departments' && academicYear !== 'All Years') {
      const semesters = yearToSemesters[academicYear] || [];
      const deptsToShow = SH_DEPARTMENTS_FOR_ALL_DEPT_CHART;
      return deptsToShow.map((dept) => {
        const recs = academicSemesterRecords.filter((r) => r.dept === dept && semesters.includes(r.semester));
        const result = recs.length ? Math.round(recs.reduce((s, r) => s + r.result, 0) / recs.length) : 0;
        const attendance = recs.length ? Math.round(recs.reduce((s, r) => s + r.attendance, 0) / recs.length) : 0;
        return { label: dept, result, attendance };
      });
    }
    return [];
  })();

  const academicChartKey: 'result' | 'attendance' = chartView;
  const academicChartXAxisKey = 'label';


  // Use real data if available from database endpoints, fallback to default mock
  const totalStudentsVal = dashboardStats?.totalStudents ?? students.length;
  const totalFacultyVal = dashboardStats?.totalFaculty ?? 0;
  const totalDeptsVal = dashboardStats?.totalDepartments ?? 0;
  const totalProgramsVal = dashboardStats?.totalPrograms ?? 0;

  const selectedDepartmentRecord = departments.find((department) => (department.short_name || department.name || department.full_name) === selectedDepartment);
  const filteredStudents = students.filter((student) => {
    const matchesDepartment = selectedDepartment === 'All Departments' || Number(student.departmentId) === selectedDepartmentRecord?.id;
    const matchesYear = selectedYear === 'All Years' || String(student.year || '').trim() === studentYearValues[selectedYear];
    return matchesDepartment && matchesYear && inShBranch(student);
  });
  const boysCount = filteredStudents.filter((student) => String(student.gender || '').toLowerCase() === 'male').length;
  const girlsCount = filteredStudents.filter((student) => String(student.gender || '').toLowerCase() === 'female').length;
  const studentStrengthData = [
    { name: 'Boys', value: boysCount, color: 'hsl(39, 50%, 78%)' },
    { name: 'Girls', value: girlsCount, color: 'hsl(0,83%,26%)' },
  ];
  const yearBreakdown = ['I Year', 'II Year', 'III Year', 'IV Year'].map((name) => {
    const yearStudents = students.filter((student) => {
      const matchesDepartment = selectedDepartment === 'All Departments' || Number(student.departmentId) === selectedDepartmentRecord?.id;
      return matchesDepartment && inShBranch(student) && String(student.year || '').trim() === studentYearValues[name];
    });
    const boys = yearStudents.filter((student) => String(student.gender || '').toLowerCase() === 'male').length;
    const girls = yearStudents.filter((student) => String(student.gender || '').toLowerCase() === 'female').length;
    return { name, boys, girls, total: yearStudents.length };
  });
  const studentDepartmentOptions = ['All Departments', ...departments.map((department) => department.short_name || department.name || department.full_name || 'Unknown Department')];
  const selectedStaffDepartmentRecord = departments.find((department) => (department.short_name || department.name || department.full_name) === selectedStaffDepartment);
  const filteredStaff = staff.filter((member) => selectedStaffDepartment === 'All Departments' || Number(member.department_id) === selectedStaffDepartmentRecord?.id);
  const maleStaffCount = filteredStaff.filter((member) => String(member.gender || '').toLowerCase() === 'male').length;
  const femaleStaffCount = filteredStaff.filter((member) => String(member.gender || '').toLowerCase() === 'female').length;
  const teachingStaffCount = filteredStaff.filter((member) => isTeachingStaff(member.designation, member.role_id) === true).length;
  const nonTeachingStaffCount = filteredStaff.filter((member) => isTeachingStaff(member.designation, member.role_id) === false).length;
  const staffDepartmentBreakdown = departments.map((department) => {
    const departmentStaff = staff.filter((member) => Number(member.department_id) === department.id);
    return { name: department.short_name || department.name || department.full_name || 'Unknown Department', male: departmentStaff.filter((member) => String(member.gender || '').toLowerCase() === 'male').length, female: departmentStaff.filter((member) => String(member.gender || '').toLowerCase() === 'female').length, teaching: departmentStaff.filter((member) => isTeachingStaff(member.designation, member.role_id) === true).length, nonTeaching: departmentStaff.filter((member) => isTeachingStaff(member.designation, member.role_id) === false).length, total: departmentStaff.length };
  });
  const pendingLeaves = livePendingApprovals.length;

  // live activity feed, shown with the icons of the design
  const recentActivities = liveActivities.map((item: any, i: number) => ({ ...activityStyles[i % activityStyles.length], ...item }));

  const openModal = (title: string, body: React.ReactNode) => {
    setModalTitle(title); setModalBody(body); setModalOpen(true);
  };

  /* stat card click: counted from the records loaded above */
  const countBy = <T,>(items: T[], name: (item: T) => string) => {
    const totals = new Map<string, number>();
    for (const item of items) totals.set(name(item), (totals.get(name(item)) || 0) + 1);
    return [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([label, value]) => ({ label, value }));
  };
  const departmentName = (id?: number) => departments.find((d) => d.id === Number(id))?.short_name || 'No department';
  const genderOf = (g?: string) => (['male', 'female'].includes(String(g || '').toLowerCase()) ? String(g).toLowerCase().replace(/^./, (c) => c.toUpperCase()) : 'Not recorded');

  const handleStatClick = (label: string) => {
    const rows = label === 'Total Students'
      ? [...countBy(students, (x) => `Year ${x.year || 'not recorded'}`), ...countBy(students, (x) => `${genderOf(x.gender)} students`).filter((r) => !r.label.startsWith('Not recorded'))]
      : label === 'Total Faculty'
        ? [...countBy(staff, (x) => x.designation || 'Designation not recorded'), ...countBy(staff, (x) => `${genderOf(x.gender)} faculty`).filter((r) => !r.label.startsWith('Not recorded'))]
        : label === 'Departments'
          ? departments.map((d) => ({ label: d.short_name || d.full_name || '', value: `${students.filter((x) => Number(x.departmentId) === d.id).length} students` }))
          : countBy(students, (x) => departmentName(x.departmentId)).map((r) => ({ label: r.label, value: `${r.value} students` }));
    openModal(label === 'Classes' ? 'Students by department' : label, (
      <div className="font-sans">
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No records yet.</p>}
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between py-2.5 border-b border-border/40 last:border-0">
            <span className="text-sm text-muted-foreground font-medium">{r.label}</span>
            <span className="text-sm font-bold text-foreground">{r.value}</span>
          </div>
        ))}
      </div>
    ));
  };

  /* faculty leave requests waiting for a decision */
  const handleApprovals = () => {
    if (isSecretary) return;
    openModal(`Leave Applications: ${pendingLeaves} pending`, (
      <div className="space-y-2 font-sans max-h-[60vh] overflow-y-auto pr-1">
        {pendingLeaves === 0 && <p className="text-sm text-muted-foreground">No faculty leave requests are waiting.</p>}
        {livePendingApprovals.map((leave: any) => (
          <div key={leave.id} className="p-3 bg-muted/30 border border-border rounded-lg flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-bold text-sm">{leave.applicant?.name} <span className="text-xs text-muted-foreground">({leave.department?.department_name})</span></p>
              <p className="text-xs text-muted-foreground">{leave.leaveType} Leave, {leave.totalDays} day(s)</p>
              <p className="text-xs text-muted-foreground truncate max-w-[220px]">Reason: {leave.reason}</p>
            </div>
            <div className="flex flex-col gap-1">
              <button disabled={liveApprovalsLoading} onClick={() => handleIndividualApproval('leave', leave.id, 'approve')} className="px-3 py-1 bg-success text-white text-xs font-bold rounded disabled:opacity-50">Approve</button>
              <button disabled={liveApprovalsLoading} onClick={() => handleIndividualApproval('leave', leave.id, 'reject')} className="px-3 py-1 bg-destructive text-white text-xs font-bold rounded disabled:opacity-50">Reject</button>
            </div>
          </div>
        ))}
      </div>
    ));
  };

  const handleIndividualApproval = async (type: string, id: number, action: 'approve' | 'reject') => {
    try {
      setLiveApprovalsLoading(true);
      const resRaw = await apiFetch(`/api/v1/executive/approve/${type}/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, remarks: `Executive ${action}d` })
      });
      const res = await resRaw.json();
      if (res.success) {
        toast({ title: 'Success', description: `Request ${action}d successfully` });
        await fetchDashboardData();
        setModalOpen(false); // close to refresh data
      }
    } catch (err) {
      toast({ title: 'Error', description: 'Failed to process request', variant: 'destructive' });
    } finally {
      setLiveApprovalsLoading(false);
    }
  };

  const handleNoticeClick = (item: (typeof notices)[number]) => {
    openModal(item.title, (
      <div className="space-y-3 font-sans">
        <p className="text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString('en-IN')}</p>
        <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-line">{item.message}</p>
      </div>
    ));
  };

  const handleActivityClick = (item: any) => {
    openModal(item.text, (
      <div className="space-y-3 font-sans">
        <p className="text-xs text-muted-foreground">{item.time}</p>
        <p className="text-sm text-foreground/80 leading-relaxed">{item.detail || 'No further details.'}</p>
      </div>
    ));
  };

  const handleReport = () => {
    openModal('Generate Reports', (
      <div className="space-y-3 font-sans">
        <p className="text-sm text-muted-foreground">Select report type to generate and download:</p>
        {executiveReports.map((r) => (
          <button key={r.name}
            disabled={!r.run}
            onClick={async () => {
              setModalOpen(false);
              try {
                if (await r.run!()) toast({ title: 'Report downloaded', description: r.name });
                else toast({ title: 'Nothing to download', description: 'There is no data for this report yet.' });
              } catch (error) {
                toast({ title: 'Download failed', description: error instanceof Error ? error.message : 'Please try again.', variant: 'destructive' });
              }
            }}
            className="w-full flex items-center justify-between p-3 rounded-xl border border-border hover:border-primary/40 hover:bg-primary/5 transition-all group text-left disabled:opacity-50 disabled:pointer-events-none"
          >
            <div>
              <p className="text-sm font-bold text-foreground">{r.name}</p>
              <p className="text-xs text-muted-foreground">{r.desc}</p>
            </div>
            <Download className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
          </button>
        ))}
      </div>
    ));
  };

  const handleQuickAction = (type: string) => {
    if (isSecretary) return;
    switch (type) {
      case 'report': handleReport(); break;
      case 'approve': handleApprovals(); break;
      case 'notice': navigate('/admin/executive/announcements'); break;
      case 'analytics': setAnalyticsOpen(true); break;
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">

        {/* ??? Welcome Header ??? */}
        <div className="widget-card !p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative overflow-hidden bg-white border border-slate-200 shadow-sm rounded-2xl">
          <div className="relative z-10">
            <h1 className="text-2xl font-bold text-black font-sans">
              {`${title}'s Dashboard`}
            </h1>
            <p className="text-black font-sans text-sm flex items-center gap-1.5 font-medium mt-1">
              Welcome, {displayName}
              <CheckCircle2 className="inline w-4 h-4 text-emerald-600" />
            </p>
            <p className="text-slate-600 font-sans text-xs mt-0.5">
              Executive Overview · {currentTime.toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </p>
          </div>

          <div className="flex items-center gap-3 relative z-10">
            {/* Profile */}
            <button onClick={() => setProfileOpen(true)}
              className="flex items-center gap-2.5 p-1 pr-3 rounded-xl bg-slate-100 border border-slate-200 hover:bg-slate-200 transition-colors h-10"
              aria-label="Profile">
              <div className={`w-8 h-8 ${isSecretary ? 'rounded-full' : 'rounded-[10px]'} bg-[#511414] flex items-center justify-center text-white font-bold text-xs`}>
                {secretaryAvatar ? <img src={secretaryAvatar} alt={displayName} className="h-full w-full object-cover" /> : displayName.split(' ').map(n => n[0]).join('').slice(0, 2)}
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-[13px] font-bold text-black font-sans leading-none">{displayName}</p>
                <p className="text-[10px] text-slate-600 font-sans mt-0.5 leading-none">{title}</p>
              </div>
            </button>
            {/* Session */}
            <div onClick={(e) => { e.stopPropagation(); setSemesterOpen(false); setYearOpen(false); }}
              className="flex items-center justify-center gap-1.5 border border-slate-300 hover:bg-slate-100 transition-colors rounded-xl px-3 h-10 bg-slate-50 text-black text-xs font-bold font-sans cursor-pointer shadow-sm">
              <Calendar className="w-4 h-4 text-slate-700" />
              <span className="hidden sm:inline">{academicSession().label}</span>
            </div>
          </div>
        </div>

        {/* ??? 4 Stat Cards ??? */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { icon: Users, iconBg: 'bg-primary/10', iconColor: 'text-primary', label: 'Total Students', value: totalStudentsVal !== undefined ? Number(totalStudentsVal).toLocaleString() : '0' },
            { icon: UserCheck, iconBg: 'bg-success/10', iconColor: 'text-success', label: 'Total Faculty', value: totalFacultyVal !== undefined ? Number(totalFacultyVal).toLocaleString() : '0' },
            { icon: Building, iconBg: 'bg-warning/10', iconColor: 'text-warning', label: 'Departments', value: totalDeptsVal !== undefined ? Number(totalDeptsVal).toLocaleString() : '0' },
            { icon: BookOpen, iconBg: 'bg-secondary/10', iconColor: 'text-secondary', label: 'Classes', value: totalProgramsVal !== undefined ? Number(totalProgramsVal).toLocaleString() : '28' },
          ].map((card) => (
            <StatCard key={card.label} {...card} onClick={() => handleStatClick(card.label)} />
          ))}
        </div>

        {/* Priority 5: Principal Daily Attendance & First-Hour Monitoring */}
        <DailyAttendancePanel onSummaryLoaded={setLiveDailyAttendancePct} />

        {/* ??? Middle Row ??? */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">

          {/* Bar Chart ? Academic Performance */}
          <div className="lg:col-span-5 widget-card flex flex-col">
            <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
              <h2 className="section-title !mb-0 flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-primary" /> Academic Performance
              </h2>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex rounded-lg border border-border overflow-hidden text-[10px] font-bold">
                  <button onClick={() => setChartView('result')}
                    className={`px-2 py-1 transition-colors ${chartView === 'result' ? 'bg-primary text-white' : 'text-muted-foreground hover:bg-muted/40'}`}>
                    Result
                  </button>
                  <button onClick={() => setChartView('attendance')}
                    className={`px-2 py-1 transition-colors ${chartView === 'attendance' ? 'bg-primary text-white' : 'text-muted-foreground hover:bg-muted/40'}`}>
                    Attendance
                  </button>
                </div>
                <Dropdown
                  label={academicDepartment}
                  options={departmentOptions}
                  open={academicDeptOpen}
                  onToggle={(e) => { e.stopPropagation(); setAcademicDeptOpen(!academicDeptOpen); setAcademicYearOpen(false); }}
                  onSelect={(v) => {
                    setAcademicDepartment(v);
                    setAcademicDeptOpen(false);
                    if (v === SH_DEPARTMENT) {
                      setAcademicYear(SH_DEFAULT_YEAR);
                    }
                  }}
                />
                <Dropdown
                  label={academicYear}
                  options={availableAcademicYears}
                  open={academicYearOpen}
                  onToggle={(e) => { e.stopPropagation(); setAcademicYearOpen(!academicYearOpen); setAcademicDeptOpen(false); }}
                  onSelect={(v) => { setAcademicYear(v); setAcademicYearOpen(false); }}
                />
                {academicYear !== 'All Years' && (
                  <span className="text-[11px] font-medium text-muted-foreground font-sans whitespace-nowrap">
                    Semester: <span className="text-foreground font-semibold">{(yearToSemesters[academicYear] || []).join(', ')}</span>
                  </span>
                )}
              </div>
            </div>
            <div className="flex-1 min-h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={academicChartData} margin={{ top: 20, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(0,0%,92%)" />
                  <XAxis dataKey={academicChartXAxisKey} axisLine={false} tickLine={false}
                    tick={{ fontSize: 10, fill: 'hsl(0,10%,45%)', fontFamily: 'Inter' }}
                    interval={0}
                    angle={0}
                    textAnchor="middle"
                    dy={8}
                    height={28}
                    padding={{ left: 12, right: 12 }} />
                  <YAxis axisLine={false} tickLine={false}
                    tick={{ fontSize: 11, fill: 'hsl(0,10%,45%)', fontFamily: 'Inter' }}
                    tickFormatter={(v) => `${v}%`} domain={[60, 100]} />
                  <Tooltip content={<CustomTooltip />} cursor={{ fill: 'hsl(210,20%,96%)' }} />
                  <Bar dataKey={academicChartKey} fill={academicChartKey === 'result' ? 'hsl(0,83%,26%)' : 'hsl(39, 50%, 78%)'}
                    radius={[5, 5, 0, 0]} barSize={Math.max(14, Math.min(36, Math.floor(360 / Math.max(academicChartData.length, 1))))} name={academicChartKey === 'result' ? 'Result %' : 'Attendance %'}>
                    <LabelList dataKey={academicChartKey} position="top" fontSize={10} fontWeight={700}
                      fill={academicChartKey === 'result' ? 'hsl(0,83%,26%)' : 'hsl(39, 50%, 78%)'}
                      formatter={(v: number) => `${v}%`} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex items-center justify-center gap-2 mt-2 font-sans">
              <div className={`w-3 h-3 rounded ${academicChartKey === 'result' ? 'bg-primary' : 'bg-secondary'}`} />
              <span className="text-xs text-muted-foreground font-medium">
                {academicChartKey === 'result' ? 'Average Pass Result (%)' : 'Average Attendance (%)'}
              </span>
            </div>
          </div>

          {/* Pending Approvals */}
          <div className="lg:col-span-3 widget-card flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h2 className="section-title !mb-0 flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-primary" /> Pending Approvals
              </h2>
              <span className="text-xs font-bold bg-destructive/10 text-destructive px-2 py-0.5 rounded-full">{pendingLeaves} Total</span>
            </div>
            <button type="button" onClick={handleApprovals} className="flex items-center justify-between rounded-xl px-3 py-2.5 hover:bg-muted/40 border border-border font-sans text-left">
              <span className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-lg flex items-center justify-center bg-destructive/10"><UserCheck className="w-3.5 h-3.5 text-destructive" /></span>
                <span className="text-[13px] font-semibold text-foreground/80">Faculty leave requests</span>
              </span>
              <span className="text-xs font-black px-2 py-0.5 rounded-full text-destructive bg-destructive/10">{pendingLeaves}</span>
            </button>
          </div>

          {/* Latest announcements */}
          <div className="lg:col-span-4 widget-card flex flex-col">
            <h2 className="section-title !mb-3 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-primary" /> Latest Announcements
            </h2>
            <div className="flex-1 space-y-0.5 font-sans">
              {notices.length === 0 && <p className="text-sm text-muted-foreground px-3">No announcements yet.</p>}
              {notices.map((a) => (
                <button type="button" key={a.id} onClick={() => handleNoticeClick(a)}
                  className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-muted/40 border border-transparent hover:border-border text-left">
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Megaphone className={`w-4 h-4 shrink-0 ${a.priority === 'high' || a.priority === 'urgent' ? 'text-destructive' : 'text-warning'}`} />
                    <span className="text-[13px] font-semibold text-foreground/80 truncate">{a.title}</span>
                  </span>
                  <span className="text-[10px] text-muted-foreground font-medium whitespace-nowrap">{new Date(a.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</span>
                </button>
              ))}
            </div>
            {!isSecretary && (
              <button type="button" onClick={() => navigate('/admin/executive/announcements')}
                className="mt-3 w-full py-2 text-xs font-bold text-secondary flex items-center gap-1 justify-center font-sans border border-border rounded-lg">
                All Announcements <ArrowUpRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* ??? Bottom Row ??? */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">

          {/* Student Strength */}
          <div className="lg:col-span-6 widget-card flex flex-col">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <h2 className="section-title !mb-0 flex items-center gap-2">
                <GaugeCircle className="w-4 h-4 text-primary" /> Student Strength
              </h2>
              <div className="flex items-center gap-2">
                <Dropdown
                  label={selectedDepartment}
                  options={studentDepartmentOptions}
                  open={studentDepartmentOpen}
                  onToggle={(e) => { e.stopPropagation(); setStudentDepartmentOpen(!studentDepartmentOpen); setSemesterOpen(false); setYearOpen(false); }}
                  onSelect={(value) => { setSelectedDepartment(value); setStudentDepartmentOpen(false); }}
                />
                {selectedDepartment === 'S&H' && <BranchSelect value={shBranch} onChange={setShBranch} />}
                <Dropdown
                  label={selectedYear}
                  options={studentYearOptions}
                  open={yearOpen}
                  onToggle={(e) => { e.stopPropagation(); setYearOpen(!yearOpen); setSemesterOpen(false); setStudentDepartmentOpen(false); }}
                  onSelect={(value) => { setSelectedYear(value); setYearOpen(false); }}
                />
              </div>
            </div>
            <div className="flex flex-col gap-4 flex-1">
              <div className="flex items-center gap-4">
                <div className="w-[130px] h-[130px] relative shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={studentStrengthData.filter((item) => item.value > 0)} cx="50%" cy="50%" innerRadius={40} outerRadius={61} paddingAngle={2} dataKey="value" stroke="none">
                        {studentStrengthData.map((item) => <Cell key={item.name} fill={item.color} />)}
                      </Pie>
                      <Tooltip content={<CustomTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-lg font-bold text-foreground font-sans">{filteredStudents.length.toLocaleString()}</span>
                    <span className="text-[10px] text-muted-foreground font-sans font-semibold">Total</span>
                  </div>
                </div>
                <div className="flex-1 grid grid-cols-2 gap-2 font-sans">
                  {studentStrengthData.map((item) => (
                    <div key={item.name} className="rounded-xl border border-border p-2.5">
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                        {item.name}
                      </div>
                      <p className="text-xl font-bold text-foreground mt-1">{item.value.toLocaleString()}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Staff Strength */}
          <div className="lg:col-span-6 widget-card flex flex-col">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <h2 className="section-title !mb-0 flex items-center gap-2"><Users className="w-4 h-4 text-primary" /> Staff Strength</h2>
              <Dropdown label={selectedStaffDepartment} options={studentDepartmentOptions} open={staffDepartmentOpen}
                onToggle={(e) => { e.stopPropagation(); setStaffDepartmentOpen(!staffDepartmentOpen); setSemesterOpen(false); setYearOpen(false); }}
                onSelect={(value) => { setSelectedStaffDepartment(value); setStaffDepartmentOpen(false); }} />
            </div>
            <div className="flex flex-col gap-4 flex-1">
              <div className="flex items-center gap-4">
                <div className="w-[130px] h-[130px] relative shrink-0">
                  <ResponsiveContainer width="100%" height="100%"><PieChart>
                    <Pie data={[{ name: 'Male', value: maleStaffCount }, { name: 'Female', value: femaleStaffCount }].filter((item) => item.value > 0)} cx="50%" cy="50%" innerRadius={40} outerRadius={61} paddingAngle={2} dataKey="value" stroke="none">
                      <Cell fill="hsl(39, 50%, 78%)" /><Cell fill="hsl(0,83%,26%)" />
                    </Pie><Tooltip content={<CustomTooltip />} />
                  </PieChart></ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"><span className="text-lg font-bold text-foreground font-sans">{filteredStaff.length.toLocaleString()}</span><span className="text-[10px] text-muted-foreground font-sans font-semibold">Total Staff</span></div>
                </div>
                <div className="flex-1 grid grid-cols-2 gap-2 font-sans">
                  {[{ name: 'Male Staff', value: maleStaffCount }, { name: 'Female Staff', value: femaleStaffCount }, { name: 'Teaching', value: teachingStaffCount }, { name: 'Non-Teaching', value: nonTeachingStaffCount }].map((item) => (
                    <div key={item.name} className="rounded-xl border border-border p-2.5"><p className="text-[11px] text-muted-foreground leading-tight">{item.name}</p><p className="text-lg font-bold text-foreground mt-1">{item.value.toLocaleString()}</p></div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ Radar Chart Row ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Quick Actions */}
          <div className="lg:col-span-12 widget-card flex flex-col">
            {!isSecretary && (<>
            <h2 className="section-title flex items-center gap-2">
              <Activity className="w-4 h-4 text-primary" /> Quick Actions
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 flex-1">
              {quickActions.map((a) => (
                <button key={a.label} onClick={() => handleQuickAction(a.type)}
                  className={`flex flex-col items-center justify-center gap-2 rounded-2xl p-4 border border-border transition-all duration-200 font-sans hover:shadow-md active:scale-[0.97] group ${a.bg}`}>
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${a.bg.includes('hover:bg-') ? '' : 'bg-muted/20'}`}>
                    <a.icon className={`w-5 h-5 ${a.color} group-hover:text-inherit transition-colors`} />
                  </div>
                  <span className={`text-[12px] font-bold text-foreground group-hover:text-inherit transition-colors`}>{a.label}</span>
                </button>
              ))}
            </div>
            </>)}

            {/* KPI Summary Strip */}
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                { label: 'Attendance today', value: liveDailyAttendancePct !== null ? `${liveDailyAttendancePct}%` : '—', icon: Users, positive: true },
                { label: 'Pass rate', value: summary ? `${summary.passRate}%` : '—', icon: GraduationCap, positive: true },
                { label: 'Pending leaves', value: String(pendingLeaves), icon: AlertCircle, positive: false },
              ].map((kpi) => (
                <button key={kpi.label}
                  onClick={() => setAnalyticsOpen(true)}
                  className="flex items-center gap-2 p-2.5 rounded-xl bg-muted/30 hover:bg-muted/50 border border-border transition-colors text-left">
                  <kpi.icon className={`w-4 h-4 shrink-0 ${kpi.positive ? 'text-success' : 'text-warning'}`} />
                  <div>
                    <p className="text-[10px] text-muted-foreground font-medium leading-tight">{kpi.label}</p>
                    <p className="text-sm font-bold text-foreground">{kpi.value}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

      </div>

      {/* ?????? Generic Detail Modal ?????? */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Info className="w-4 h-4 text-primary" /> {modalTitle}
            </DialogTitle>
            <DialogDescription className="sr-only">Details for {modalTitle}</DialogDescription>
          </DialogHeader>
          <div className="mt-2 max-h-[70vh] overflow-y-auto pr-1">{modalBody}</div>
        </DialogContent>
      </Dialog>

      {/* ?????? Analytics Modal ?????? */}
      <Dialog open={analyticsOpen} onOpenChange={setAnalyticsOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BarChart2 className="w-4 h-4 text-primary" /> Full Analytics Overview
            </DialogTitle>
            <DialogDescription className="sr-only">Detailed analytics</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Pass rate', value: summary ? `${summary.passRate}%` : '—', icon: GraduationCap },
                { label: 'Average attendance', value: summary ? `${summary.avgAttendance}%` : '—', icon: Users },
              ].map((m) => (
                <div key={m.label} className="p-3 rounded-xl border border-border bg-muted/20 flex items-center gap-3">
                  <m.icon className="w-5 h-5 text-primary" />
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">{m.label}</p>
                    <p className="text-lg font-bold text-foreground">{m.value}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="h-[180px]">
              <p className="text-xs font-bold text-muted-foreground mb-2">Dept-wise Academic Performance (Current Semester)</p>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={academicData} margin={{ top: 10, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(0,0%,92%)" />
                  <XAxis dataKey="dept" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'hsl(0,10%,45%)', fontFamily: 'Inter' }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'hsl(0,10%,45%)', fontFamily: 'Inter' }} tickFormatter={(v) => `${v}%`} domain={[60, 100]} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="result" fill="hsl(0,83%,26%)" radius={[4, 4, 0, 0]} barSize={24} name="Result %">
                    <LabelList dataKey="result" position="top" fontSize={9} fontWeight={700} fill="hsl(0,83%,26%)" formatter={(v: number) => `${v}%`} />
                  </Bar>
                  <Bar dataKey="attendance" fill="hsl(39, 50%, 78%)" radius={[4, 4, 0, 0]} barSize={24} name="Attendance %" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <button onClick={() => { setAnalyticsOpen(false); navigate('/admin/executive/academic-performance'); }}
              className="w-full py-2.5 bg-primary text-white rounded-lg text-sm font-bold hover:bg-primary/90 transition-colors">
              Open Full Analytics Dashboard ?
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ?????? Profile Modal ?????? */}
      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>My Profile</DialogTitle>
            <DialogDescription className="sr-only">{title} profile details</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4 py-4 font-sans">
            <div className="w-20 h-20 rounded-full bg-primary flex items-center justify-center text-white font-bold text-2xl shadow-lg">
              {displayName.split(' ').map(n => n[0]).join('').slice(0, 2)}
            </div>
            <div className="text-center">
              <p className="text-lg font-bold text-foreground">{displayName}</p>
              <p className="text-sm text-muted-foreground">{title}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{user?.email || '—'}</p>
            </div>
            <div className="w-full space-y-0">
              {[
                { label: 'Role', value: isSecretary ? title : `${title} (Executive Admin)` },
                { label: 'Department', value: isSecretary ? ((typeof user?.department === 'string' ? user.department : (user?.department as any)?.full_name) || '—') : 'Administration' },
                { label: 'Phone', value: (user as any)?.phone || '—' },
                { label: 'Session', value: academicSession().label },
                { label: 'Status', value: 'Active', highlight: true },
              ].map((row) => (
                <div key={row.label} className="flex justify-between py-2.5 border-b border-border/50 last:border-0 text-sm">
                  <span className="text-muted-foreground">{row.label}</span>
                  <span className={`font-semibold ${row.highlight ? 'text-success' : 'text-foreground'}`}>{row.value}</span>
                </div>
              ))}
            </div>
            <div className="w-full flex gap-2">
              <button onClick={() => { setProfileOpen(false); navigate(isSecretary ? '/admin/secretary/profile' : '/admin/executive/profile'); }}
                className="flex-1 py-2.5 rounded-lg bg-muted text-foreground font-bold text-sm hover:bg-muted/80 transition-colors">
                Edit Profile
              </button>
              <button onClick={() => { setProfileOpen(false); logout(); navigate('/login'); }}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg bg-destructive/10 text-destructive font-bold text-sm hover:bg-destructive hover:text-white transition-colors">
                <LogOut className="w-4 h-4" /> Logout
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}

/* ??????????????????????????????????????????????
   HELPER COMPONENTS
   ?????????????????????????????????????????????? */

function StatCard({
  icon: Icon, iconBg, iconColor, label, value, onClick,
}: {
  icon: React.ElementType; iconBg: string; iconColor: string;
  label: string; value: string; onClick?: () => void;
}) {
  return (
    <div onClick={onClick}
      className="widget-card p-4 flex flex-col justify-between cursor-pointer hover:ring-2 hover:ring-primary/20 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97] transition-all duration-200 group h-full min-h-[120px]">
      <div className="flex justify-between items-start mb-3">
        <div className={`w-10 h-10 rounded-xl ${iconBg} flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform`}>
          <Icon className={`w-5 h-5 ${iconColor}`} />
        </div>
      </div>
      <div>
        <p className="text-xl font-bold text-foreground leading-none">{value}</p>
        <p className="text-[11px] font-semibold text-muted-foreground mt-1.5 leading-snug">{label}</p>
      </div>
    </div>
  );
}

function Dropdown({
  label, options, open, onToggle, onSelect,
}: {
  label: string; options: string[]; open: boolean;
  onToggle: (e: React.MouseEvent) => void;
  onSelect: (v: string) => void;
}) {
  return (
    <div className="relative">
      <button onClick={onToggle}
        className="flex items-center gap-1 px-2.5 py-1.5 bg-card border border-border rounded-lg text-[11px] font-medium text-foreground cursor-pointer hover:bg-muted/40 transition-colors font-sans shrink-0">
        <span className="max-w-[100px] truncate">{label}</span>
        <ChevronDown className={`w-3 h-3 text-muted-foreground shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 bg-card border border-border rounded-xl shadow-xl z-50 min-w-[160px] py-1 overflow-hidden">
          {options.map((opt) => (
            <button key={opt} onClick={(e) => { e.stopPropagation(); onSelect(opt); }}
              className={`w-full text-left px-3 py-2 text-xs font-medium hover:bg-muted/40 transition-colors ${opt === label ? 'text-primary font-bold bg-primary/5' : 'text-foreground'}`}>
              {opt}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}






