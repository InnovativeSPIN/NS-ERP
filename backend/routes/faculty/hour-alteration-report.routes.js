import express from 'express';
import { protect, authorize } from '../../middleware/auth.js';
import { getHourAlterationReport } from '../../controllers/faculty/hourAlterationReport.controller.js';

const router = express.Router();
router.use(protect);
// HOD for the own department; superadmin, principal and vice principal for all
router.get('/', authorize('department-admin', 'superadmin', 'super-admin', 'executiveadmin', 'secretary'), getHourAlterationReport);

export default router;
