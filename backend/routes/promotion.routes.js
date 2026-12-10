import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import { listGroups, preview, promote, listRuns, runStudents, undo } from '../services/promotion.js';
import { allGroups, promoteAll, lastBulk, undoAll } from '../services/promotionAll.js';

const router = express.Router();
router.use(protect, authorize('superadmin', 'executiveadmin', 'academicadmin'));
const who = (req) => String(req.user.name || req.user.Name || req.user.email).slice(0, 150);
const send = (work) => asyncHandler(async (req, res) => res.json({ success: true, data: await work(req) }));

router.get('/', send(() => listRuns()));

// many groups at once: super admin only
const superAdmin = authorize('superadmin');
router.get('/all', superAdmin, send(() => allGroups()));
router.get('/all/last', superAdmin, send(() => lastBulk()));
router.post('/all', superAdmin, asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await promoteAll(req.body, who(req)) });
}));
router.post('/all/undo', superAdmin, asyncHandler(async (req, res) => {
  const result = await undoAll(req.body || {}, who(req));
  if (result.needsConfirmation) {
    return res.status(409).json({ success: false, error: 'Please confirm this undo', warnings: result.warnings });
  }
  res.json({ success: true, data: result });
}));
router.get('/groups', send(() => listGroups()));
router.get('/preview', send((req) => preview(req.query)));
router.get('/:id/students', send((req) => runStudents(req.params.id)));

router.post('/', asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await promote(req.body, who(req)) });
}));

// 409 with `warnings` means: repeat the request with confirm: true to go ahead
router.post('/:id/undo', asyncHandler(async (req, res) => {
  const result = await undo(req.params.id, req.body || {}, who(req));
  if (result.needsConfirmation) {
    return res.status(409).json({ success: false, error: 'Please confirm this undo', warnings: result.warnings });
  }
  res.json({ success: true, data: result });
}));

export default router;
