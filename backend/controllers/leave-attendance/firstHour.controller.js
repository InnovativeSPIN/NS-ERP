// Permission to enter an hour after its deadline, and the HOD's view of today's hours.
// (The routes keep their "first-hour" address; they serve every hour.)
import { Op } from 'sequelize';
import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { sequelize } from '../../config/db.js';
import { models } from '../../models/index.js';
import { todayLocal, parseDateOnly } from '../../utils/dates.js';
import { isSameDepartment } from '../../utils/attendanceAccess.js';
import { inExamPeriod } from '../../utils/internalExams.js';
import {
  FirstHourPermission, ruleOfPeriod, windowState, hoursOf, isHoliday, awayFaculty, AWAY_MESSAGE, staffRecipient, pendingHours,
} from '../../utils/attendanceHours.js';

const { Class: ClassModel, Faculty, PushNotification } = models;
const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const ownId = (req) => req.user.faculty_id || req.user.id;

const hourFrom = async (source) => {
  const classId = Number(source.classId);
  const subjectId = Number(source.subjectId);
  const periodSlotId = Number(source.periodSlotId);
  if (!classId || !subjectId || !periodSlotId) throw new ErrorResponse('classId, subjectId and periodSlotId are required', 400);
  const classRow = await ClassModel.findByPk(classId, { attributes: ['id', 'name', 'department_id'], raw: true });
  if (!classRow) throw new ErrorResponse('Class not found', 404);
  return { classId, subjectId, periodSlotId, classRow };
};

const timetabled = async (date, { classId, subjectId, periodSlotId }, facultyId) => {
  const [hour] = await hoursOf(date, 'c.id = :classId AND s.id = :subjectId AND tms.period_slot_id = :periodSlotId AND f.faculty_id = :facultyId',
    { classId, subjectId, periodSlotId, facultyId });
  return hour;
};

// @route GET /api/v1/attendance/first-hour/window  (what the signed-in faculty may do for one hour)
export const getFirstHourWindow = asyncHandler(async (req, res) => {
  const { classId, subjectId, periodSlotId } = await hourFrom(req.query);
  const date = parseDateOnly(req.query.date) || todayLocal();
  const [rule, holiday, away] = await Promise.all([ruleOfPeriod(classId, periodSlotId), isHoliday(date), awayFaculty(date)]);
  const isAway = away.has(Number(ownId(req)));
  const applies = isAway || Boolean(rule && !holiday);
  const row = applies ? await FirstHourPermission.findOne({
    where: { attendance_date: date, class_id: classId, subject_id: subjectId, period_slot_id: periodSlotId, faculty_id: ownId(req) },
  }) : null;
  res.json({
    success: true,
    data: {
      applies, date, away: isAway, hour: rule?.hour ?? null, state: rule ? windowState(date, rule) : 'open',
      deadline: rule?.deadline ?? null, graceEnd: rule?.graceEnd ?? null, permission: row?.status || null,
    },
  });
});

