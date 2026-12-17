// Data for the Principal portal. Principal and Executive Admin (and Super Admin) read and write;
// the Vice Principal and Secretary only read. An HOD gets the same pages limited to their own department.
import express from 'express';
import XLSX from 'xlsx';
import { headerRows } from '../utils/collegeHeader.js';
import { sequelize } from '../config/db.js';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { parseDateOnly, todayLocal, weekdayOf } from '../utils/dates.js';
import { PrincipalEvent, CATEGORIES } from '../services/principalEvents.js';
import { getDailyAttendanceSummary } from '../controllers/admin/executive.controller.js';

import { listCollegeCoursePlans, getCollegeCoursePlan, verifyCoursePlan } from '../controllers/faculty/coursePlan.controller.js';

const router = express.Router();
router.use(protect);
const viewers = authorize('executiveadmin', 'superadmin', 'secretary', 'department-admin');
const editors = authorize('executiveadmin', 'superadmin', 'department-admin');
router.use(viewers);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  // the department an HOD is held to; null means the whole college. No department on the record shows nothing.
  req.dept = req.user.role === 'department-admin' ? Number(req.user.department_id) || -1 : null;
  next();
});
// adds "this department only" to a query when the caller is an HOD
const only = (req, column, word = 'AND') => (req.dept ? `${word} ${column} = :dept` : '');

const select = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const dateOf = (value) => {
  const date = value ? parseDateOnly(value) : todayLocal();
  if (!date) throw new ErrorResponse('A valid date (YYYY-MM-DD) is required', 400);
  return date;
};

// ---------- students ----------
const STUDENTS = `
  SELECT p.id, p.studentId regNo, COALESCE(NULLIF(p.rollNumber, ''), p.studentId) rollNo,
         COALESCE(NULLIF(TRIM(CONCAT_WS(' ', p.firstName, p.lastName)), ''), p.Name) name,
         CASE p.gender WHEN 'male' THEN 'Male' WHEN 'female' THEN 'Female' ELSE 'Not recorded' END gender,
         d.short_name department, COALESCE(b.short_name, '') branch,
         IF(CAST(SUBSTRING(p.batch, 6) AS UNSIGNED) - CAST(LEFT(p.batch, 4) AS UNSIGNED) = 2, 'M.E.', IF(COALESCE(b.full_name, d.full_name) LIKE 'B.Tech%', 'B.Tech', 'B.E.')) programme,
         ELT(GREATEST(1, LEAST(4, CEIL(p.semester / 2))), 'I', 'II', 'III', 'IV') year, p.semester,
         COALESCE(NULLIF(c.section, ''), '-') section, p.classId, p.batch, p.status, p.phone, p.email,
         COALESCE(p.admissionNo, '') admissionNo
  FROM student_profile p
  LEFT JOIN departments d ON d.id = p.departmentId
  LEFT JOIN departments b ON b.id = p.branch_department_id
  LEFT JOIN classes c ON c.id = p.classId`;

// course plans of every department (not for HODs: they have their own page)
const planViewers = authorize('executiveadmin', 'superadmin', 'secretary');
router.get('/course-plans', planViewers, listCollegeCoursePlans);
router.get('/course-plans/:assignmentId', planViewers, getCollegeCoursePlan);
router.route('/course-plans/:assignmentId/verify').put(planViewers, verifyCoursePlan).delete(planViewers, verifyCoursePlan);

router.get('/students', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await select(`${STUDENTS} ${only(req, 'p.departmentId', 'WHERE')} ORDER BY d.short_name, p.semester, rollNo`, { dept: req.dept }) });
}));

router.get('/students/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const [student] = await select(`${STUDENTS} WHERE p.id = :id ${only(req, 'p.departmentId')}`, { id, dept: req.dept });
  if (!student) throw new ErrorResponse('Student not found', 404);
  const [[bio], [more], attendance] = await Promise.all([
    // no Aadhaar number: it is not needed to look a student up
    select(`SELECT dateOfBirth, bloodGroup, nationality, religion, category, motherTongue, residenceType, alternatePhone,
                   address, permanentAddress, parentinfo, previousEducation, scholarshipDetails
            FROM student_bio WHERE studentId = :id`, { id }),
    select('SELECT admissionDate, admissionType, emisNo, photo FROM student_profile WHERE id = :id', { id }),
    select(`SELECT s.subject_code code, s.subject_name subject, a.semester,
                   COUNT(*) total, SUM(a.status IN ('present','late')) present, SUM(a.status = 'absent') absent,
                   SUM(a.status IN ('od','duty_leave')) od, SUM(a.status = 'medical_leave') medical
            FROM student_attendance a LEFT JOIN subjects s ON s.id = a.subject_id
            WHERE a.student_id = :id AND a.approval_status <> 'draft'
            GROUP BY a.subject_id, s.subject_code, s.subject_name, a.semester ORDER BY a.semester DESC, s.subject_code`, { id }),
  ]);
  res.json({ success: true, data: { ...student, ...more, bio: bio || {}, attendance } });
}));

