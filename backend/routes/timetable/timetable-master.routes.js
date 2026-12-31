import express from 'express';
import { models } from '../../models/index.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { protect, authorize } from '../../middleware/auth.js';
import {
  createTimetableMaster,
  getTimetableMasters,
  getTimetableMaster,
  updateTimetableMaster,
  activateTimetableMaster,
  deactivateTimetableMaster,
  deleteTimetableMaster,
  getDeletedTimetables,
  restoreTimetableMaster,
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

// A timetable is changed only from its own department (first-year ones: S&H)
const ownTimetable = async (req, res, next) => {
  try {
    if (['superadmin', 'super-admin'].includes(req.user.role)) return next();
    const master = await models.TimetableMaster.findByPk(req.params.id, { attributes: ['department_id'] });
    if (master && Number(master.department_id) !== Number(req.user.department_id)) {
      return next(new ErrorResponse('This timetable belongs to another department', 403));
    }
    next();
  } catch (error) {
    next(error);
  }
};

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

// Deleted in the last hour (before /:id)
router.get('/deleted', authorize('department-admin'), getDeletedTimetables);
router.post('/:id/restore', authorize('department-admin'), ownTimetable, restoreTimetableMaster);

// Get single timetable master
router.get('/:id', getTimetableMaster);

// Create new timetable master (Department Admin only)
router.post('/', authorize('department-admin'), createTimetableMaster);

// Update timetable master (coordinator assignments)
router.patch('/:id', authorize('department-admin', 'timetable-incharge', 'superadmin'), ownTimetable, updateTimetableMaster);

// Activate timetable master
router.patch('/:id/activate', authorize('department-admin', 'timetable-incharge', 'superadmin'), ownTimetable, activateTimetableMaster);

// Deactivate timetable master
router.patch('/:id/deactivate', authorize('department-admin', 'timetable-incharge'), ownTimetable, deactivateTimetableMaster);

// Delete timetable master (hidden; the HOD can undo for one hour)
router.delete('/:id', authorize('department-admin', 'timetable-incharge'), ownTimetable, deleteTimetableMaster);

// Break configuration endpoints
router.get('/:masterId/break-config', getBreakConfiguration);
router.post('/:masterId/break-config', authorize('department-admin', 'faculty'), saveBreakConfiguration);

// Get period slots with times
router.get('/:masterId/period-slots', getPeriodSlots);

export default router;
