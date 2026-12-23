import express from 'express';
import { protect } from '../middleware/auth.js';
import * as c from '../controllers/faculty/staffLeaveForm.controller.js';
import * as a from '../controllers/faculty/leaveOffice.controller.js';

const router = express.Router();
router.use(protect);
router.route('/signature').get(c.getSignature).put(c.saveSignature).delete(c.deleteSignature);
router.get('/me', c.getMine);
router.get('/overview', c.getOverview);
router.get('/approvals', c.getApprovals);
router.get('/periods', c.getPeriods);
router.put('/hours/:id', c.reassign);
router.put('/forms/:id/work/:index', c.answerWork);
router.put('/older/:id/cancel', c.cancelOlder);
router.post('/forms', c.createForm);
router.get('/forms/:id', c.getForm);
router.get('/forms/:id/proof', c.getProof);
// the screen sends the form it drew; it comes back with the proof after it
router.post('/forms/:id/pdf', express.raw({ type: 'application/pdf', limit: '5mb' }), c.withProof);
router.post('/forms/pdf', a.leaveOffice, express.raw({ type: 'application/pdf', limit: '25mb' }), c.withProofs);
router.delete('/forms/:id', c.cancelForm);
router.put('/forms/:id/cancel', c.cancelForm);
// the leave office: the Super Admin, and the Leave Admin to read
router.put('/forms/:id/reversal', a.superAdminOnly, c.decideReversal);
router.get('/records', a.leaveOffice, a.getRecords);
router.get('/student-records', a.leaveOffice, a.getStudentRecords);
router.get('/accounts/:id', a.leaveOffice, a.getAccount);
router.post('/accounts/:id/adjustments', a.superAdminOnly, a.addAdjustment);
router.get('/reports', a.leaveOffice, a.getReport);
router.put('/forms/:id/decision', c.decide);
export default router;