// @route POST /api/v1/attendance/first-hour/permission  (faculty asks their HOD)
export const requestFirstHourPermission = asyncHandler(async (req, res) => {
  const ids = await hourFrom(req.body);
  const { classId, subjectId, periodSlotId, classRow } = ids;
  const reason = String(req.body.reason ?? '').trim().slice(0, 255);
  if (!reason) throw new ErrorResponse('Give a reason for the HOD', 400);

  const date = todayLocal();
  if (await isHoliday(date)) throw new ErrorResponse('Today is a holiday', 400);
  if ((await awayFaculty(date)).has(Number(ownId(req)))) throw new ErrorResponse(AWAY_MESSAGE, 403);
  const hour = await timetabled(date, ids, ownId(req));
  if (!hour?.rule) throw new ErrorResponse('This is not your hour today', 403);
  const { deadline, graceEnd } = hour.rule;
  const state = windowState(date, hour.rule);
  if (state === 'open') throw new ErrorResponse(`No permission is needed before ${deadline}`, 400);
  if (state === 'closed') throw new ErrorResponse(`The permission time ended at ${graceEnd}. Ask your HOD to enter it.`, 400);

  const key = { attendance_date: date, class_id: classId, subject_id: subjectId, period_slot_id: periodSlotId, faculty_id: ownId(req) };
  const existing = await FirstHourPermission.findOne({ where: key });
  if (existing && existing.status !== 'rejected') throw new ErrorResponse(`Your request is already ${existing.status}`, 400);
  const row = existing
    ? await existing.update({ reason, status: 'pending', decided_by: null, decided_at: null })
    : await FirstHourPermission.create({ ...key, reason });

  // the request goes to the HOD of the staff member's own department; if that has none, to the class's HOD
  const hodOf = (id) => id && Faculty.findOne({ where: { department_id: id, role_id: 7, status: 'active' }, attributes: ['faculty_id'], raw: true });
  const own = await hodOf(hour.facultyDepartmentId);
  const departmentId = own ? hour.facultyDepartmentId : classRow.department_id;
  const hod = own || await hodOf(classRow.department_id);
  await PushNotification.create({
    recipient_type: 'department-admin',
    recipient_id: hod?.faculty_id || null,
    department_id: departmentId,
    category: 'attendance_approval',
    title: `Attendance permission requested: ${classRow.name} hour ${hour.hour}`,
    message: `${hour.facultyName} asks to enter hour ${hour.hour} attendance for ${classRow.name} after ${deadline}: ${reason}. Reply before ${graceEnd}.`,
    action_url: '/admin/department-admin/attendance',
    reference_id: row.id,
  });
  res.status(201).json({ success: true, data: row });
});

// @route GET /api/v1/attendance/first-hour/today  (HOD: hours of the department's classes and staff)
export const getFirstHourToday = asyncHandler(async (req, res) => {
  const date = todayLocal();
  const departmentId = req.user.department_id;
  const [hours, marked, requests, away, holiday] = await Promise.all([
    hoursOf(date, '(c.department_id = :departmentId OR f.department_id = :departmentId)', { departmentId }),
    select(`SELECT class_id AS classId, subject_id AS subjectId, period_slot_id AS periodSlotId, COUNT(*) AS students,
                   SUM(remarks LIKE 'Auto-marked absent%' AND is_modified = 0) AS automatic
              FROM student_attendance WHERE attendance_date = :date AND approval_status <> 'draft'
             GROUP BY class_id, subject_id, period_slot_id`, { date }),
    FirstHourPermission.findAll({ where: { attendance_date: date }, raw: true }),
    awayFaculty(date),
    isHoliday(date),
  ]);
  const same = (a, h) => a.class_id === h.classId && a.subject_id === h.subjectId && a.period_slot_id === h.periodSlotId;
  res.json({
    success: true,
    data: {
      date,
      holiday,
      hours: (holiday ? [] : hours).filter((h) => h.rule).map(({ rule, ...h }) => {
        const request = requests.find((r) => same(r, h) && r.faculty_id === h.facultyId);
        const rows = marked.find((m) => m.classId === h.classId && m.subjectId === h.subjectId && m.periodSlotId === h.periodSlotId);
        return {
          ...h,
          deadline: rule.deadline,
          graceEnd: rule.graceEnd,
          state: windowState(date, rule),
          away: away.has(h.facultyId),
          canEnter: h.departmentId === departmentId,
          markedStudents: Number(rows?.students || 0),
          automatic: Number(rows?.automatic || 0) > 0,
          permission: request?.status || null,
          reason: request?.reason || null,
        };
      }),
    },
  });
});

