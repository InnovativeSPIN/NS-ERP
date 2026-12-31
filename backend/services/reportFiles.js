// CSV reports the server can build on its own (for scheduled and on-demand copies)
import fs from 'fs';
import path from 'path';
import { sequelize } from '../models/index.js';
import { toCsv } from '../utils/csv.js';
import { BACKUP_DIR } from './backup.js';

export const REPORT_DIR = path.join(BACKUP_DIR, 'reports'); // inside db_backup, which git ignores
const PRESENT = "('present','late','od','duty_leave')";

export const REPORTS = {
  'academic-performance': {
    name: 'Academic Performance', about: 'Each department: students, faculty, attendance and pass rate',
    columns: ['Department', 'Students', 'Faculty', 'Attendance %', 'Pass rate %'],
    sql: `SELECT d.short_name,
        (SELECT COUNT(*) FROM student_profile s WHERE s.departmentId = d.id),
        (SELECT COUNT(*) FROM faculty_profiles f WHERE f.department_id = d.id AND f.status <> 'retired'),
        (SELECT ROUND(100 * SUM(a.status IN ${PRESENT}) / COUNT(*), 1) FROM student_attendance a JOIN classes c ON c.id = a.class_id WHERE c.department_id = d.id AND a.semester >= COALESCE(c.semester, a.semester)),
        (SELECT ROUND(100 * SUM(m.status = 'pass') / COUNT(*), 1) FROM student_marks m JOIN student_profile s ON s.id = m.studentId WHERE s.departmentId = d.id)
      FROM departments d ORDER BY d.id`,
  },
  'student-attendance': {
    name: 'Student Attendance', about: 'Every student with marked hours',
    columns: ['Register No', 'Name', 'Class', 'Hours', 'Present', 'Attendance %'],
    sql: `SELECT s.rollNumber, CONCAT(s.firstName, ' ', s.lastName), c.name, COUNT(*), SUM(a.status IN ${PRESENT}), ROUND(100 * SUM(a.status IN ${PRESENT}) / COUNT(*), 1)
      FROM student_attendance a JOIN student_profile s ON s.id = a.student_id JOIN classes c ON c.id = a.class_id
      WHERE a.semester >= COALESCE(c.semester, a.semester)
      GROUP BY s.id, s.rollNumber, s.firstName, s.lastName, c.name ORDER BY c.name, s.rollNumber`,
  },
  'faculty-attendance': {
    name: 'Faculty Attendance', about: 'Current month, from staff attendance entries',
    columns: ['Faculty', 'Department', 'Days marked', 'Present', 'Absent', 'Late', 'Half day', 'Leave', 'On duty'],
    sql: `SELECT f.Name, d.short_name, COUNT(*), SUM(a.attendance_status = 'Present'), SUM(a.attendance_status = 'Absent'), SUM(a.attendance_status = 'Late'),
        SUM(a.attendance_status = 'Half-Day'), SUM(a.attendance_status = 'On-Leave'), SUM(a.attendance_status = 'On-Duty')
      FROM staff_attendance_entry a JOIN faculty_profiles f ON f.faculty_id = a.staff_id LEFT JOIN departments d ON d.id = f.department_id
      WHERE DATE_FORMAT(a.work_date, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')
      GROUP BY f.faculty_id, f.Name, d.short_name ORDER BY d.short_name, f.Name`,
  },
  placement: {
    name: 'Placement Statistics', about: 'Placement drives and the students placed in each',
    columns: ['Company', 'Position', 'Package', 'Date', 'Department', 'Students placed'],
    sql: `SELECT p.company_name, p.position, p.package, p.date, COALESCE(d.short_name, 'All'), p.students_placed
      FROM placement_drives p LEFT JOIN departments d ON d.id = p.department_id ORDER BY p.date DESC`,
  },
};

// Column names repeat in these queries, so rows are read as arrays
export const reportRows = async (key) => {
  const connection = await sequelize.connectionManager.getConnection();
  try {
    const [rows] = await connection.promise().query({ sql: REPORTS[key].sql, rowsAsArray: true });
    return rows;
  } finally {
    sequelize.connectionManager.releaseConnection(connection);
  }
};

export const writeReport = async (key) => {
  const report = REPORTS[key];
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const rows = await reportRows(key);
  const name = `${key}-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
  fs.writeFileSync(path.join(REPORT_DIR, name), toCsv([report.columns, ...rows]));
  return { name, rows: rows.length };
};

export const reportFiles = () => (fs.existsSync(REPORT_DIR)
  ? fs.readdirSync(REPORT_DIR).filter((f) => f.endsWith('.csv')).map((name) => {
    const stat = fs.statSync(path.join(REPORT_DIR, name));
    return { name, sizeKb: Math.max(1, Math.round(stat.size / 1024)), createdAt: stat.mtime };
  }).sort((a, b) => b.createdAt - a.createdAt).slice(0, 100)
  : []);
