// Read, edit and delete individual attendance rows (table: student_attendance), with access checks
import { hourNames } from '../../utils/hourLabels.js';
import { markingBlock } from '../../utils/attendanceHours.js';
import { Op } from 'sequelize';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models } from '../../models/index.js';
import { canAccessClass } from '../../utils/attendanceAccess.js';
import { parseDateOnly, todayLocal } from '../../utils/dates.js';
import { limit, currentSql, ownRecords } from '../../utils/pastRecords.js';

const { StudentAttendance, Student, Subject, Class: ClassModel, PeriodSlot } = models;

const ADMINS = ['superadmin', 'super-admin', 'executiveadmin', 'academicadmin'];
const STATUSES = ['present', 'absent', 'late', 'od', 'medical_leave', 'duty_leave'];
const ATTENDED = ['present', 'late', 'od', 'duty_leave'];

const include = [
  { model: Subject, as: 'subject', attributes: ['id', 'subject_name', 'subject_code'] },
  { model: PeriodSlot, as: 'period', attributes: ['id', 'period_label'] },
  { model: Student, as: 'student', attributes: ['id', 'firstName', 'lastName', 'rollNumber'] },
];

// The period's name as its class counts hours
const named = async (rows) => {
  const hours = await hourNames();
  rows.forEach((row) => row.period?.setDataValue('period_label', hours.ofClass(row.class_id, row.period_slot_id)));
  return rows;
};

const mayAccessClass = async (user, classId) => {
  if (ADMINS.includes(user.role)) return true;
  const classRow = await ClassModel.findByPk(classId, { attributes: ['id', 'department_id'], raw: true });
  return Boolean(classRow) && canAccessClass(user, classRow);
};

const requireClassAccess = async (user, classId) => {
  if (!(await mayAccessClass(user, classId))) throw new ErrorResponse('You do not have access to this class', 403);
};

const dateRange = (query) => {
  if (!query.startDate && !query.endDate) return {};
  const from = parseDateOnly(query.startDate);
  const to = parseDateOnly(query.endDate);
  if (!from || !to) throw new ErrorResponse('startDate and endDate must be valid dates (YYYY-MM-DD)', 400);
  return { attendance_date: { [Op.between]: [from, to] } };
};

const summarise = (rows) => {
  const attended = rows.filter((r) => ATTENDED.includes(r.status)).length;
  return {
    totalClasses: rows.length,
    present: attended,
    absent: rows.length - attended,
    percentage: rows.length ? Number(((attended / rows.length) * 100).toFixed(2)) : 0,
  };
};

// (a student's own records are not limited)
const current = (user, where) => (ownRecords(user, where.student_id) ? where : limit(user, where, currentSql(`\`${StudentAttendance.name}\``)));

const studentReport = async (user, studentId, query) => {
  const rows = await StudentAttendance.findAll({
    where: current(user, { student_id: studentId, ...dateRange(query), ...(query.subject ? { subject_id: Number(query.subject) } : {}) }),
    include,
    order: [['attendance_date', 'DESC'], ['period_slot_id', 'ASC']],
  });
  await named(rows);
  return { attendance: rows, summary: summarise(rows) };
};

const findRow = async (user, id) => {
  const row = await StudentAttendance.findOne({ where: current(user, { id }), include });
  if (!row) throw new ErrorResponse('Attendance record not found', 404);
  await named([row]);
  return row;
};

// faculty change or remove a record only within that hour's time limit
const requireInTime = async (user, row) => {
  if (user.role !== 'faculty') return;
  const blocked = await markingBlock({
    date: String(row.attendance_date).slice(0, 10), classId: row.class_id, subjectId: row.subject_id,
    periodSlotId: row.period_slot_id, facultyId: user.faculty_id,
  });
  if (blocked) throw new ErrorResponse(blocked, 403);
};

export const getAttendance = asyncHandler(async (req, res) => {
  const row = await findRow(req.user, req.params.id);
  if (req.user.role === 'student') {
    if (row.student_id !== req.user.id) throw new ErrorResponse('You can only view your own attendance', 403);
  } else {
    await requireClassAccess(req.user, row.class_id);
  }
  res.status(200).json({ success: true, data: row });
});

export const updateAttendance = asyncHandler(async (req, res) => {
  const row = await findRow(req.user, req.params.id);
  await requireClassAccess(req.user, row.class_id);
  if (req.user.role === 'faculty') {
    if (row.marked_by !== req.user.faculty_id && row.faculty_id !== req.user.faculty_id) {
      throw new ErrorResponse('You can only edit attendance you marked', 403);
    }
    if (['approved', 'correction_requested'].includes(row.approval_status)) {
      throw new ErrorResponse('This hour is locked. Submit a correction request instead.', 403);
    }
  }
  await requireInTime(req.user, row);
  const { status, remarks } = req.body;
  if (!STATUSES.includes(status)) throw new ErrorResponse(`status must be one of: ${STATUSES.join(', ')}`, 400);
  await row.update({
    status,
    ...(remarks !== undefined ? { remarks: String(remarks).slice(0, 255) } : {}),
    is_modified: 1,
    modified_by: req.user.faculty_id || req.user.id,
    modified_at: new Date(),
  });
  res.status(200).json({ success: true, data: row });
});

export const deleteAttendance = asyncHandler(async (req, res) => {
  const row = await findRow(req.user, req.params.id);
  await requireClassAccess(req.user, row.class_id);
  await requireInTime(req.user, row);
  await row.destroy();
  res.status(200).json({ success: true, data: {} });
});

export const getAttendanceByClass = asyncHandler(async (req, res) => {
  const classId = Number(req.params.classId);
  await requireClassAccess(req.user, classId);
  const rows = await StudentAttendance.findAll({
    where: current(req.user, { class_id: classId, ...dateRange(req.query) }),
    include,
    order: [['attendance_date', 'DESC'], ['period_slot_id', 'ASC'], ['student_id', 'ASC']],
  });
  res.status(200).json({ success: true, count: rows.length, data: rows });
});

export const getStudentAttendance = asyncHandler(async (req, res) => {
  const studentId = Number(req.params.studentId);
  const student = await Student.findByPk(studentId, { attributes: ['id', 'classId'] });
  if (req.user.role === 'student') {
    if (studentId !== req.user.id) throw new ErrorResponse('You can only view your own attendance', 403);
  } else {
    if (!student) throw new ErrorResponse('Student not found', 404);
    await requireClassAccess(req.user, student.classId);
  }
  res.status(200).json({ success: true, data: await studentReport(req.user, studentId, req.query) });
});

export const getMyAttendance = asyncHandler(async (req, res) => {
  res.status(200).json({ success: true, data: await studentReport(req.user, req.user.id, req.query) });
});

export const getAttendanceStats = asyncHandler(async (req, res) => {
  const today = todayLocal();
  const rows = await StudentAttendance.findAll({
    where: { attendance_date: today },
    attributes: ['class_id', 'subject_id', 'period_slot_id', 'student_id', 'status'],
    raw: true,
  });
  const monthlyRecords = await StudentAttendance.count({
    where: { attendance_date: { [Op.between]: [`${today.slice(0, 8)}01`, today] } },
  });
  const summary = summarise(rows);
  res.status(200).json({
    success: true,
    data: {
      today: {
        classesMarked: new Set(rows.map((r) => `${r.class_id}-${r.subject_id}-${r.period_slot_id}`)).size,
        totalStudentsMarked: new Set(rows.map((r) => r.student_id)).size,
        present: summary.present,
        absent: summary.absent,
      },
      monthly: { totalRecords: monthlyRecords },
    },
  });
});