// @route PATCH /api/v1/attendance/first-hour/permission  (HOD allows or refuses, with or without a request)
export const decideFirstHourPermission = asyncHandler(async (req, res) => {
  const ids = await hourFrom(req.body);
  const { classId, subjectId, periodSlotId, classRow } = ids;
  const facultyId = Number(req.body.facultyId);
  const { action } = req.body;
  if (!facultyId || !['approve', 'reject'].includes(action)) throw new ErrorResponse("facultyId and action 'approve' or 'reject' are required", 400);

  const date = todayLocal();
  const hour = await timetabled(date, ids, facultyId);
  // the HOD of the staff member's department, or of the class's department
  const staff = await Faculty.findByPk(facultyId, { attributes: ['faculty_id', 'department_id', 'role_id'], raw: true });
  if (!staff || !(isSameDepartment(req.user, staff.department_id) || isSameDepartment(req.user, classRow.department_id))) {
    throw new ErrorResponse('This request belongs to another department', 403);
  }
  if (!hour?.rule) throw new ErrorResponse("That is not this faculty member's hour today", 400);
  const { graceEnd } = hour.rule;
  if (windowState(date, hour.rule) === 'closed') throw new ErrorResponse(`The permission time ended at ${graceEnd}. The attendance can only be entered by the class's HOD.`, 400);

  const key = { attendance_date: date, class_id: classId, subject_id: subjectId, period_slot_id: periodSlotId, faculty_id: facultyId };
  const decision = { status: action === 'approve' ? 'approved' : 'rejected', decided_by: ownId(req), decided_at: new Date() };
  const existing = await FirstHourPermission.findOne({ where: key });
  const row = existing
    ? await existing.update(decision)
    : await FirstHourPermission.create({ ...key, reason: 'Allowed by HOD', ...decision });

  await PushNotification.create({
    ...staffRecipient(facultyId, staff.role_id),
    department_id: staff.department_id,
    category: 'attendance_approval',
    title: `Attendance permission ${decision.status}: ${classRow.name} hour ${hour.hour}`,
    message: action === 'approve'
      ? `You may enter hour ${hour.hour} attendance for ${classRow.name} until ${graceEnd} today.`
      : `Your request for ${classRow.name} hour ${hour.hour} was rejected by the HOD.`,
    action_url: '/faculty/attendance',
    reference_id: row.id,
  });
  res.json({ success: true, data: row });
});

// @route GET /api/v1/attendance/first-hour/roster  (HOD: students to mark, with what is saved)
export const getFirstHourRoster = asyncHandler(async (req, res) => {
  const { classId, subjectId, periodSlotId, classRow } = await hourFrom(req.query);
  const asked = parseDateOnly(req.query.date) || todayLocal();
  const hodHere = req.user.role === 'department-admin' && isSameDepartment(req.user, classRow.department_id);
  // other staff only get the list while the class is in its internal exams, for today
  if (!hodHere && !(asked === todayLocal() && await inExamPeriod(classId, asked))) {
    throw new ErrorResponse('This class belongs to another department', 403);
  }
  // a pending hour of an earlier day is entered from the same list
  const date = parseDateOnly(req.query.date) || todayLocal();
  if (date > todayLocal()) throw new ErrorResponse('Attendance cannot be marked for a future date', 400);
  // a lab hour lists only the batch timetabled in it
  const hours = await hoursOf(date, 'c.id = :classId AND s.id = :subjectId AND tms.period_slot_id = :periodSlotId', { classId, subjectId, periodSlotId });
  const groups = [...new Set(hours.map((h) => h.labGroup).filter(Boolean))];
  const batched = groups.length && await models.Student.count({ where: { classId, lab_group: { [Op.ne]: null } } });
  const students = await select(
    `SELECT sp.id AS studentId, sp.rollNumber, TRIM(CONCAT(sp.firstName, ' ', COALESCE(sp.lastName, ''))) AS name, sa.status
       FROM student_profile sp
       LEFT JOIN student_attendance sa ON sa.student_id = sp.id AND sa.class_id = sp.classId AND sa.subject_id = :subjectId
            AND sa.period_slot_id = :periodSlotId AND sa.attendance_date = :date
      WHERE sp.classId = :classId AND sp.status = 'active' ${batched ? 'AND sp.lab_group IN (:groups)' : ''}
      ORDER BY sp.rollNumber`,
    { classId, subjectId, periodSlotId, date, groups }
  );
  res.json({ success: true, data: students });
});

// @route GET /api/v1/attendance/pending-hours
// HOD: the department's classes. Faculty: their own hours and the classes they are in charge of.
export const getPendingHours = asyncHandler(async (req, res) => {
  const hod = req.user.role === 'department-admin';
  const rows = await pendingHours(
    hod
      ? 'c.department_id = :departmentId'
      : `(p.faculty_id = :facultyId OR p.class_id IN (SELECT class_id FROM class_incharges WHERE faculty_id = :facultyId AND status = 'active'))`,
    hod ? { departmentId: req.user.department_id } : { facultyId: ownId(req) });
  res.json({ success: true, data: rows.map((row) => ({ ...row, canEnter: hod })) });
});
