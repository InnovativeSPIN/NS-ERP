import express from 'express';
import {
  getExecutiveStats,
  getPendingApprovals,
  getExecutiveCharts,
  getExecutiveActivities,
  processApproval,
  getDailyAttendanceSummary
} from '../../controllers/admin/executive.controller.js';
import { protect, authorize } from '../../middleware/auth.js';

const router = express.Router();

// Guards are per route: the oversight router shares this prefix and has its own
const viewers = [protect, authorize('executiveadmin', 'superadmin', 'secretary')];
const approvers = [protect, authorize('executiveadmin', 'superadmin')]; // the secretary is read-only

router.get('/stats', viewers, getExecutiveStats);
router.get('/pending-approvals', viewers, getPendingApprovals);
router.get('/charts', viewers, getExecutiveCharts);
router.get('/activities', viewers, getExecutiveActivities);
router.get('/daily-attendance', viewers, getDailyAttendanceSummary);
router.put('/approve/:type/:id', approvers, processApproval);

export default router;
