// Feedback given to ispin, the little robot: anyone signed in sends it, the Super Admin reads it.
import express from 'express';
import { DataTypes, Op } from 'sequelize';
import { sequelize } from '../config/db.js';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { models } from '../models/index.js';
import { festivalOn } from '../utils/festivals.js';

export const IspinFeedback = sequelize.define('IspinFeedback', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  user_role: { type: DataTypes.STRING(30), allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  name: { type: DataTypes.STRING(150), allowNull: false },
  department: { type: DataTypes.STRING(30), allowNull: true },
  rating: { type: DataTypes.TINYINT, allowNull: false }, // 1 (sad) to 5 (love it)
  message: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: '' },
  platform: { type: DataTypes.STRING(8), allowNull: false },
}, { tableName: 'ispin_feedback', underscored: true, indexes: [{ fields: ['user_role', 'user_id'] }] });

const FACES = ['😡', '🙁', '😐', '🙂', '😍'];
const DAILY = 10;
const router = express.Router();
router.use(protect);

// what ispin wears today; null on ordinary days
router.get('/festival', (req, res) => res.json({ success: true, data: festivalOn() }));

router.post('/feedback', asyncHandler(async (req, res, next) => {
  const rating = Number(req.body?.rating);
  const message = String(req.body?.message || '').trim().slice(0, 1000);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return next(new ErrorResponse('Pick a face first', 400));

  const u = req.user;
  const role = String((typeof u.role === 'object' ? u.role?.role_name : u.role) || '').toLowerCase();
  const who = { user_role: role, user_id: u.faculty_id || u.id };
  const since = new Date(new Date().setHours(0, 0, 0, 0));
  if (await IspinFeedback.count({ where: { ...who, createdAt: { [Op.gte]: since } } }) >= DAILY) {
    return next(new ErrorResponse('ispin has heard a lot from you today. Try again tomorrow!', 429));
  }

  const name = String(u.Name || u.studentName || u.name || 'Someone').slice(0, 150);
  const row = await IspinFeedback.create({
    ...who, name, department: u.departmentCode || u.department?.short_name || null, rating, message,
    platform: req.body?.platform === 'app' ? 'app' : 'web',
  });
  // saving the notification also pushes it to the Super Admin's browser and phone
  await models.PushNotification.create({
    recipient_type: 'superadmin', recipient_id: null, category: 'general', reference_id: row.id,
    title: `${FACES[rating - 1]} Feedback from ${name}`.slice(0, 200),
    message: message || `Rated ${rating} out of 5`,
    action_url: '/admin/superadmin/feedback',
  });
  res.status(201).json({ success: true });
}));

router.get('/feedback', authorize('superadmin', 'super-admin'), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await IspinFeedback.findAll({ order: [['id', 'DESC']], limit: 500 }) });
}));

export default router;