// ---------- semester results ----------
// Pass counts for the result-analysis table (department x year), from the marks MarkHub writes into student_marks.
// A student passes a semester when none of that semester's subjects is fail/absent/withheld; one without a
// published result yet is "registered" but not "received". ponytail: arrear re-attempts count as separate rows.
router.get('/results', asyncHandler(async (req, res) => {
  const rows = await select(`
    SELECT IF(CAST(SUBSTRING(p.batch, 6) AS UNSIGNED) - CAST(LEFT(p.batch, 4) AS UNSIGNED) = 2, 'M.E.', IF(COALESCE(b.full_name, d.full_name) LIKE 'B.Tech%', 'B.Tech', 'B.E.')) programme,
           COALESCE(b.short_name, d.short_name) department, CEIL(r.semester / 2) year,
           COUNT(*) registered, SUM(r.waiting = 0) received, SUM(r.waiting = 0 AND r.failed = 0) passed
    FROM (SELECT studentId, semester, MAX(status IN ('fail','absent','withheld')) failed, MAX(status IN ('pending','withheld')) waiting
          FROM student_marks ${req.query.semester ? 'WHERE semester = :semester' : ''} GROUP BY studentId, semester) r
    JOIN student_profile p ON p.id = r.studentId
    JOIN departments d ON d.id = p.departmentId
    LEFT JOIN departments b ON b.id = p.branch_department_id
    WHERE 1 = 1 ${only(req, 'p.departmentId')}
    GROUP BY programme, department, CEIL(r.semester / 2) ORDER BY programme, department, year`,
  { semester: Number(req.query.semester) || null, dept: req.dept });
  res.json({ success: true, data: rows.map((r) => ({ ...r, year: Number(r.year), registered: Number(r.registered), received: Number(r.received), passed: Number(r.passed) })) });
}));

// ---------- attendance ----------
// One status per student for the day, from the hours marked: OD when at least half are OD,
// otherwise present when at least half were attended, otherwise absent.
router.get('/attendance', asyncHandler(async (req, res) => {
  const date = dateOf(req.query.date);
  const type = ['theory', 'lab'].includes(req.query.type) ? req.query.type : null;
  const [rows, [last]] = await Promise.all([
    // the class and year are those the hours were marked in, so past days stay right after a promotion
    select(`SELECT a.student_id id, MAX(a.class_id) classId, MAX(d.short_name) department, MAX(c.name) className,
                   MAX(COALESCE(NULLIF(c.section, ''), '-')) section,
                   ELT(GREATEST(1, LEAST(4, CEIL(MAX(a.semester) / 2))), 'I', 'II', 'III', 'IV') year,
                   COUNT(*) marked, SUM(a.status IN ('present','late','od','duty_leave')) attended,
                   SUM(a.status IN ('od','duty_leave')) od
            FROM student_attendance a LEFT JOIN classes c ON c.id = a.class_id LEFT JOIN departments d ON d.id = c.department_id
            ${req.dept ? 'JOIN student_profile p ON p.id = a.student_id AND p.departmentId = :dept' : ''}
            WHERE a.attendance_date = :date AND a.approval_status <> 'draft' ${type ? 'AND a.session_type = :type' : ''}
            GROUP BY a.student_id`, { date, type, dept: req.dept }),
    select(`SELECT DATE_FORMAT(MAX(a.attendance_date), '%Y-%m-%d') day FROM student_attendance a
            ${req.dept ? 'JOIN student_profile p ON p.id = a.student_id AND p.departmentId = :dept' : ''}
            WHERE a.approval_status <> 'draft'`, { dept: req.dept }),
  ]);
  const students = Object.fromEntries(rows.map(({ id, marked, attended, od, ...where }) => [id,
    { ...where, status: od * 2 >= marked ? 'OD' : attended * 2 >= marked ? 'Present' : 'Absent' }]));
  res.json({ success: true, data: { date, lastMarked: last?.day || null, students } });
}));

// Class-wise submission for the day (the same figures the executive pages use)
router.get('/classes', asyncHandler(async (req, res) => {
  if (req.dept) {
    const [own] = await select('SELECT short_name FROM departments WHERE id = :dept', { dept: req.dept });
    const send = res.json.bind(res);
    res.json = (body) => send(body.success
      ? { success: true, data: { yearSectionWise: body.data.yearSectionWise.filter((c) => c.department === own?.short_name) } }
      : body);
  }
  await getDailyAttendanceSummary(req, res);
}));

