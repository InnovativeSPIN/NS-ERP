// The HOD's internal exam schedule, coaching hand-overs and exam-day marking list.
import { Op } from 'sequelize';
import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { sequelize } from '../../config/db.js';
import { models } from '../../models/index.js';
import { todayLocal, parseDateOnly } from '../../utils/dates.js';
import { hoursOf, isHoliday, staffRecipient } from '../../utils/attendanceHours.js';
import { InternalExamCycle, InternalExam, CoachingHour, planCoaching, dropCoaching } from '../../utils/internalExams.js';

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const ownId = (req) => req.user.faculty_id || req.user.id;
const isHod = (req) => req.user.role === 'department-admin';

const ownCycle = async (req, id) => {
  const cycle = await InternalExamCycle.findByPk(id);
  if (!cycle || cycle.department_id !== req.user.department_id) throw new ErrorResponse('Exam schedule not found', 404);
  return cycle;
};

// @route GET /api/v1/attendance/internal-exams  (HOD)
export const listCycles = asyncHandler(async (req, res) => {
  const d = req.user.department_id;
  const [cycles, exams, semesters, subjects] = await Promise.all([
    InternalExamCycle.findAll({ where: { department_id: d }, order: [['from_date', 'DESC']], raw: true }),
    select(`SELECT e.id, e.cycle_id AS cycleId, e.exam_date AS date, e.ends_after_hour AS endsAfterHour, s.subject_code AS subjectCode,
                   s.subject_name AS subjectName
              FROM internal_exams e JOIN internal_exam_cycles x ON x.id = e.cycle_id JOIN subjects s ON s.id = e.subject_id
             WHERE x.department_id = :d ORDER BY e.exam_date`, { d }),
    select(`SELECT semester, GROUP_CONCAT(name ORDER BY name SEPARATOR ', ') AS classes FROM classes
             WHERE department_id = :d AND status = 'active' AND semester IS NOT NULL GROUP BY semester ORDER BY semester`, { d }),
    // what the department's classes are taught, including subjects of other departments
    select(`SELECT DISTINCT c.semester, s.id, s.subject_code AS code, s.subject_name AS name
              FROM classes c JOIN timetable_master m ON m.class_id = c.id AND m.status = 'active'
              JOIN timetable_master_slots t ON t.master_id = m.id JOIN subjects s ON s.id = t.subject_id
             WHERE c.department_id = :d AND c.status = 'active'
             UNION SELECT s.semester, s.id, s.subject_code, s.subject_name FROM subjects s WHERE s.department_id = :d
             ORDER BY code`, { d }),
  ]);
  res.json({
    success: true,
    data: { cycles: cycles.map((c) => ({ ...c, exams: exams.filter((e) => e.cycleId === c.id) })), semesters, subjects },
  });
});

// @route POST /api/v1/attendance/internal-exams  (HOD)
export const createCycle = asyncHandler(async (req, res) => {
  const semester = Number(req.body.semester);
  const number = Number(req.body.number);
  const from = parseDateOnly(req.body.fromDate);
  const to = parseDateOnly(req.body.toDate);
  if (!semester || ![1, 2].includes(number) || !from || !to) throw new ErrorResponse('Choose the class year, internal 1 or 2, and both dates', 400);
  if (from > to) throw new ErrorResponse('The start date is after the end date', 400);
  const nearby = await InternalExamCycle.findAll({ where: { department_id: req.user.department_id, semester }, raw: true });
  const close = nearby.filter((c) => Math.abs(new Date(c.to_date) - new Date(to)) <= 180 * 86400000);
  if (close.some((c) => c.number === number)) throw new ErrorResponse(`Internal ${number} is already scheduled for this class. Delete it to change the dates.`, 409);
  if (close.some((c) => (c.number < number ? from <= c.to_date : to >= c.from_date))) {
    throw new ErrorResponse('Internal 2 must come after Internal 1', 400);
  }
  const cycle = await InternalExamCycle.create({
    department_id: req.user.department_id, semester, number, from_date: from, to_date: to, created_by: ownId(req),
  });
  res.status(201).json({ success: true, data: cycle });
});

// @route DELETE /api/v1/attendance/internal-exams/:id  (HOD)
export const deleteCycle = asyncHandler(async (req, res) => {
  const cycle = await ownCycle(req, req.params.id);
  const exams = await InternalExam.findAll({ where: { cycle_id: cycle.id }, attributes: ['id'], raw: true });
  await dropCoaching(exams.map((e) => e.id));
  await InternalExam.destroy({ where: { cycle_id: cycle.id } });
  await cycle.destroy();
  res.json({ success: true });
});

