// Records of earlier semesters, for admins only
import express from 'express';
import { protect } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { sequelize } from '../models/index.js';
import { seesPast } from '../utils/pastRecords.js';

const router = express.Router();
router.use(protect, (req, res, next) => (seesPast(req.user) ? next() : next(new ErrorResponse('Past records are visible to admins only', 403))));

const run = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const PAST = (column) => `${column} < p.semester + (p.status = 'graduated')`;
const PRESENT = "('present','late','od','duty_leave')";

// which semesters have records that are now past
router.get('/options', asyncHandler(async (req, res) => {
  const [periods, departments] = await Promise.all([
    run(`SELECT DISTINCT x.year academicYear, x.semester FROM (
           SELECT student_id id, semester, academic_year year FROM student_attendance GROUP BY student_id, semester, academic_year
           UNION SELECT studentId, semester, academicYear FROM student_internal_marks
           UNION SELECT studentId, semester, academicYear FROM student_marks) x
         JOIN student_profile p ON p.id = x.id WHERE ${PAST('x.semester')} ORDER BY x.year DESC, x.semester DESC`),
    run('SELECT id, short_name name FROM departments ORDER BY short_name'),
  ]);
  res.json({ success: true, data: { periods, departments } });
}));

router.get('/', asyncHandler(async (req, res, next) => {
  const filter = { year: String(req.query.academicYear || ''), semester: Number(req.query.semester), department: Number(req.query.departmentId) };
  if (!/^\d{4}-\d{4}$/.test(filter.year) || !Number.isInteger(filter.semester) || !Number.isInteger(filter.department)) {
    return next(new ErrorResponse('Choose an academic year, semester and department', 400));
  }
  const mine = `JOIN student_profile p ON p.id = x.@ WHERE p.departmentId = :department AND ${PAST('x.semester')}`;
  const of = (column) => mine.replace('@', column);
  const [attendance, internals, results, classes] = await Promise.all([
    run(`SELECT x.student_id id, COUNT(*) total, SUM(x.status IN ${PRESENT}) attended, MIN(x.attendance_date) first, MAX(x.attendance_date) last
         FROM student_attendance x ${of('student_id')} AND x.semester = :semester AND x.academic_year = :year GROUP BY x.student_id`, filter),
    run(`SELECT x.studentId id, ROUND(AVG(x.totalScore), 1) average, COUNT(*) papers
         FROM student_internal_marks x ${of('studentId')} AND x.semester = :semester AND x.academicYear = :year GROUP BY x.studentId`, filter),
    run(`SELECT x.studentId id, SUM(x.status = 'pass') passed, SUM(x.status = 'fail') failed,
           ROUND(SUM(IF(x.status IN ('pass', 'fail'), x.credits * COALESCE(x.gradePoints, 0), 0))
             / NULLIF(SUM(IF(x.status IN ('pass', 'fail'), x.credits, 0)), 0), 2) gpa
         FROM student_marks x ${of('studentId')} AND x.semester = :semester AND x.academicYear = :year GROUP BY x.studentId`, filter),
    run(`SELECT c.name className, s.subject_code code, s.subject_name subject, f.Name faculty,
           (SELECT COUNT(*) FROM course_lesson_plans l WHERE l.class_id = a.class_id AND l.subject_id = a.subject_id) topics,
           (SELECT COUNT(*) FROM course_lesson_plans l WHERE l.class_id = a.class_id AND l.subject_id = a.subject_id AND l.is_completed = 1) covered
         FROM faculty_subject_assignments a JOIN classes c ON c.id = a.class_id JOIN subjects s ON s.id = a.subject_id
         LEFT JOIN faculty_profiles f ON f.faculty_id = a.faculty_id
         WHERE c.department_id = :department AND a.semester = :semester AND a.academic_year = :year AND c.status = 'inactive'
         ORDER BY c.name, s.subject_code`, filter),
  ]);
  const ids = [...new Set([...attendance, ...internals, ...results].map((r) => r.id))];
  const students = ids.length ? await run(`SELECT id, rollNumber, CONCAT(firstName, ' ', COALESCE(lastName, '')) name, semester, status
    FROM student_profile WHERE id IN (:ids) ORDER BY rollNumber`, { ids }) : [];
  // leave requests carry no semester, so they are matched by the dates classes were held
  const dates = attendance.flatMap((a) => [String(a.first), String(a.last)]).sort();
  const leaves = ids.length && dates.length ? await run(`SELECT studentId id, COUNT(*) n FROM student_leaves
    WHERE studentId IN (:ids) AND startDate BETWEEN :from AND :to GROUP BY studentId`, { ids, from: dates[0], to: dates.at(-1) }) : [];
  const by = (rows) => new Map(rows.map((r) => [r.id, r]));
  const [a, i, r, l] = [by(attendance), by(internals), by(results), by(leaves)];
  const num = (v) => (v === null || v === undefined ? null : Number(v));
  res.json({
    success: true,
    data: {
      students: students.map((s) => ({
        id: s.id, rollNumber: s.rollNumber, name: s.name.trim(), semesterNow: s.status === 'graduated' ? 'Graduated' : s.semester,
        attendance: a.has(s.id) ? Math.round((100 * num(a.get(s.id).attended)) / num(a.get(s.id).total)) : null,
        internalAverage: num(i.get(s.id)?.average),
        passed: num(r.get(s.id)?.passed), failed: num(r.get(s.id)?.failed), gpa: num(r.get(s.id)?.gpa),
        leaves: dates.length ? num(l.get(s.id)?.n) || 0 : null,
      })),
      classes: classes.map((c) => ({ ...c, topics: num(c.topics), covered: num(c.covered) })),
    },
  });
}));

export default router;
