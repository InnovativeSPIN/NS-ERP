import express from 'express';
import { protect } from '../middleware/auth.js';
import * as c from '../controllers/faculty/staffLeaveForm.controller.js';

const router = express.Router();
router.use(protect);
router.route('/signature').get(c.getSignature).put(c.saveSignature).delete(c.deleteSignature);
router.get('/me', c.getMine);
router.get('/overview', c.getOverview);
router.get('/approvals', c.getApprovals);
router.get('/periods', c.getPeriods);
router.put('/hours/:id', c.reassign);
router.post('/forms', c.createForm);
router.get('/forms/:id', c.getForm);
router.delete('/forms/:id', c.deleteForm);
router.put('/forms/:id/decision', c.decide);
export default router;