// Hour by hour for one class: what was timetabled and what was marked
router.get('/attendance/hours', asyncHandler(async (req, res) => {
  const date = dateOf(req.query.date);
  const classId = Number(req.query.classId) || 0;
  if (req.dept && !(await select('SELECT id FROM classes WHERE id = :classId AND department_id = :dept', { classId, dept: req.dept })).length) {
    throw new ErrorResponse('Class not found', 404);
  }
  const rows = await select(
    `SELECT h.periodSlotId, ps.period_number hour, s.subject_code code, s.subject_name subject, f.Name faculty,
            m.present, m.absent, m.od, m.total
     FROM (
       SELECT tms.period_slot_id periodSlotId, COALESCE(o.substitute_subject_id, tms.subject_id) subjectId,
              COALESCE(o.substitute_faculty_id, tms.faculty_id) facultyId
         FROM timetable_master tm
         JOIN timetable_master_slots tms ON tms.master_id = tm.id AND tms.day = :day
         LEFT JOIN timetable_overlay o ON o.master_id = tm.id AND DATE(o.overlay_date) = :date
               AND o.period_slot_id = tms.period_slot_id AND o.status = 'active'
        WHERE tm.status = 'active' AND tm.class_id = :classId
       UNION
       SELECT period_slot_id, subject_id, faculty_id FROM student_attendance
        WHERE class_id = :classId AND attendance_date = :date AND approval_status <> 'draft'
     ) h
     JOIN period_slots ps ON ps.id = h.periodSlotId AND ps.slot_type = 'teaching'
     LEFT JOIN subjects s ON s.id = h.subjectId
     LEFT JOIN faculty_profiles f ON f.faculty_id = h.facultyId
     LEFT JOIN (
       SELECT period_slot_id, subject_id, SUM(status IN ('present','late')) present, SUM(status IN ('absent','medical_leave')) absent,
              SUM(status IN ('od','duty_leave')) od, COUNT(*) total
         FROM student_attendance WHERE class_id = :classId AND attendance_date = :date AND approval_status <> 'draft'
        GROUP BY period_slot_id, subject_id
     ) m ON m.period_slot_id = h.periodSlotId AND m.subject_id = h.subjectId
     WHERE h.subjectId IS NOT NULL
     ORDER BY ps.period_number, s.subject_code`, { date, classId, day: weekdayOf(date) });
  res.json({ success: true, data: rows });
}));

// ---------- faculty ----------
const FACULTY = `
  SELECT f.faculty_id id, f.faculty_college_code code, f.Name name, d.short_name department, f.designation,
         f.educational_qualification qualification, CASE f.status WHEN 'retired' THEN 'Inactive' WHEN 'on_leave' THEN 'On leave' ELSE 'Active' END status,
         IF(f.staff_type = 'non_teaching', 'Non-teaching', 'Teaching') type, f.email, f.phone_number phone, f.gender
  FROM faculty_profiles f LEFT JOIN departments d ON d.id = f.department_id`;

router.get('/faculty', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await select(`${FACULTY} ${only(req, 'f.department_id', 'WHERE')} ORDER BY d.short_name, f.Name`, { dept: req.dept }) });
}));

router.get('/faculty/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const [person] = await select(`${FACULTY} WHERE f.faculty_id = :id ${only(req, 'f.department_id')}`, { id, dept: req.dept });
  if (!person) throw new ErrorResponse('Faculty member not found', 404);
  const [[more], subjects] = await Promise.all([
    // no Aadhaar or PAN numbers
    select(`SELECT phd_status phd, DATE_FORMAT(date_of_birth, '%Y-%m-%d') dateOfBirth, DATE_FORMAT(date_of_joining, '%Y-%m-%d') dateOfJoining,
                   blood_group bloodGroup, perm_address permanentAddress, curr_address currentAddress, AICTE_ID aicte,
                   Anna_University_ID annaUniversity, profile_image_url photo
            FROM faculty_profiles WHERE faculty_id = :id`, { id }),
    select(`SELECT s.subject_code code, s.subject_name subject, c.name className, a.semester, a.academic_year academicYear, a.status
            FROM faculty_subject_assignments a LEFT JOIN subjects s ON s.id = a.subject_id LEFT JOIN classes c ON c.id = a.class_id
            WHERE a.faculty_id = :id ORDER BY a.academic_year DESC, a.semester DESC`, { id }),
  ]);
  res.json({ success: true, data: { ...person, ...more, subjects } });
}));