// @route POST /api/v1/attendance/internal-exams/:id/exams  (HOD)
export const addExam = asyncHandler(async (req, res) => {
  const cycle = await ownCycle(req, req.params.id);
  const date = parseDateOnly(req.body.date);
  const subjectId = Number(req.body.subjectId);
  const endsAfterHour = Number(req.body.endsAfterHour) || 3;
  if (!date || !subjectId) throw new ErrorResponse('Choose the exam date and subject', 400);
  if (date < cycle.from_date || date > cycle.to_date) throw new ErrorResponse('The exam date is outside the exam duration', 400);
  if (await isHoliday(date)) throw new ErrorResponse('That date is a Sunday or holiday', 400);
  if (endsAfterHour < 1 || endsAfterHour > 7) throw new ErrorResponse('The exam must end after hour 1 to 7', 400);
  if (!await models.Subject.findByPk(subjectId, { attributes: ['id'] })) throw new ErrorResponse('Subject not found', 404);
  if (await InternalExam.findOne({ where: { cycle_id: cycle.id, exam_date: date } })) throw new ErrorResponse('There is already an exam on that date', 409);
  const exam = await InternalExam.create({ cycle_id: cycle.id, exam_date: date, subject_id: subjectId, ends_after_hour: endsAfterHour });
  await planCoaching(cycle.id);

  const rows = await CoachingHour.findAll({ where: { exam_id: exam.id }, raw: true });
  for (const facultyId of new Set(rows.map((r) => r.faculty_id).filter(Boolean))) {
    const staff = await models.Faculty.findByPk(facultyId, { attributes: ['role_id', 'department_id'], raw: true });
    await models.PushNotification.create({
      ...staffRecipient(facultyId, staff.role_id), department_id: staff.department_id, category: 'hour_alteration',
      title: 'Coaching classes assigned',
      message: `You have ${rows.filter((r) => r.faculty_id === facultyId).length} coaching hour(s) on ${rows[0].coaching_date}.`,
      action_url: '/faculty/attendance',
    });
  }
  res.status(201).json({ success: true, data: { exam, coachingHours: rows.length, needStaff: rows.filter((r) => !r.faculty_id).length } });
});

// @route DELETE /api/v1/attendance/internal-exams/exams/:id  (HOD)
export const deleteExam = asyncHandler(async (req, res) => {
  const exam = await InternalExam.findByPk(req.params.id);
  if (!exam) throw new ErrorResponse('Exam not found', 404);
  await ownCycle(req, exam.cycle_id);
  await dropCoaching([exam.id]);
  await exam.destroy();
  await planCoaching(exam.cycle_id);
  res.json({ success: true });
});

// @route PATCH /api/v1/attendance/internal-exams/coaching/:id
// The staff member holding a coaching hour hands it to a colleague. The HOD can give or cancel any of them.
export const updateCoaching = asyncHandler(async (req, res) => {
  const row = await CoachingHour.findByPk(req.params.id);
  if (!row) throw new ErrorResponse('Coaching class not found', 404);
  const classRow = await models.Class.findByPk(row.class_id, { attributes: ['name', 'department_id'], raw: true });
  const hod = isHod(req) && classRow.department_id === req.user.department_id;
  if (!hod && row.faculty_id !== ownId(req)) throw new ErrorResponse('This is not your coaching class', 403);
  if (!hod && row.coaching_date < todayLocal()) throw new ErrorResponse('A past coaching class can only be changed by the HOD', 403);

  if (req.body.cancelled !== undefined) {
    if (!hod) throw new ErrorResponse('Only the HOD can cancel a coaching class', 403);
    await row.update({ cancelled: Boolean(req.body.cancelled) });
    return res.json({ success: true, data: row });
  }

  const facultyId = Number(req.body.facultyId);
  const reason = String(req.body.reason ?? '').trim().slice(0, 200);
  if (!facultyId || facultyId === row.faculty_id) throw new ErrorResponse('Choose another staff member', 400);
  if (!hod && !reason) throw new ErrorResponse('Give the reason for handing it over', 400);
  const staff = await models.Faculty.findOne({
    where: { faculty_id: facultyId, status: 'active' }, attributes: ['faculty_id', 'role_id', 'department_id'], raw: true,
  });
  if (!staff) throw new ErrorResponse('Staff member not found', 404);
  if (await CoachingHour.findOne({ where: { faculty_id: facultyId, coaching_date: row.coaching_date, period_slot_id: row.period_slot_id, cancelled: false, id: { [Op.ne]: row.id } } })) {
    throw new ErrorResponse('That staff member is coaching another class this hour', 409);
  }
  const type = ['Leave', 'On Duty', 'Other'].includes(req.body.reasonType) ? req.body.reasonType : 'Other';
  await row.update({ faculty_id: facultyId, note: null, handover_reason: reason ? `${type}: ${reason}` : 'Assigned by HOD' });
  await models.PushNotification.create({
    ...staffRecipient(facultyId, staff.role_id), department_id: staff.department_id, category: 'hour_alteration',
    title: 'Coaching class assigned', message: `${classRow.name}, ${row.coaching_date}, hour ${row.hour}.`, action_url: '/faculty/attendance',
  });
  res.json({ success: true, data: row });
});

// @route GET /api/v1/attendance/exam-day-hours
// Today's timetable of every class inside its internal exam dates: any staff member may mark these.
export const getExamDayHours = asyncHandler(async (req, res) => {
  const date = todayLocal();
  if (await isHoliday(date)) return res.json({ success: true, data: [] });
  const hours = await hoursOf(date,
    'EXISTS (SELECT 1 FROM internal_exam_cycles x WHERE x.department_id = c.department_id AND x.semester = c.semester AND :dateStr BETWEEN x.from_date AND x.to_date)');
  const marked = hours.length ? await select(
    `SELECT DISTINCT class_id AS classId, period_slot_id AS periodSlotId, marked_by AS markedBy FROM student_attendance
      WHERE attendance_date = :date AND approval_status <> 'draft'`, { date }) : [];
  res.json({
    success: true,
    data: hours.map((h) => {
      const done = marked.find((m) => m.classId === h.classId && m.periodSlotId === h.periodSlotId);
      return {
        classId: h.classId, className: h.className, subjectId: h.subjectId, subjectCode: h.subjectCode, periodSlotId: h.periodSlotId,
        facultyId: h.facultyId, facultyName: h.facultyName, hour: h.hour, labGroup: h.labGroup,
        marked: Boolean(done), mine: done?.markedBy === ownId(req),
      };
    }).sort((a, b) => a.className.localeCompare(b.className) || a.hour - b.hour),
  });
});
