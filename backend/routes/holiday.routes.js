// Holiday dates: no attendance reminders or automatic absents on them (Sundays are always off)
import express from 'express';
import { Op } from 'sequelize';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { models, sequelize } from '../models/index.js';
import { Holiday } from '../utils/attendanceHours.js';
import { parseDateOnly } from '../utils/dates.js';
import { AUTO_REMARK } from '../services/attendanceWatch.js';
import { notify } from '../utils/webPush.js';

const router = express.Router();
router.use(protect);

router.get('/', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await Holiday.findAll({ order: [['date', 'DESC']], limit: 200 }) });
}));

router.post('/', authorize('superadmin'), asyncHandler(async (req, res) => {
  const date = parseDateOnly(req.body.date);
  const name = String(req.body.name || '').trim().slice(0, 150);
  if (!date || !name) throw new ErrorResponse('Give the date and a name for the holiday', 400);
  const removed = await sequelize.transaction(async (transaction) => {
    await Holiday.upsert({ date, name, addedBy: String(req.user.name || req.user.email).slice(0, 150) }, { transaction });
    // absents the system entered by itself on that day are taken back; what staff entered stays
    return models.StudentAttendance.destroy({
      where: { attendance_date: date, is_modified: 0, remarks: { [Op.like]: `${AUTO_REMARK}%` } }, transaction,
    });
  });
  notify({ recipient_type: 'all', category: 'general', title: 'Holiday', message: `${date.split('-').reverse().join('-')}: ${name}`, action_url: '/' });
  res.status(201).json({ success: true, data: { date, name, removed } });
}));

router.delete('/:date', authorize('superadmin'), asyncHandler(async (req, res) => {
  const count = await Holiday.destroy({ where: { date: parseDateOnly(req.params.date) || '1000-01-01' } });
  if (!count) throw new ErrorResponse('Holiday not found', 404);
  res.json({ success: true, data: {} });
}));

export default router;
