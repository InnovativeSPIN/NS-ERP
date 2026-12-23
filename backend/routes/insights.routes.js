// Live data for the reports, performance, query and exam screens (previously fixed sample text).
import express from 'express';
import fs from 'fs';
import path from 'path';
import { Op } from 'sequelize';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { todayLocal } from '../utils/dates.js';
import { notify } from '../utils/webPush.js';
import { models, sequelize } from '../models/index.js';
import { seesPast, currentSql, resultsSql, limit, paperSql, dutySql } from '../utils/pastRecords.js';
import { medicalStudents, minimumFor } from '../utils/attendanceRules.js';

const router = express.Router();
router.use(protect);

const STAFF = ['faculty', 'department-admin', 'superadmin', 'executiveadmin', 'academicadmin', 'secretary', 'exam-cell-admin'];
const roleOf = (user) => String(user.role?.role_name || user.role || '').toLowerCase().replace(/-/g, '');
const run = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const num = (v) => Number(v) || 0;
const PRESENT = "('present','late','od','duty_leave')";

// Which classes may this person see: their own (faculty), their department (HOD), or everything.
async function scopeClasses(user) {
  const role = roleOf(user);
  if (role === 'faculty') {
    return run(`SELECT id, name, department_id FROM classes WHERE id IN (
      SELECT class_id FROM faculty_subject_assignments WHERE faculty_id = :f AND status = 'active'
      UNION SELECT class_id FROM class_incharges WHERE faculty_id = :f AND status = 'active') AND status = 'active'`, { f: user.faculty_id });
  }
  if (role === 'departmentadmin') return run("SELECT id, name, department_id FROM classes WHERE department_id = :d AND status = 'active'", { d: user.department_id });
  return run("SELECT id, name, department_id FROM classes WHERE status = 'active'");
}

