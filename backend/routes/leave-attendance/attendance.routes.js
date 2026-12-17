import { getWorkload } from '../../controllers/leave-attendance/workload.controller.js';
import {
  listCycles, createCycle, deleteCycle, addExam, deleteExam, updateCoaching, getExamDayHours,
} from '../../controllers/leave-attendance/internalExam.controller.js';
import express from 'express';
import {
  getAllAttendance,
  markAttendance,
  markFacultyAttendance,
  getFacultyAttendance,
  getFacultyTimetableSlots,
  getDepartmentAdminClassSlots
} from '../../controllers/leave-attendance/attendance.controller.js';
import {
  getAttendance,
  updateAttendance,
  deleteAttendance,
  getAttendanceByClass,
  getStudentAttendance,
  getMyAttendance,
  getAttendanceStats,
} from '../../controllers/leave-attendance/attendanceRecords.controller.js';
import {
  getClassLabBatches,
  updateClassLabBatches,
  submitCorrectionRequest,
  getCorrectionRequests,
  reviewCorrectionRequest,
  approveAttendanceSession,
  getHodDailyAttendanceMonitor,
  getComprehensiveAttendanceReports,
  getHodAttendanceReport,
} from '../../controllers/leave-attendance/attendanceWorkflow.controller.js';

import {
  getFirstHourWindow,
  requestFirstHourPermission,
  getFirstHourToday,
  decideFirstHourPermission,
  getFirstHourRoster,
  getPendingHours,
} from '../../controllers/leave-attendance/firstHour.controller.js';

import { protect, authorize } from '../../middleware/auth.js';

const router = express.Router();

// All routes require authentication
router.use(protect);

// Student route
router.get('/my-attendance', authorize('student'), getMyAttendance);

// Stats route
router.get('/stats', authorize('superadmin', 'super-admin', 'executiveadmin', 'academicadmin'), getAttendanceStats);

// Class and student attendance routes
router.get('/class/:classId', authorize('superadmin', 'super-admin', 'executiveadmin', 'academicadmin', 'faculty', 'department-admin'), getAttendanceByClass);
router.get('/student/:studentId', authorize('superadmin', 'super-admin', 'executiveadmin', 'academicadmin', 'faculty', 'department-admin', 'student'), getStudentAttendance);

// Faculty attendance routes
router.route('/faculty')
  .post(authorize('superadmin', 'super-admin', 'executiveadmin', 'academicadmin'), markFacultyAttendance);
router.get('/faculty/:facultyId', authorize('superadmin', 'super-admin', 'executiveadmin', 'academicadmin', 'faculty'), getFacultyAttendance);

// Timetable-based slot routes
// department-admin faculty see only their OWN slots (same as regular faculty)
router.get('/faculty/timetable/:date', authorize('faculty', 'department-admin'), getFacultyTimetableSlots);
// Keep the dept-wide overview route for admin-only use cases
router.get('/department-admin/classes/:date', authorize('department-admin'), getDepartmentAdminClassSlots);

// Priority 1: Lab batch allocation, correction requests, approval & HOD daily monitoring
router.get('/lab-batches/:classId', authorize('department-admin', 'faculty'), getClassLabBatches);
router.put('/lab-batches', authorize('department-admin', 'faculty'), updateClassLabBatches);
router.post('/correction-request', authorize('faculty', 'department-admin'), submitCorrectionRequest);
router.get('/correction-requests', authorize('faculty', 'department-admin'), getCorrectionRequests);
router.patch('/correction-requests/:id/review', authorize('department-admin'), reviewCorrectionRequest);
router.post('/approve-session', authorize('department-admin'), approveAttendanceSession);
router.get('/hod/report', authorize('department-admin'), getHodAttendanceReport);
router.get('/hod/daily-monitor', authorize('department-admin'), getHodDailyAttendanceMonitor);

// Priority 4: Comprehensive subject/lab/student/class attendance reports
router.get('/reports/comprehensive', authorize('faculty', 'department-admin', 'executiveadmin', 'superadmin', 'super-admin', 'academicadmin'), getComprehensiveAttendanceReports);

// First-hour deadline and HOD permission
router.get('/first-hour/window', authorize('faculty', 'department-admin'), getFirstHourWindow);
router.post('/first-hour/permission', authorize('faculty', 'department-admin'), requestFirstHourPermission);
router.patch('/first-hour/permission', authorize('department-admin'), decideFirstHourPermission);
router.get('/first-hour/today', authorize('department-admin'), getFirstHourToday);
router.get('/first-hour/roster', authorize('faculty', 'department-admin'), getFirstHourRoster);
router.get('/workload', authorize('faculty', 'department-admin'), getWorkload);
router.get('/exam-day-hours', authorize('faculty', 'department-admin'), getExamDayHours);
router.get('/internal-exams', authorize('department-admin'), listCycles);
router.post('/internal-exams', authorize('department-admin'), createCycle);
router.post('/internal-exams/:id/exams', authorize('department-admin'), addExam);
router.delete('/internal-exams/exams/:id', authorize('department-admin'), deleteExam);
router.delete('/internal-exams/:id', authorize('department-admin'), deleteCycle);
router.patch('/internal-exams/coaching/:id', authorize('faculty', 'department-admin'), updateCoaching);
router.get('/pending-hours', authorize('faculty', 'department-admin'), getPendingHours);

// Main routes
router.route('/')
  .get(authorize('superadmin', 'super-admin', 'executiveadmin', 'academicadmin', 'department-admin', 'faculty'), getAllAttendance)
  .post(authorize('superadmin', 'super-admin', 'executiveadmin', 'academicadmin', 'department-admin', 'faculty'), markAttendance)
  .put(authorize('superadmin', 'super-admin', 'executiveadmin', 'academicadmin', 'department-admin', 'faculty'), markAttendance);

router.route('/:id')
  .get(authorize('superadmin', 'super-admin', 'executiveadmin', 'academicadmin', 'department-admin', 'faculty', 'student'), getAttendance)
  .put(authorize('superadmin', 'super-admin', 'executiveadmin', 'academicadmin', 'department-admin', 'faculty'), updateAttendance)
  .delete(authorize('superadmin', 'super-admin', 'executiveadmin', 'academicadmin', 'department-admin'), deleteAttendance);

export default router;
