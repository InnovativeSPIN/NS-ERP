// Who may see an earlier semester's records. Nothing is deleted: promotion only changes what is "current".
// Only the super admin sees everything. Everyone else, students included, sees the current semester and
// any arrear still standing. HODs can be given the super admin's one-day permission.
import { Op, literal } from 'sequelize';
import { models, sequelize } from '../models/index.js';

const ADMINS = ['superadmin'];
export const roleKey = (user) => String(user?.role?.role_name || user?.role || '').toLowerCase().replace(/[-_\s]/g, '');
export const seesPast = (user) => ADMINS.includes(roleKey(user));

// The conditions below are SQL, with `alias` as the table's alias. They contain no user input.
/** The student's semester now; someone who has graduated has finished their last one. */
const semesterOf = (studentColumn) => `(SELECT p.semester + (p.status = 'graduated') FROM student_profile p WHERE p.id = ${studentColumn})`;
export const currentSql = (alias, studentColumn = 'student_id') => `${alias}.semester >= ${semesterOf(`${alias}.${studentColumn}`)}`;
export const resultsSql = (alias) => `(${alias}.semester >= ${semesterOf(`${alias}.studentId`)} OR (${alias}.status = 'fail'
  AND NOT EXISTS (SELECT 1 FROM student_marks later WHERE later.studentId = ${alias}.studentId AND later.subjectId = ${alias}.subjectId AND later.status = 'pass')))`;
/** A leave is past once it is decided and the student has been promoted since it was made. */
export const leaveSql = (alias) => `(${alias}.overall_status = 'pending' OR ${alias}.createdAt >= COALESCE((SELECT MAX(h.createdAt)
  FROM student_semester_history h WHERE h.studentId = ${alias}.studentId AND h.undoneAt IS NULL AND h.outcome <> 'detained'), '1970-01-01'))`;
/** A class closed by promotion: its lesson plans, course files and timetable are past. */
export const openClassSql = (column) => `(${column} IS NULL OR ${column} IN (SELECT id FROM classes WHERE status = 'active'))`;

/** Adds a condition to a Sequelize `where` unless the user sees past records. */
export const limit = (user, where, sql) => (seesPast(user) ? where : { ...where, [Op.and]: [...(where[Op.and] || []), literal(sql)] });

// Requests stay while they wait for someone; once decided they follow their class
export const alterationSql = (alias) => `((${alias}.hod_status = 'pending' AND ${alias}.substitute_status <> 'rejected') OR ${openClassSql(`${alias}.class_id`)})`;
export const correctionSql = (alias) => `(${alias}.status = 'pending' OR ${openClassSql(`${alias}.class_id`)})`;
// Exam work carries no class: it is past once the faculty member's department has been promoted since
const promotions = (facultyColumn) => `FROM promotion_runs r JOIN faculty_profiles f ON f.department_id = r.departmentId
  WHERE f.faculty_id = ${facultyColumn} AND r.status = 'done'`;
export const paperSql = (alias) => `(${alias}.status <> 'approved' OR NOT EXISTS (SELECT 1 ${promotions(`${alias}.facultyId`)}
  AND r.fromSemester = ${alias}.semester AND r.createdAt >= ${alias}.createdAt))`;
export const dutySql = (alias) => `${alias}.date >= COALESCE((SELECT DATE(MAX(r.createdAt)) ${promotions(`${alias}.facultyId`)}), '1000-01-01')`;

/** Events dated before the student's last promotion, or the faculty member's department's, are past. */
export const studentEventSql = (alias) => `${alias}.eventDate >= COALESCE((SELECT DATE(MAX(h.createdAt)) FROM student_semester_history h
  WHERE h.studentId = ${alias}.studentId AND h.undoneAt IS NULL AND h.outcome <> 'detained'), '1000-01-01')`;
export const facultyEventSql = (alias) => `${alias}.event_date >= COALESCE((SELECT DATE(MAX(r.createdAt)) ${promotions(`${alias}.faculty_id`)}), '1000-01-01')`;

export const isClosedClass = async (classId) => (await models.Class.findByPk(classId, { attributes: ['status'], raw: true }))?.status === 'inactive';

export const floorOf = (student) => Number(student.semester) + (student.status === 'graduated' ? 1 : 0);

const first = async (sql, id) => (await sequelize.query(sql, { replacements: { id }, type: sequelize.QueryTypes.SELECT }))[0];
export const leaveVisible = async (user, leaveId) => seesPast(user) || Boolean(await first(`SELECT l.id FROM student_leaves l WHERE l.id = :id AND ${leaveSql('l')}`, leaveId));

/** A subject archived by the admin, or taught only to classes that promotion has closed: kept, but not listed as current. */
export const oldSubjectSql = (alias = 'Subject') => `(${alias}.status = 'archived' OR (EXISTS (SELECT 1 FROM subject_class_mappings m WHERE m.subject_id = ${alias}.id AND m.status = 'active')
  AND NOT EXISTS (SELECT 1 FROM subject_class_mappings m JOIN classes c ON c.id = m.class_id WHERE m.subject_id = ${alias}.id AND m.status = 'active' AND c.status = 'active')))`;
/** `period` is 'current' (default), 'earlier' or 'all'; returns the condition to add to a Subject query, or null. */
export const subjectPeriod = (period) => (period === 'all' ? null
  : literal(period === 'earlier' ? oldSubjectSql() : `NOT ${oldSubjectSql()}`));