router.get('/reports', authorize(...STAFF), asyncHandler(async (req, res) => {
  const classes = await scopeClasses(req.user);
  const ids = classes.length ? classes.map((c) => c.id) : [0];
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : null;
  const inMonth = month ? "AND DATE_FORMAT(a.attendance_date, '%Y-%m') = :month" : '';
  const p = { ids, month };
  // without access to past records, every figure is for the current semester
  const only = (sql) => (seesPast(req.user) ? '' : `AND ${sql}`);
  const nowA = only(currentSql('a'));
  const nowI = only(currentSql('m', 'studentId'));
  const nowR = only(resultsSql('m'));

  const [attendance, months, performance, grades, perStudent, conducted, coverage, departments, counts] = await Promise.all([
    run(`SELECT c.name, ROUND(100 * SUM(a.status IN ${PRESENT}) / COUNT(*), 1) attendance FROM student_attendance a
         JOIN classes c ON c.id = a.class_id WHERE a.class_id IN (:ids) ${inMonth} ${nowA} GROUP BY c.id, c.name ORDER BY c.name`, p),
    run(`SELECT DISTINCT DATE_FORMAT(attendance_date, '%Y-%m') month FROM student_attendance a WHERE a.class_id IN (:ids) ${nowA} ORDER BY month DESC`, p),
    run(`SELECT CONCAT('Internal ', m.internalNumber) name, ROUND(AVG(m.totalScore), 1) avg FROM student_internal_marks m
         JOIN student_profile s ON s.id = m.studentId WHERE s.classId IN (:ids) AND m.status <> 'draft' ${nowI} GROUP BY m.internalNumber ORDER BY m.internalNumber`, p),
    run(`SELECT m.grade name, COUNT(*) value FROM student_marks m JOIN student_profile s ON s.id = m.studentId
         WHERE s.classId IN (:ids) AND m.grade IS NOT NULL ${nowR} GROUP BY m.grade ORDER BY AVG(m.gradePoints) DESC`, p),
    run(`SELECT s.id studentId, s.rollNumber rollNo, CONCAT(s.firstName, ' ', s.lastName) name, c.name className, COUNT(*) total, SUM(a.status IN ${PRESENT}) attended
         FROM student_attendance a JOIN student_profile s ON s.id = a.student_id JOIN classes c ON c.id = a.class_id
         WHERE a.class_id IN (:ids) ${inMonth} ${nowA} GROUP BY s.id, s.rollNumber, s.firstName, s.lastName, c.name`, p),
    run(`SELECT COUNT(DISTINCT a.attendance_date, a.period_slot_id, a.class_id) n FROM student_attendance a WHERE a.class_id IN (:ids) ${inMonth} ${nowA}`, p),
    run(`SELECT ROUND(100 * SUM(is_completed = 1) / NULLIF(COUNT(*), 0)) pct FROM course_lesson_plans WHERE class_id IN (:ids)`, p),
    run(`SELECT d.short_name dept,
           (SELECT COUNT(*) FROM student_profile s WHERE s.departmentId = d.id) students,
           (SELECT COUNT(*) FROM faculty_profiles f WHERE f.department_id = d.id AND f.status <> 'retired') faculty,
           (SELECT ROUND(100 * SUM(a.status IN ${PRESENT}) / COUNT(*), 1) FROM student_attendance a JOIN classes c ON c.id = a.class_id WHERE c.department_id = d.id ${nowA}) attendance,
           (SELECT ROUND(100 * SUM(m.status = 'pass') / COUNT(*), 1) FROM student_marks m JOIN student_profile s ON s.id = m.studentId WHERE s.departmentId = d.id ${nowR}) passRate
         FROM departments d ${roleOf(req.user) === 'departmentadmin' ? 'WHERE d.id = :dept' : ''} ORDER BY d.id`, { dept: req.user.department_id }),
    run('SELECT COUNT(*) students, (SELECT ROUND(AVG(totalScore)) FROM student_internal_marks m JOIN student_profile s ON s.id = m.studentId WHERE s.classId IN (:ids) AND m.status <> \'draft\' ' + nowI + ') avgScore FROM student_profile WHERE classId IN (:ids)', p),
  ]);

  const medical = await medicalStudents(perStudent.map((r) => r.studentId));
  const rows = perStudent.map((r) => ({ ...r, minimum: minimumFor(medical, r.studentId), pct: Math.round((100 * num(r.attended)) / num(r.total)) }));
  const short = rows.filter((r) => r.pct < r.minimum).sort((a, b) => a.pct - b.pct);
  const total = rows.reduce((n, r) => n + num(r.total), 0);
  const attended = rows.reduce((n, r) => n + num(r.attended), 0);
  const graded = departments.filter((d) => d.passRate !== null);

  res.json({
    success: true,
    data: {
      months: months.map((m) => m.month),
      attendance: attendance.map((a) => ({ name: a.name, attendance: num(a.attendance) })),
      performance: performance.map((a) => ({ name: a.name, avg: num(a.avg) })),
      grades: grades.map((g) => ({ name: g.name, value: num(g.value) })),
      shortage: short.slice(0, 25).map((r) => ({ rollNo: r.rollNo, name: r.name, className: r.className, attendance: r.pct, minimum: r.minimum, shortage: Math.ceil((r.minimum / 100) * num(r.total) - num(r.attended)) })),
      departments: departments.map((d) => ({ dept: d.dept, students: num(d.students), faculty: num(d.faculty), attendance: num(d.attendance), passRate: num(d.passRate) })),
      summary: {
        students: num(counts[0].students),
        faculty: departments.reduce((n, d) => n + num(d.faculty), 0),
        departments: departments.length,
        classes: classes.length,
        avgAttendance: total ? Math.round((100 * attended) / total) : 0,
        avgScore: num(counts[0].avgScore),
        classesConducted: num(conducted[0].n),
        syllabusCoverage: num(coverage[0].pct),
        internalAssessments: performance.length,
        shortageCount: short.length,
        avgClassStrength: classes.length ? Math.round(num(counts[0].students) / classes.length) : 0,
        passRate: graded.length ? Math.round(graded.reduce((n, d) => n + num(d.passRate), 0) / graded.length) : 0,
      },
    },
  });
}));

router.get('/staff-attendance', authorize('superadmin', 'executiveadmin', 'secretary'), asyncHandler(async (req, res) => {
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const count = (status) => `SUM(a.attendance_status = '${status}')`;
  const rows = await run(`SELECT f.Name name, d.short_name department, COUNT(*) marked, ${count('Present')} present, ${count('Absent')} absent,
      ${count('Late')} late, ${count('Half-Day')} halfDay, ${count('On-Leave')} onLeave, ${count('On-Duty')} onDuty
    FROM staff_attendance_entry a JOIN faculty_profiles f ON f.faculty_id = a.staff_id LEFT JOIN departments d ON d.id = f.department_id
    WHERE DATE_FORMAT(a.work_date, '%Y-%m') = :month
    GROUP BY f.faculty_id, f.Name, d.short_name ORDER BY d.short_name, f.Name`, { month });
  res.json({ success: true, data: { month, rows } });
}));

