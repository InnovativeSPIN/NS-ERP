import express from 'express';
import { protect, authorize } from '../../middleware/auth.js';
import {
  getClassTimetable,
  getFacultyTimetable,
  getMyTimetable,
  getMyClassTimetable,
  getEffectiveClassTimetable,
  getAllMasterPeriodSlots,
  getLiveClasses,
  getTimetableChanges,
} from '../../controllers/timetable/timetable-display.controller.js';
import { getClassReport, getFacultyReport } from '../../controllers/timetable/timetable-report.controller.js';

const router = express.Router();

// All routes require authentication
router.use(protect);

/**
 * Display Routes for Timetableviewing
 */

// Classes running right now, scoped to the person asking
router.get('/live', authorize('student', 'faculty', 'department-admin'), getLiveClasses);

// Get all active period slots (real-time master period definitions)
router.get('/period-slots', getAllMasterPeriodSlots);

// Get class timetable (for students in that class)
router.get('/class/:classId', getClassTimetable);

// Get effective class timetable with alteration overlay for a specific date
router.get('/view/:classId', getEffectiveClassTimetable);

// Approved cover still to come, for a class or a teacher
router.get('/changes/:kind/:id', authorize('student', 'faculty', 'department-admin', 'superadmin', 'executiveadmin', 'academicadmin', 'secretary'), getTimetableChanges);

// Get faculty timetable
router.get('/faculty/:facultyId', getFacultyTimetable);

// Get my timetable (logged-in faculty or department admin)
router.get('/my-timetable', authorize('faculty', 'department-admin', 'timetable-incharge'), getMyTimetable);

// Get my class timetable (logged-in student)
router.get('/my-class-timetable', authorize('student'), getMyClassTimetable);

// Downloadable class and faculty timetable sheets
router.get('/report/class/:id', getClassReport);
router.get('/report/faculty/:id', getFacultyReport);

export default router;
