// The Principal and the Vice Principal also take classes. "My Teaching" gives them the
// ordinary staff panel as their own staff record, inside the sign-in they already have.
import jwt from 'jsonwebtoken';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from './errorResponse.js';
import { models } from '../models/index.js';
import { sessionOfRequest } from './sessions.js';

// The Vice Principal signs in with an office login; this is their staff record.
export const STAFF_RECORD_OF = { 'vp_academic@nscet.org': 'sathya@nscet.org' };

async function ownStaffRecord(user) {
  const include = [{ model: models.Department, as: 'department', attributes: ['short_name', 'full_name'] }];
  if (user.constructor === models.Faculty) {
    return [3, 4].includes(user.role_id) ? models.Faculty.findByPk(user.faculty_id, { include }) : null;
  }
  const email = user.constructor === models.User && String(user.role).toLowerCase() === 'vice-principal'
    && STAFF_RECORD_OF[String(user.email).toLowerCase()];
  return email ? models.Faculty.findOne({ where: { email, status: 'active' }, include }) : null;
}

export const teachingView = asyncHandler(async (req, res, next) => {
  const staff = req.user.role === 'faculty' ? null : await ownStaffRecord(req.user);
  if (!staff) return next(new ErrorResponse('No staff record is linked to this login', 403));

  const header = req.headers.authorization;
  const { sid } = jwt.verify(header?.startsWith('Bearer ') ? header.slice(7) : req.cookies?.token, process.env.JWT_SECRET);
  const token = jwt.sign(
    { id: staff.faculty_id, type: 'faculty', as: 'faculty', sid, via: sessionOfRequest(req).principal },
    process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRE },
  );
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    token,
    user: {
      id: staff.faculty_id, name: staff.Name, email: staff.email, role: 'faculty',
      designation: staff.designation || null, department: staff.department,
      is_placement_coordinator: Boolean(staff.is_placement_coordinator),
      avatar: staff.profile_image_url || null,
    },
  });
});
