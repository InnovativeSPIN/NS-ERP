// HOD requests to view past semesters of their department's students, decided by the super admin
import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { models, sequelize } from '../models/index.js';
import { PastAccessRequest, ACCESS_HOURS, stateOf, accessState } from '../utils/pastAccess.js';

const router = express.Router();
router.use(protect);

const hod = authorize('department-admin');
const superAdmin = authorize('superadmin');

/** Requests with the names the screens need. */
async function view(where) {
  const rows = await PastAccessRequest.findAll({ where, order: [['id', 'DESC']], limit: 200, raw: true });
  const [hods, departments] = await Promise.all([
    models.Faculty.findAll({ where: { faculty_id: rows.map((r) => r.hodId) }, attributes: ['faculty_id', 'Name'], raw: true }),
    models.Department.findAll({ attributes: ['id', 'short_name'], raw: true }),
  ]);
  const hodName = new Map(hods.map((f) => [f.faculty_id, f.Name]));
  const department = new Map(departments.map((d) => [d.id, d.short_name]));
  return rows.map((r) => ({
    id: r.id, hod: hodName.get(r.hodId) || 'HOD', department: department.get(r.departmentId) || '',
    reason: r.reason, status: stateOf(r), createdAt: r.createdAt, decidedBy: r.decidedBy, decidedAt: r.decidedAt, expiresAt: r.expiresAt,
  }));
}

// A notification failing must not undo the request or the decision
const notify = (values) => models.PushNotification.create({ category: 'general', ...values })
  .catch((err) => console.warn('past access notification:', err.message));

router.get('/mine', hod, asyncHandler(async (req, res) => {
  const [access, requests] = await Promise.all([
    accessState(req.user.faculty_id, req.user.department_id),
    view({ hodId: req.user.faculty_id }),
  ]);
  res.json({ success: true, data: { access, requests } });
}));

// every student of the HOD's own department; the screen searches and filters them
router.get('/students', hod, asyncHandler(async (req, res) => {
  const rows = await models.Student.findAll({
    where: { departmentId: req.user.department_id },
    attributes: ['id', 'rollNumber', 'firstName', 'lastName', 'semester', 'batch', 'status'], order: [['rollNumber', 'ASC']], raw: true,
  });
  res.json({ success: true, data: rows.map((s) => ({ ...s, name: `${s.firstName} ${s.lastName || ''}`.trim() })) });
}));

router.post('/', hod, asyncHandler(async (req, res) => {
  const reason = String(req.body.reason || '').trim();
  if (!reason || reason.length > 500) throw new ErrorResponse('Give a reason of 1 to 500 characters', 400);

  const hodId = req.user.faculty_id;
  const departmentId = req.user.department_id;
  // the lock makes a double click wait, so only one request is created
  const request = await sequelize.transaction(async (transaction) => {
    await models.Faculty.findByPk(hodId, { attributes: ['faculty_id'], lock: transaction.LOCK.UPDATE, transaction });
    const { granted, status } = await accessState(hodId, departmentId);
    if (granted) throw new ErrorResponse('You already have access', 409);
    if (status === 'pending') throw new ErrorResponse('Your request is already waiting', 409);
    return PastAccessRequest.create({ hodId, departmentId, reason }, { transaction });
  });
  const department = (await models.Department.findByPk(departmentId, { raw: true }))?.short_name || '';

  const admins = await models.User.findAll({ where: { role_id: 2, isActive: true }, attributes: ['id'], raw: true });
  for (const admin of admins) {
    await notify({
      recipient_type: 'superadmin', recipient_id: admin.id, title: `Past records request: ${department} HOD`,
      message: `${req.user.Name} asks to view past semester records of ${department} students`,
      action_url: '/admin/superadmin/access-requests', reference_id: request.id,
    });
  }
  res.status(201).json({ success: true, data: request });
}));

router.get('/', superAdmin, asyncHandler(async (req, res) => {
  res.json({ success: true, data: await view({}) });
}));

router.put('/:id', superAdmin, asyncHandler(async (req, res) => {
  const status = { approve: 'approved', reject: 'rejected' }[req.body.action];
  if (!status) throw new ErrorResponse('Choose approve or reject', 400);
  const now = new Date();
  const expiresAt = status === 'approved' ? new Date(now.getTime() + ACCESS_HOURS * 3600 * 1000) : null;
  const [changed] = await PastAccessRequest.update(
    { status, decidedBy: String(req.user.name || req.user.email).slice(0, 150), decidedAt: now, expiresAt },
    { where: { id: Number(req.params.id) || 0, status: 'pending' } });
  if (!changed) throw new ErrorResponse('This request was not found or is already decided', 409);

  const [row] = await view({ id: Number(req.params.id) });
  const request = await PastAccessRequest.findByPk(req.params.id, { raw: true });
  await notify({
    recipient_type: 'department-admin', recipient_id: request.hodId, department_id: request.departmentId,
    title: `Past records ${status}`,
    message: status === 'approved' ? `You can view past semesters of your department's students for ${ACCESS_HOURS} hours.` : 'Your past records request was rejected.',
    action_url: '/admin/department-admin/past-access', reference_id: request.id,
  });
  res.json({ success: true, data: row });
}));

export default router;