// ---------- search from the top bar ----------
router.get('/search', asyncHandler(async (req, res) => {
  const text = String(req.query.q || '').trim().slice(0, 60);
  if (text.length < 2) return res.json({ success: true, data: [] });
  const like = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  const data = await select(
    `(SELECT 'Student' kind, p.id, TRIM(CONCAT_WS(' ', p.firstName, p.lastName)) name, CONCAT_WS(' · ', p.studentId, d.short_name) detail
        FROM student_profile p LEFT JOIN departments d ON d.id = p.departmentId
       WHERE (CONCAT_WS(' ', p.firstName, p.lastName) LIKE :like OR p.studentId LIKE :like OR p.rollNumber LIKE :like OR p.phone LIKE :like OR p.email LIKE :like)
             ${only(req, 'p.departmentId')}
       LIMIT 8)
     UNION ALL
     (SELECT 'Faculty', f.faculty_id, f.Name, CONCAT_WS(' · ', f.faculty_college_code, d.short_name)
        FROM faculty_profiles f LEFT JOIN departments d ON d.id = f.department_id
       WHERE (f.Name LIKE :like OR f.faculty_college_code LIKE :like OR f.phone_number LIKE :like OR f.email LIKE :like) ${only(req, 'f.department_id')} LIMIT 6)
     ${req.dept ? '' : `UNION ALL
     (SELECT 'Support staff', s.id, s.name, CONCAT_WS(' · ', s.designation, s.department)
        FROM support_staff s WHERE s.name LIKE :like OR s.phone LIKE :like OR s.staff_code LIKE :like LIMIT 4)`}`, { like, dept: req.dept });
  res.json({ success: true, data });
}));

// ---------- Excel download of a table the page is showing ----------
router.post('/export', asyncHandler(async (req, res) => {
  const { head, rows } = req.body || {};
  if (!Array.isArray(head) || !head.length || !Array.isArray(rows) || rows.length > 20000) throw new ErrorResponse('Nothing to export', 400);
  // plain values only, so a cell can never be read as a formula
  const cell = (v) => (typeof v === 'number' ? v : String(v ?? ''));
  const sheet = XLSX.utils.aoa_to_sheet([...headerRows, head.map(cell), ...rows.map((r) => (Array.isArray(r) ? r.map(cell) : []))]);
  sheet['!cols'] = head.map(() => ({ wch: 20 }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Report');
  res.attachment('report.xlsx').send(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
}));

// ---------- activity planner ----------
const values = (body) => Object.fromEntries(['title', 'category', 'event_date', 'start_time', 'venue', 'notes']
  .filter((f) => f in body).map((f) => [f, String(body[f] ?? '').trim() || null]));
const save = async (write) => {
  try {
    return await write();
  } catch (error) {
    if (error.name === 'SequelizeValidationError') throw new ErrorResponse(error.errors[0].message, 400);
    throw error;
  }
};
// the event to change: an HOD may only touch their own department's events
const find = async (req) => {
  const event = await PrincipalEvent.findByPk(req.params.id);
  if (!event) throw new ErrorResponse('Event not found', 404);
  if (req.dept && event.department_id !== req.dept) throw new ErrorResponse('Only the college office can change this event', 403);
  return event;
};

router.get('/events', asyncHandler(async (req, res) => {
  const [events, holidays] = await Promise.all([
    // an HOD sees college events and their own department's
    select(`SELECT e.id, e.title, e.category, e.event_date, e.start_time, e.venue, e.notes, e.department_id, d.short_name department
            FROM principal_events e LEFT JOIN departments d ON d.id = e.department_id
            ${req.dept ? 'WHERE e.department_id IS NULL OR e.department_id = :dept' : ''}
            ORDER BY e.event_date, e.start_time`, { dept: req.dept }),
    select("SELECT DATE_FORMAT(date, '%Y-%m-%d') date, name FROM holidays ORDER BY date"),
  ]);
  res.json({ success: true, categories: CATEGORIES, data: { events, holidays } });
}));

router.post('/events', editors, asyncHandler(async (req, res) => {
  const data = await save(() => PrincipalEvent.create({ ...values(req.body), department_id: req.dept, created_by: req.user.name || req.user.Name || null }));
  res.status(201).json({ success: true, data });
}));

router.put('/events/:id', editors, asyncHandler(async (req, res) => {
  const event = await find(req);
  const next = values(req.body);
  // a moved event is reminded again
  if (next.event_date && next.event_date !== event.event_date) Object.assign(next, { reminded_eve: false, reminded_day: false });
  res.json({ success: true, data: await save(() => event.update(next)) });
}));

router.delete('/events/:id', editors, asyncHandler(async (req, res) => {
  await (await find(req)).destroy();
  res.json({ success: true, data: {} });
}));

export default router;
