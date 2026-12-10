import { api } from '@/hooks/useLiveData';
import { downloadTablePdf } from '@/utils/pdfReport';

// Each returns false when the system holds no data for the report
export const executiveReports: { name: string; desc: string; run?: () => Promise<boolean> }[] = [
  {
    name: 'Academic Performance Report',
    desc: 'All departments: strength, attendance and pass rate',
    run: async () => {
      const { departments } = (await api('/insights/reports')).data;
      if (!departments.length) return false;
      downloadTablePdf('Academic Performance Report', 'academic-performance-report.pdf', [{
        head: ['Department', 'Students', 'Faculty', 'Attendance %', 'Pass rate %'],
        rows: departments.map((d: any) => [d.dept, d.students, d.faculty, d.attendance, d.passRate]),
      }]);
      return true;
    },
  },
  {
    name: 'Student Attendance Report',
    desc: 'Every student with marked hours',
    run: async () => {
      const rows = (await api('/attendance/reports/comprehensive')).data.studentWise;
      if (!rows.length) return false;
      downloadTablePdf('Student Attendance Report', 'student-attendance-report.pdf', [{
        head: ['Register No', 'Name', 'Class', 'Hours', 'Present', 'Absent', 'Attendance %', 'Eligibility'],
        rows: rows.map((r: any) => [r.rollNumber, r.name, r.className, r.totalClasses, r.presentCount, r.absentCount, r.percentage, r.eligibility]),
      }], true);
      return true;
    },
  },
  {
    name: 'Faculty Attendance Report',
    desc: 'Current month, from staff attendance entries',
    run: async () => {
      const { month, rows } = (await api('/insights/staff-attendance')).data;
      if (!rows.length) return false;
      downloadTablePdf(`Faculty Attendance Report (${month})`, `faculty-attendance-${month}.pdf`, [{
        head: ['Faculty', 'Department', 'Days marked', 'Present', 'Absent', 'Late', 'Half day', 'Leave', 'On duty'],
        rows: rows.map((r: any) => [r.name, r.department, r.marked, r.present, r.absent, r.late, r.halfDay, r.onLeave, r.onDuty]),
      }], true);
      return true;
    },
  },
  {
    name: 'Placement Statistics Report',
    desc: 'Placement drives and the students placed in each',
    run: async () => {
      const { columns, rows } = (await api('/executive/audit/reports/preview/placement')).data;
      if (!rows.length) return false;
      downloadTablePdf('Placement Statistics Report', 'placement-statistics-report.pdf', [{ head: columns, rows }], true);
      return true;
    },
  },
  { name: 'Financial Summary Report', desc: 'Not available: the system holds no financial data' },
  { name: 'NAAC Compliance Report', desc: 'Not available: the system holds no NAAC criteria data' },
];
