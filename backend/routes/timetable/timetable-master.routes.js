import express from 'express';
import { protect, authorize } from '../../middleware/auth.js';
import {
  createTimetableMaster,
  getTimetableMasters,
  getTimetableMaster,
  updateTimetableMaster,
  activateTimetableMaster,
  deactivateTimetableMaster,
  deleteTimetableMaster,
} from '../../controllers/timetable/timetable-master.controller.js';
import { getEntryOptions, getClassMaster, createClassMaster, addPeriod } from '../../controllers/timetable/admin-entry.controller.js';
import {
  getBreakConfiguration,
  saveBreakConfiguration,
  getPeriodSlots,
} from '../../controllers/timetable/timetable-slots.controller.js';

const router = express.Router();

// All routes require authentication
router.use(protect);

/**
 * Timetable Master Routes
 * Role: department-admin (role_id = 7) or timetable-incharge (role_id = 5 + is_timetable_incharge = 1)
 */

// Get all timetable masters
router.get('/', getTimetableMasters);

// Super Admin entry (before /:id)
router.get('/admin/options', authorize('superadmin'), getEntryOptions);
router.get('/admin/class/:classId', authorize('superadmin'), getClassMaster);
router.post('/admin/class/:classId', authorize('superadmin'), createClassMaster);
router.post('/admin/periods', authorize('superadmin'), addPeriod);

// Get single timetable master
router.get('/:id', getTimetableMaster);

// Create new timetable master (Department Admin only)
router.post('/', authorize('department-admin'), createTimetableMaster);

// Update timetable master (coordinator assignments)
router.patch('/:id', authorize('department-admin', 'timetable-incharge'), updateTimetableMaster);

// Activate timetable master
router.patch('/:id/activate', authorize('department-admin', 'timetable-incharge', 'superadmin'), activateTimetableMaster);

// Deactivate timetable master
router.patch('/:id/deactivate', authorize('department-admin', 'timetable-incharge'), deactivateTimetableMaster);

// Delete timetable master (only draft)
router.delete('/:id', authorize('department-admin', 'timetable-incharge'), deleteTimetableMaster);

// Break configuration endpoints
router.get('/:masterId/break-config', getBreakConfiguration);
router.post('/:masterId/break-config', authorize('department-admin', 'faculty'), saveBreakConfiguration);

// Get period slots with times
router.get('/:masterId/period-slots', getPeriodSlots);

export default router;
