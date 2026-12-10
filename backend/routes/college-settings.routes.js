// Everyone signed in may read the college rules; only the super admin changes them
import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import { settings, saveSettings } from '../utils/collegeSettings.js';

const router = express.Router();
router.use(protect);

router.get('/', (req, res) => res.json({ success: true, data: settings() }));

router.put('/', authorize('superadmin'), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await saveSettings(req.body, req.user.name || req.user.email) });
}));

export default router;