router.get('/academic-performance', authorize(...STAFF), asyncHandler(async (req, res) => {
  const rows = await run(`SELECT s.studentId regNum, CONCAT(s.firstName, ' ', s.lastName) name, d.full_name department, s.year, s.batch, s.semester,
      SUM(m.status = 'fail') arrears
    FROM student_profile s JOIN departments d ON d.id = s.departmentId LEFT JOIN student_marks m ON m.studentId = s.id
    GROUP BY s.id, s.studentId, s.firstName, s.lastName, d.full_name, s.year, s.batch, s.semester ORDER BY s.studentId`);
  const now = new Date();
  const start = now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1;
  const academicYear = `${start}-${String(start + 1).slice(2)}`;
  res.json({
    success: true,
    data: {
      academicYear,
      departments: [...new Set(rows.map((r) => r.department))].sort(),
      students: rows.map((r) => ({ ...r, year: num(r.year), semester: num(r.semester), academicYear, arrears: num(r.arrears), status: num(r.arrears) ? 'arrear' : 'cleared' })),
    },
  });
}));

// ---------- student queries ----------
const queryScope = async (user) => {
  if (roleOf(user) !== 'departmentadmin') return { facultyId: user.faculty_id };
  const ids = await models.Faculty.findAll({ where: { department_id: user.department_id }, attributes: ['faculty_id'] });
  return { facultyId: { [Op.in]: ids.map((f) => f.faculty_id) } };
};
const queryView = (q) => ({
  id: String(q.id), student: q.student ? `${q.student.firstName} ${q.student.lastName}` : 'Student', rollNo: q.student?.rollNumber || '',
  subject: q.subject, message: q.message, reply: q.reply || undefined, status: q.status, date: new Date(q.createdAt).toISOString().slice(0, 10),
});
const withStudent = [{ model: models.Student, as: 'student', attributes: ['firstName', 'lastName', 'rollNumber'] }];

// A query shows only to the staff member it was sent to (the HOD does not see the department's queries)
const ownQueries = (user) => ({ facultyId: user.faculty_id });

router.get('/queries', authorize('faculty', 'department-admin'), asyncHandler(async (req, res) => {
  const rows = await models.StudentQuery.findAll({ where: ownQueries(req.user), include: withStudent, order: [['createdAt', 'DESC']] });
  res.json({ success: true, data: rows.map(queryView) });
}));

router.put('/queries/:id/reply', authorize('faculty', 'department-admin'), asyncHandler(async (req, res, next) => {
  const reply = String(req.body.reply || '').trim();
  if (!reply || reply.length > 2000) return next(new ErrorResponse('A reply of 1 to 2000 characters is required', 400));
  const query = await models.StudentQuery.findOne({ where: { id: req.params.id, ...ownQueries(req.user) }, include: withStudent });
  if (!query) return next(new ErrorResponse('Query not found', 404));
  await query.update({ reply, status: 'replied', repliedAt: new Date() });
  await models.StudentNotification.create({ studentId: query.studentId, type: 'academic', title: `Reply to your ${query.subject} query`, message: reply, priority: 'medium', referenceId: query.id, referenceType: 'student_query' });
  res.json({ success: true, data: queryView(query) });
}));

