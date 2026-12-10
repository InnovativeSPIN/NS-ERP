// Overall performance: visible to the student, their mentor and class in-charge, their department head and admins.
// A department head sees earlier semesters only with the super admin's one-day permission.
import express from 'express';
import { protect } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { models } from '../models/index.js';
import { buildPerformance } from '../services/performance.js';
import { seesPast } from '../utils/pastRecords.js';
import { accessState } from '../utils/pastAccess.js';

const router = express.Router();
router.use(protect);
const roleOf = (user) => String(user.role?.role_name || user.role || '').toLowerCase().replace(/[-_\s]/g, '');
const ADMINS = ['superadmin', 'executiveadmin', 'academicadmin', 'examcelladmin', 'secretary'];

async function mayView(user, student) {
  const role = roleOf(user);
  if (role === 'student') return user.id === student.id;
  if (ADMINS.includes(role)) return true;
  if (role === 'departmentadmin' && user.department_id === student.departmentId) return true;
  if (!user.faculty_id) return false;
  const mine = { faculty_id: user.faculty_id, status: 'active' };
  if (await models.MentorAllocation.count({ where: { ...mine, student_id: student.id } })) return true;
  return Boolean(student.classId && await models.ClassIncharge.count({ where: { ...mine, class_id: student.classId } }));
}

router.get('/:studentId', asyncHandler(async (req, res, next) => {
  const isStudent = roleOf(req.user) === 'student';
  const id = req.params.studentId === 'me' && isStudent ? req.user.id : Number(req.params.studentId);
  const student = Number.isInteger(id) ? await models.Student.findByPk(id, { attributes: { exclude: ['password'] }, raw: true }) : null;
  if (!student) return next(new ErrorResponse('Student not found', 404));
  if (!await mayView(req.user, student)) return next(new ErrorResponse('You cannot view this student', 403));
  if (roleOf(req.user) === 'departmentadmin') {
    // permission covers only students of the HOD's own department
    const own = req.user.department_id === student.departmentId;
    const access = own ? await accessState(req.user.faculty_id, student.departmentId) : null;
    const granted = Boolean(access?.granted);
    const data = await buildPerformance(student, { publishedOnly: false, past: granted, results: false, currentOnly: !granted });
    return res.json({ success: true, data: { ...data, pastAccess: access } });
  }
  // a student sees every semester of their own (the id was checked above)
  const past = seesPast(req.user) || isStudent;
  // the last exam results stay with the student's mentor
  const results = past
    || Boolean(req.user.faculty_id && await models.MentorAllocation.count({ where: { faculty_id: req.user.faculty_id, student_id: student.id, status: 'active' } }));
  res.json({ success: true, data: await buildPerformance(student, { publishedOnly: isStudent, past, results }) });
}));

export default router;
