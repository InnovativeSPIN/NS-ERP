import express from 'express';
import {
  getExecutiveStats,
  getPendingApprovals,
  getExecutiveCharts,
  getExecutiveActivities,
  getDailyAttendanceSummary
} from '../../controllers/admin/executive.controller.js';
import { protect, authorize } from '../../middleware/auth.js';

import { updateLeaveStatus } from '../../controllers/leave-attendance/leave.controller.js';
import ErrorResponse from '../../utils/errorResponse.js';

const router = express.Router();

// Guards are per route: the oversight router shares this prefix and has its own
const viewers = [protect, authorize('executiveadmin', 'superadmin', 'secretary')];
const approvers = [protect, authorize('executiveadmin', 'superadmin')]; // the secretary is read-only

router.get('/stats', viewers, getExecutiveStats);
router.get('/pending-approvals', viewers, getPendingApprovals);
router.get('/charts', viewers, getExecutiveCharts);
router.get('/activities', viewers, getExecutiveActivities);
router.get('/daily-attendance', viewers, getDailyAttendanceSummary);
// the app's Pending Approvals buttons: same rules as the Leave Requests page
router.put('/approve/leave/:id', approvers, (req, res, next) => {
  const status = { approve: 'approved', reject: 'rejected' }[req.body.action];
  if (!status) return next(new ErrorResponse('Choose approve or reject', 400));
  req.body.status = status;
  return updateLeaveStatus(req, res, next);
});

export default router;