// A student asks their HOD, mentor, class in-charge, assistant in-charge or one of their subject teachers
const staffFor = async (student) => {
  const rows = await run(`
    SELECT f.faculty_id id, f.Name name, x.role FROM (
      SELECT faculty_id id, 'HOD' role, 1 ord FROM faculty_profiles WHERE role_id = 7 AND department_id = :d
      UNION ALL SELECT faculty_id, 'Mentor', 2 FROM mentor_allocations WHERE student_id = :s AND status = 'active'
      UNION ALL SELECT faculty_id, 'Class in-charge', 2 FROM class_incharges WHERE class_id = :c AND status = 'active'
      UNION ALL SELECT class_coordinator_id, 'Class in-charge', 2 FROM timetable_master WHERE class_id = :c AND status = 'active'
      UNION ALL SELECT asst_coordinator_id, 'Assistant in-charge', 3 FROM timetable_master WHERE class_id = :c AND status = 'active'
      UNION ALL SELECT faculty_id, 'Subject teacher', 4 FROM faculty_subject_assignments WHERE class_id = :c AND status = 'active'
      UNION ALL SELECT s.faculty_id, 'Subject teacher', 4 FROM timetable_master_slots s JOIN timetable_master m ON m.id = s.master_id WHERE m.class_id = :c AND m.status = 'active'
    ) x JOIN faculty_profiles f ON f.faculty_id = x.id AND f.status <> 'retired' ORDER BY x.ord, f.Name`, { d: student.departmentId || 0, c: student.classId || 0, s: student.id });
  const subjects = await run(`
    SELECT x.fid, GROUP_CONCAT(DISTINCT sub.subject_name ORDER BY sub.subject_name SEPARATOR ', ') names FROM (
      SELECT faculty_id fid, subject_id FROM faculty_subject_assignments WHERE class_id = :c AND status = 'active'
      UNION SELECT s.faculty_id, s.subject_id FROM timetable_master_slots s JOIN timetable_master m ON m.id = s.master_id WHERE m.class_id = :c AND m.status = 'active'
    ) x JOIN subjects sub ON sub.id = x.subject_id GROUP BY x.fid`, { c: student.classId || 0 });
  const byFaculty = new Map(subjects.map((r) => [r.fid, r.names]));
  return rows.filter((r, i) => rows.findIndex((o) => o.id === r.id) === i).map((r) => ({ ...r, subject: byFaculty.get(r.id) || 'Nil' }));
};

router.get('/my-queries', authorize('student'), asyncHandler(async (req, res) => {
  const [staff, rows] = await Promise.all([
    staffFor(req.user),
    models.StudentQuery.findAll({ where: { studentId: req.user.id }, order: [['createdAt', 'DESC']] }),
  ]);
  const names = new Map(staff.map((p) => [p.id, p]));
  const people = rows.length ? await models.Faculty.findAll({ where: { faculty_id: rows.map((q) => q.facultyId) }, attributes: ['faculty_id', 'Name'] }) : [];
  const called = new Map(people.map((p) => [p.faculty_id, p.Name]));
  res.json({ success: true, data: { staff, queries: rows.map((q) => ({ ...queryView(q), to: called.get(q.facultyId) || '', toSubject: names.get(q.facultyId)?.subject || 'Nil' })) } });
}));

router.post('/my-queries', authorize('student'), asyncHandler(async (req, res) => {
  const message = String(req.body.message || '').trim();
  if (!message || message.length > 2000) throw new ErrorResponse('A message of 1 to 2000 characters is required', 400);
  const to = (await staffFor(req.user)).find((p) => p.id === Number(req.body.facultyId));
  if (!to) throw new ErrorResponse('Choose your HOD, mentor, class in-charge or one of your teachers', 400);
  const subject = to.subject; // the subject is the chosen staff member's, it is not typed
  const query = await models.StudentQuery.create({ studentId: req.user.id, facultyId: to.id, subject, message });
  const hod = (await models.Faculty.findByPk(to.id, { attributes: ['role_id'] }))?.role_id === 7;
  await notify({
    recipient_type: hod ? 'department-admin' : 'faculty', recipient_id: to.id, category: 'general', reference_id: query.id,
    title: 'New student query', message: subject, action_url: hod ? '/admin/department-admin/communication' : '/faculty/communication',
  });
  res.status(201).json({ success: true, data: queryView(query) });
}));

router.get('/assessments', authorize('faculty', 'department-admin'), asyncHandler(async (req, res) => {
  const where = await queryScope(req.user);
  const [duties, papers] = await Promise.all([
    models.InvigilationDuty.findAll({ where: limit(req.user, where, dutySql(`\`${models.InvigilationDuty.name}\``)), order: [['date', 'ASC']] }),
    models.QuestionPaper.findAll({ where: limit(req.user, where, paperSql(`\`${models.QuestionPaper.name}\``)), order: [['semester', 'ASC'], ['code', 'ASC']] }),
  ]);
  const people = await models.Faculty.findAll({ where: { faculty_id: papers.map((p) => p.facultyId) }, attributes: ['faculty_id', 'Name'] });
  const names = new Map(people.map((f) => [f.faculty_id, f.Name]));
  res.json({ success: true, data: { duties, papers: papers.map((p) => ({ ...p.toJSON(), faculty: names.get(p.facultyId) || '', mine: p.facultyId === req.user.faculty_id })) } });
}));

