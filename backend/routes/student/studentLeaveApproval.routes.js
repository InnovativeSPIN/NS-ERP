import express from 'express';
import { protect, authorize } from '../../middleware/auth.js';
import {
    submitLeaveApplication,
    getPendingLeavesForClassIncharge,
    getPendingLeavesForDeptAdmin,
    getMyLeaveApplications,
    getLeaveDetails,
    withdrawLeave,
    getPendingLeavesForMentor,
    getApprovedByMe,
    decideStage,
    requestCancellation,
    getCancellationRequests,
    getDepartmentLeaves,
    decideCancellation
} from '../../controllers/student/studentLeaveApproval.controller.js';
import studentUpload from '../../middleware/studentUpload.js';

const router = express.Router();

// Student routes
router.post(
    '/submit',
    protect,
    authorize('student'),
    studentUpload.single('attachment'),
    submitLeaveApplication
);

router.get(
    '/my-applications',
    protect,
    authorize('student'),
    getMyLeaveApplications
);

router.get('/done/:stage', protect, authorize('faculty', 'department-admin'), getApprovedByMe);
router.get('/pending/mentor', protect, authorize('faculty', 'department-admin'), getPendingLeavesForMentor);
router.get('/department', protect, authorize('department-admin'), getDepartmentLeaves);
router.get('/pending/cancellations', protect, authorize('department-admin'), getCancellationRequests);
router.patch('/:id/cancellation/:action', protect, authorize('department-admin'), decideCancellation);
router.post('/:id/cancel-request', protect, authorize('student'), requestCancellation);

// Class Incharge pending approvals - MUST be before /:id to avoid shadowing
router.get(
    '/pending/class-incharge',
    protect,
    authorize('faculty', 'department-admin'),
    getPendingLeavesForClassIncharge
);

// Department Admin pending approvals - MUST be before /:id to avoid shadowing
router.get(
    '/pending/dept-admin',
    protect,
    authorize('department-admin'),
    getPendingLeavesForDeptAdmin
);

// Generic get by ID - must come AFTER all named paths
router.get(
    '/:id',
    protect,
    getLeaveDetails
);

router.delete(
    '/:id/withdraw',
    protect,
    authorize('student'),
    withdrawLeave
);

// /approvals/:id/mentor|class-incharge|dept-admin/approved|rejected
router.patch(
    '/:id/:stage/:action',
    protect,
    authorize('faculty', 'department-admin'),
    decideStage((req) => ({ ...req.params, remarks: req.body?.remarks }))
);

export default router;
