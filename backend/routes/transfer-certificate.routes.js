// Transfer Certificates: the Principal, Vice Principal, Executive/Academic/Super Admin and Secretary read the history;
// the Principal, Executive/Academic/Super Admin and the HOD (own department only) issue one.
import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import { StudentTransferHistory } from '../models/StudentTransferHistory.model.js';
import { issueTransferCertificate } from '../utils/transferCertificate.js';

const router = express.Router();
router.use(protect);
router.use(authorize('executiveadmin', 'viceprincipal', 'superadmin', 'academicadmin', 'secretary', 'department-admin'));
const ISSUERS = ['executiveadmin', 'superadmin', 'academicadmin', 'department-admin'];
const issuers = authorize(...ISSUERS);
const deptOf = (user) => (user.role === 'department-admin' ? Number(user.department_id) || -1 : null);

router.get('/', asyncHandler(async (req, res) => {
  const dept = deptOf(req.user);
  const rows = await StudentTransferHistory.findAll({ where: dept ? { department_id: dept } : {}, order: [['tc_date', 'DESC'], ['id', 'DESC']], attributes: { exclude: ['snapshot'] } });
  res.json({ success: true, data: rows, canIssue: ISSUERS.includes(req.user.role) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const row = await StudentTransferHistory.findByPk(req.params.id);
  const dept = deptOf(req.user);
  if (!row || (dept && row.department_id !== dept)) return res.status(404).json({ success: false, error: 'Not found' });
  res.json({ success: true, data: row });
}));

router.post('/', issuers, asyncHandler(async (req, res) => {
  const row = await issueTransferCertificate({
    registerNo: req.body.registerNo, reason: req.body.reason, tcDate: req.body.tcDate,
    by: req.user.name || req.user.email, role: req.user.role, onlyDepartment: deptOf(req.user),
  });
  res.status(201).json({ success: true, data: row });
}));

export default router;