// ---------- question papers ----------
// Kept outside public/: only the owner and their HOD can open one, through the route below
const PAPER_DIR = path.resolve('private_uploads', 'question-papers');
const paperFile = (id) => path.join(PAPER_DIR, `${Number(id)}.pdf`);
const findPaper = async (req) => {
  const where = { id: Number(req.params.id) || 0, ...(await queryScope(req.user)) };
  const paper = await models.QuestionPaper.findOne({ where: limit(req.user, where, paperSql(`\`${models.QuestionPaper.name}\``)) });
  if (!paper) throw new ErrorResponse('Question paper not found', 404);
  return paper;
};

router.get('/department-people', authorize('department-admin'), asyncHandler(async (req, res) => {
  const where = { department_id: req.user.department_id };
  const [faculty, classes] = await Promise.all([
    models.Faculty.findAll({ where, attributes: ['faculty_id', 'Name', 'designation'], order: [['Name', 'ASC']] }),
    run("SELECT id, name FROM classes WHERE department_id = :d AND status = 'active' ORDER BY name", { d: req.user.department_id }),
  ]);
  res.json({ success: true, data: { faculty: faculty.map((f) => ({ id: f.faculty_id, name: f.Name, designation: f.designation })), classes } });
}));

router.post('/assessments/papers', authorize('department-admin'), asyncHandler(async (req, res) => {
  const text = (v, max) => String(v || '').trim().slice(0, max);
  const paper = { subject: text(req.body.subject, 255), code: text(req.body.code, 20), semester: text(req.body.semester, 10), facultyId: Number(req.body.facultyId) };
  if (!paper.subject || !paper.code || !paper.semester) throw new ErrorResponse('Subject, code and semester are required', 400);
  const member = await models.Faculty.findOne({ where: { faculty_id: paper.facultyId || 0, department_id: req.user.department_id } });
  if (!member) throw new ErrorResponse('Choose a faculty member of your department', 400);
  res.status(201).json({ success: true, data: await models.QuestionPaper.create(paper) });
}));

router.post('/assessments/papers/:id/file', authorize('faculty', 'department-admin'), asyncHandler(async (req, res) => {
  const paper = await findPaper(req);
  if (paper.facultyId !== req.user.faculty_id) throw new ErrorResponse('Only the faculty member asked for this paper can upload it', 403);
  if (paper.status === 'approved') throw new ErrorResponse('This paper is already approved', 409);
  const file = req.files?.file;
  if (!file || Array.isArray(file)) throw new ErrorResponse('Choose one PDF file', 400);
  if (file.size > 10 * 1024 * 1024) throw new ErrorResponse('The file is larger than 10 MB', 400);
  if (file.data.subarray(0, 5).toString('latin1') !== '%PDF-') throw new ErrorResponse('The question paper must be a PDF file', 400);
  fs.mkdirSync(PAPER_DIR, { recursive: true });
  await file.mv(paperFile(paper.id));
  await paper.update({ status: 'uploaded', uploadedOn: todayLocal() });
  res.json({ success: true, data: paper });
}));

router.get('/assessments/papers/:id/file', authorize('faculty', 'department-admin'), asyncHandler(async (req, res) => {
  const paper = await findPaper(req);
  if (!fs.existsSync(paperFile(paper.id))) throw new ErrorResponse('No file has been uploaded for this paper', 404);
  res.set('Cache-Control', 'no-store');
  res.download(paperFile(paper.id), `${paper.code.replace(/[^\w-]/g, '_')}-question-paper.pdf`);
}));

// HOD: approve an uploaded paper, or send it back for a new upload
router.put('/assessments/papers/:id', authorize('department-admin'), asyncHandler(async (req, res) => {
  const paper = await findPaper(req);
  const next = { approve: 'approved', return: 'pending' }[req.body.action];
  if (!next) throw new ErrorResponse('Choose approve or return', 400);
  if (paper.status !== 'uploaded') throw new ErrorResponse('Only a paper under review can be approved or returned', 409);
  await paper.update({ status: next });
  res.json({ success: true, data: paper });
}));

export default router;
