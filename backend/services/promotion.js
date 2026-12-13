// Promotion and undo. Nothing here depends on today's date: an admin decides when a semester has ended.
import { medicalStudents, minimumFor } from '../utils/attendanceRules.js';
import { Op } from 'sequelize';
import ErrorResponse from '../utils/errorResponse.js';
import { models, sequelize } from '../models/index.js';
import { latestAttempts } from './performance.js';
import { writeBackup } from './backup.js';
import { usualBreakIds } from '../utils/hourLabels.js';
import { shDepartments } from '../utils/firstYear.js';
import { archiveClosedSubjects } from '../utils/archiveSubjects.js';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];
const yearOf = (semester) => Math.ceil(semester / 2);

/** "2023-2027" is a four-year course: 8 semesters, and semester 3 belongs to academic year 2024-2025. */
export function courseOf(batch) {
  const [, start, end] = /^(\d{4})-(\d{4})$/.exec(batch || '') || [];
  const years = Number(end) - Number(start);
  if (!(years >= 1 && years <= 6)) throw new ErrorResponse(`Batch "${batch}" must look like 2023-2027`, 400);
  return {
    semesters: years * 2,
    academicYear: (semester) => `${Number(start) + yearOf(semester) - 1}-${Number(start) + yearOf(semester)}`,
  };
}

/** (departmentId, batch) -> short name; a two-year batch is the department's M.E. programme. */
export function labelsFrom(departments) {
  const names = new Map(departments.map((d) => [d.id, d.short_name]));
  const pg = new Map(departments.filter((d) => d.parent_id).map((d) => [d.parent_id, d.short_name]));
  return (id, batch) => {
    const [from, to] = String(batch || '').split('-').map(Number);
    return (to - from === 2 && pg.get(Number(id))) || names.get(Number(id)) || '';
  };
}
const departmentLabels = async () => labelsFrom(await models.Department.findAll({ raw: true }));

function parseGroup({ departmentId, batch, semester }) {
  const group = { departmentId: Number(departmentId), batch: String(batch || ''), semester: Number(semester) };
  const course = courseOf(group.batch);
  if (!Number.isInteger(group.departmentId) || !Number.isInteger(group.semester) || group.semester < 1 || group.semester > course.semesters) {
    throw new ErrorResponse('Choose a department, batch and semester', 400);
  }
  const graduating = group.semester === course.semesters;
  const toSemester = graduating ? group.semester : group.semester + 1;
  return { ...group, course, graduating, toSemester, toYear: yearOf(toSemester), academicYear: course.academicYear(group.semester) };
}

const activeIn = (g) => ({ departmentId: g.departmentId, batch: g.batch, semester: g.semester, status: 'active' });

export async function listGroups() {
  const rows = await models.Student.findAll({
    where: { status: 'active' },
    attributes: ['departmentId', 'batch', 'semester', [sequelize.fn('COUNT', sequelize.col('id')), 'students']],
    group: ['departmentId', 'batch', 'semester'], order: [['departmentId', 'ASC'], ['batch', 'ASC'], ['semester', 'ASC']], raw: true,
  });
  const name = await departmentLabels();
  return rows.map((r) => ({ ...r, students: Number(r.students), department: name(r.departmentId, r.batch) }));
}

export async function preview(query) {
  const g = parseGroup(query);
  const students = await models.Student.findAll({ where: activeIn(g), order: [['rollNumber', 'ASC']], raw: true });
  const ids = students.length ? students.map((s) => s.id) : [0];
  const byStudent = async (sql) => Object.fromEntries(
    (await sequelize.query(sql, { replacements: { ids, semester: g.semester }, type: sequelize.QueryTypes.SELECT })).map((r) => [r.id, Number(r.n)]));
  const [attendance, unpublished, leaves, marks, classes] = await Promise.all([
    byStudent(`SELECT student_id id, ROUND(100 * SUM(status IN ('present','late','od','duty_leave')) / COUNT(*)) n
               FROM student_attendance WHERE student_id IN (:ids) AND semester = :semester GROUP BY student_id`),
    byStudent(`SELECT studentId id, COUNT(*) n FROM student_internal_marks WHERE studentId IN (:ids) AND semester = :semester AND status <> 'published' GROUP BY studentId`),
    byStudent(`SELECT studentId id, COUNT(*) n FROM student_leaves WHERE studentId IN (:ids) AND overall_status = 'pending' AND :semester > 0 GROUP BY studentId`),
    models.StudentMarks.findAll({ where: { studentId: ids }, raw: true }),
    models.Class.findAll({ where: { department_id: g.departmentId }, raw: true }),
  ]);
  const medical = await medicalStudents(ids);
  const arrears = {};
  for (const m of latestAttempts(marks)) if (m.status === 'fail') arrears[m.studentId] = (arrears[m.studentId] || 0) + 1;
  const className = Object.fromEntries(classes.map((c) => [c.id, c.name]));
  return {
    departmentId: g.departmentId, department: (await departmentLabels())(g.departmentId, g.batch), batch: g.batch, semester: g.semester,
    toSemester: g.toSemester, toYear: g.toYear, graduating: g.graduating, academicYear: g.academicYear,
    students: students.map((s) => ({
      id: s.id, rollNumber: s.rollNumber, name: `${s.firstName} ${s.lastName || ''}`.trim(), className: className[s.classId] || null,
      attendance: attendance[s.id] ?? null, minimumAttendance: minimumFor(medical, s.id), arrears: arrears[s.id] || 0, unpublishedMarks: unpublished[s.id] || 0, pendingLeaves: leaves[s.id] || 0,
    })),
  };
}

/** The class students move into: reuse the matching one (reopening it if closed) or create it. */
async function targetClass(g, source, branch, transaction) {
  const section = source?.section || null; // a year has a letter only where it is split (CSE A and B)
  const found = await models.Class.findOne({
    where: { department_id: g.departmentId, batch: g.batch, semester: g.toSemester, section: section || { [Op.or]: [null, ''] }, ...(branch && { branch_department_id: branch }) },
    order: [['status', 'ASC'], ['id', 'DESC']], transaction,
  });
  // hooks are skipped: they would silently pull unassigned students into the class, outside the history
  if (found) return found.status === 'active' ? found : found.update({ status: 'active' }, { transaction, hooks: false });
  const department = await models.Department.findByPk(branch || g.departmentId, { transaction });
  return models.Class.create({
    branch_department_id: branch,
    name: `${ROMAN[g.toYear - 1]} ${department.parent_id ? 'M.E. ' : ''}${department.short_name.replace('(PG)', '')} ${section || ''}`.trim(), room: source?.room || null, capacity: source?.capacity || 60,
    department_id: g.departmentId, batch: g.batch, semester: g.toSemester, section, status: 'active',
    academic_year: g.course.academicYear(g.toSemester),
  }, { transaction, hooks: false });
}

/** A reused class may hold an unused timetable with another year's breaks: give it this semester's. */
async function useSemesterLayout(klass, transaction) {
  await models.TimetableMaster.update({ break_period_ids: usualBreakIds(klass.semester) }, {
    where: { class_id: klass.id, id: { [Op.notIn]: sequelize.literal('(SELECT master_id FROM timetable_master_slots)') } },
    transaction, hooks: false,
  });
}

/** Leave approvals need a class in-charge, so the current one follows the class (the department head can change it). */
async function carryIncharge(fromClassId, klass, transaction) {
  const current = fromClassId && await models.ClassIncharge.findOne({ where: { class_id: fromClassId, status: 'active' }, transaction });
  if (!current || await models.ClassIncharge.findOne({ where: { class_id: klass.id, status: 'active' }, transaction })) return;
  const key = { class_id: klass.id, academic_year: klass.academic_year };
  const earlier = await models.ClassIncharge.findOne({ where: key, transaction });
  const values = { faculty_id: current.faculty_id, status: 'active' };
  if (earlier) await earlier.update(values, { transaction });
  else await models.ClassIncharge.create({ ...key, ...values }, { transaction });
}

/** A closed class stops counting: its timetable, subject allocations and in-charge go inactive, and are noted for undo. */
const CLOSING = ['TimetableMaster', 'FacultySubjectAssignment', 'ClassIncharge'];
const closedKey = (runId) => `promotion_closed_${runId}`;

async function closeClasses(runId, classIds, transaction) {
  if (!classIds.length) return;
  const closed = {};
  for (const name of CLOSING) {
    const rows = await models[name].findAll({ where: { class_id: classIds, status: 'active' }, attributes: ['id'], raw: true, transaction });
    closed[name] = rows.map((r) => r.id);
    if (rows.length) await models[name].update({ status: 'inactive' }, { where: { id: closed[name] }, transaction, hooks: false });
  }
  closed.Subject = await archiveClosedSubjects(transaction); // their subjects go to the past records
  await models.SystemSetting.upsert({ key: closedKey(runId), value: closed }, { transaction });
}

async function reopenClasses(runId, classIds, transaction) {
  const closed = (await models.SystemSetting.findByPk(closedKey(runId), { transaction }))?.value;
  if (!closed || !classIds.length) return;
  const saved = typeof closed === 'string' ? JSON.parse(closed) : closed;
  if (saved.Subject?.length) await models.Subject.update({ status: 'active' }, { where: { id: saved.Subject, status: 'archived' }, transaction, hooks: false });
  for (const name of CLOSING) {
    if (saved[name]?.length) await models[name].update({ status: 'active' }, { where: { id: saved[name], class_id: classIds }, transaction, hooks: false });
  }
}

const setClassStatus = (id, status, transaction) => models.Class.update({ status }, { where: { id }, transaction, hooks: false });
const activeStudents = (classId, transaction) => models.Student.count({ where: { classId, status: 'active' }, transaction });

export async function promote(body, performedBy, outer) {
  const g = parseGroup(body);
  const chosen = [...new Set((Array.isArray(body.promoteIds) ? body.promoteIds : []).map(Number))];
  if (!chosen.length) throw new ErrorResponse('Select at least one student to promote', 400);

  const work = async (transaction) => {
    // locking the rows makes a double click wait, then find nobody left in the semester
    const students = await models.Student.findAll({ where: activeIn(g), lock: transaction.LOCK.UPDATE, transaction });
    const inGroup = new Set(students.map((s) => s.id));
    const outside = chosen.filter((sid) => !inGroup.has(sid));
    if (outside.length) throw new ErrorResponse(`${outside.length} selected student(s) are not active in semester ${g.semester} of this batch. Reload the list.`, 400);
    const repeated = await models.StudentSemesterHistory.count({
      where: { studentId: chosen, fromSemester: g.semester, academicYear: g.academicYear, undoneAt: null, outcome: { [Op.ne]: 'detained' } }, transaction,
    });
    if (repeated) throw new ErrorResponse(`${repeated} student(s) were already promoted from semester ${g.semester} for ${g.academicYear}`, 400);

    // a copy of what a promotion changes, taken before the first write (undo is the normal way back)
    // (promoting many groups takes it once itself)
    if (!outer) await writeBackup('Pre-promotion', ['student_profile', 'classes', 'class_incharges'], performedBy);

    const run = await models.PromotionRun.create({
      departmentId: g.departmentId, batch: g.batch, fromSemester: g.semester, toSemester: g.toSemester, academicYear: g.academicYear, performedBy,
    }, { transaction });

    const selected = new Set(chosen);
    const targets = new Map();
    const history = [];
    // S&H holds first years of every branch: they stay split by branch, and join it from semester 3
    const { sh } = await shDepartments(transaction);
    const fromSH = g.departmentId === sh;
    const leavingSH = fromSH && !g.graduating && g.toSemester > 2;
    const keyOf = (s) => `${s.classId}|${fromSH ? s.branch_department_id : ''}`;
    const sources = new Set();
    for (const s of students.filter((x) => selected.has(x.id))) {
      const key = keyOf(s);
      if (targets.has(key)) continue;
      if (s.classId) sources.add(s.classId);
      if (g.graduating) { targets.set(key, null); continue; }
      if (fromSH && !s.branch_department_id) throw new ErrorResponse(`${s.rollNumber} has no branch. Set it on the student before promoting.`, 400);
      const source = s.classId ? await models.Class.findByPk(s.classId, { transaction }) : null;
      const klass = leavingSH
        ? await targetClass({ ...g, departmentId: s.branch_department_id }, source, null, transaction)
        : await targetClass(g, source, fromSH || courseOf(g.batch).semesters === 4 ? s.branch_department_id : null, transaction);
      await carryIncharge(s.classId, klass, transaction);
      await useSemesterLayout(klass, transaction);
      targets.set(key, klass.id);
    }
    for (const s of students) {
      const moves = selected.has(s.id);
      const to = !moves ? { semester: s.semester, year: s.year, classId: s.classId, status: s.status }
        : g.graduating ? { semester: s.semester, year: s.year, classId: null, status: 'graduated' }
        : { semester: g.toSemester, year: String(g.toYear), classId: targets.get(keyOf(s)), status: 'active' };
      history.push({
        runId: run.id, studentId: s.id, academicYear: g.academicYear,
        fromSemester: s.semester, fromYear: s.year, fromClassId: s.classId, fromStatus: s.status,
        toSemester: to.semester, toYear: to.year, toClassId: to.classId, toStatus: to.status,
        outcome: !moves ? 'detained' : g.graduating ? 'graduated' : 'promoted',
      });
      if (moves) await models.Student.update({ ...to, ...(leavingSH && { departmentId: s.branch_department_id }) }, { where: { id: s.id, semester: g.semester, status: 'active' }, transaction });
    }
    await models.StudentSemesterHistory.bulkCreate(history, { transaction });
    const emptied = [];
    for (const sourceId of sources) {
      if (!await activeStudents(sourceId, transaction)) {
        await setClassStatus(sourceId, 'inactive', transaction);
        emptied.push(sourceId);
      }
    }
    await closeClasses(run.id, emptied, transaction);
    return { runId: run.id, promoted: chosen.length, detained: students.length - chosen.length, graduated: g.graduating ? chosen.length : 0 };
  };
  return outer ? work(outer) : sequelize.transaction(work);
}

export async function listRuns() {
  const [runs, counts, departments] = await Promise.all([
    models.PromotionRun.findAll({ order: [['id', 'DESC']], limit: 50, raw: true }),
    models.StudentSemesterHistory.findAll({
      attributes: ['runId', 'outcome', [sequelize.fn('COUNT', sequelize.col('id')), 'n'], [sequelize.fn('COUNT', sequelize.col('undoneAt')), 'undone']],
      group: ['runId', 'outcome'], raw: true,
    }),
    models.Department.findAll({ raw: true }),
  ]);
  const name = labelsFrom(departments);
  return runs.map((run) => {
    const mine = counts.filter((c) => c.runId === run.id);
    const of = (outcome) => Number(mine.find((c) => c.outcome === outcome)?.n || 0);
    return {
      ...run, department: name(run.departmentId, run.batch), promoted: of('promoted'), graduated: of('graduated'), detained: of('detained'),
      undoneStudents: mine.filter((c) => c.outcome !== 'detained').reduce((t, c) => t + Number(c.undone), 0),
    };
  });
}

export async function runStudents(runId) {
  return sequelize.query(
    `SELECT h.studentId id, s.rollNumber, CONCAT(s.firstName, ' ', s.lastName) name, h.outcome, h.fromSemester, h.toSemester, h.undoneAt, h.undoneBy
     FROM student_semester_history h JOIN student_profile s ON s.id = h.studentId WHERE h.runId = :runId ORDER BY s.rollNumber`,
    { replacements: { runId: Number(runId) }, type: sequelize.QueryTypes.SELECT });
}

/** What was entered or edited since the promotion. Undo keeps all of it, but the admin should know. */
async function undoWarnings(run, moved, transaction) {
  if (!moved.length) return [];
  const replacements = { ids: moved.map((h) => h.studentId), semester: run.toSemester, since: run.createdAt };
  const count = async (sql) => Number((await sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, transaction }))[0].n);
  const warnings = [];
  const kept = async (what, sql) => { const n = await count(sql); if (n) warnings.push(`${n} ${what} will be kept`); };
  if (run.toSemester !== run.fromSemester) {
    const sem = `for semester ${run.toSemester}`;
    await kept(`attendance record(s) ${sem}`, 'SELECT COUNT(*) n FROM student_attendance WHERE student_id IN (:ids) AND semester = :semester');
    await kept(`internal mark(s) ${sem}`, 'SELECT COUNT(*) n FROM student_internal_marks WHERE studentId IN (:ids) AND semester = :semester');
    await kept(`exam result(s) ${sem}`, 'SELECT COUNT(*) n FROM student_marks WHERE studentId IN (:ids) AND semester = :semester');
  }
  await kept('leave request(s) made since the promotion', 'SELECT COUNT(*) n FROM student_leaves WHERE studentId IN (:ids) AND createdAt > :since');
  const now = await models.Student.findAll({ where: { id: replacements.ids }, raw: true, transaction });
  const edited = moved.filter((h) => {
    const s = now.find((x) => x.id === h.studentId);
    return s && (s.semester !== h.toSemester || s.classId !== h.toClassId || s.status !== h.toStatus);
  }).length;
  if (edited) warnings.push(`${edited} student(s) were edited after this promotion; undo will overwrite those edits`);
  return warnings;
}

export async function undo(runId, { studentIds, confirm }, undoneBy, outer) {
  const work = async (transaction) => {
    const run = await models.PromotionRun.findByPk(runId, { lock: transaction.LOCK.UPDATE, transaction });
    if (!run) throw new ErrorResponse('Promotion not found', 404);
    const only = Array.isArray(studentIds) && studentIds.length ? [...new Set(studentIds.map(Number))] : null;
    const rows = await models.StudentSemesterHistory.findAll({
      where: { runId: run.id, undoneAt: null, ...(only && { studentId: only, outcome: { [Op.ne]: 'detained' } }) }, transaction,
    });
    if (!rows.length || (only && rows.length !== only.length)) throw new ErrorResponse('Nothing to undo: already undone, or the student was not promoted in this run', 400);
    const moved = rows.filter((h) => h.outcome !== 'detained');

    let later = 0;
    for (const h of moved) {
      later += await models.StudentSemesterHistory.count({
        where: { studentId: h.studentId, id: { [Op.gt]: h.id }, undoneAt: null, outcome: { [Op.ne]: 'detained' } }, transaction,
      }) ? 1 : 0;
    }
    if (later) throw new ErrorResponse(`${later} student(s) have a later promotion. Undo the later promotion first.`, 400);

    const warnings = await undoWarnings(run, moved, transaction);
    if (warnings.length && confirm !== true) return { needsConfirmation: true, warnings };

    const { sh } = await shDepartments(transaction);
    for (const h of moved) {
      await models.Student.update(
        { semester: h.fromSemester, year: h.fromYear, classId: h.fromClassId, status: h.fromStatus, ...(run.departmentId === sh && { departmentId: sh }) },
        { where: { id: h.studentId }, transaction });
    }
    const stamp = { undoneAt: new Date(), undoneBy };
    await models.StudentSemesterHistory.update(stamp, { where: { id: rows.map((h) => h.id) }, transaction });

    const reopened = [...new Set(moved.map((h) => h.fromClassId).filter(Boolean))];
    for (const id of reopened) await setClassStatus(id, 'active', transaction);
    await reopenClasses(run.id, reopened, transaction);
    for (const id of new Set(moved.map((h) => h.toClassId).filter(Boolean))) {
      if (await activeStudents(id, transaction)) continue;
      await setClassStatus(id, 'inactive', transaction);
      await models.ClassIncharge.update({ status: 'inactive' }, { where: { class_id: id }, transaction });
    }
    const remaining = await models.StudentSemesterHistory.count({ where: { runId: run.id, undoneAt: null, outcome: { [Op.ne]: 'detained' } }, transaction });
    if (!remaining) {
      await models.StudentSemesterHistory.update(stamp, { where: { runId: run.id, undoneAt: null }, transaction });
      await run.update({ status: 'undone', ...stamp }, { transaction });
    } else {
      await run.update({ undoneBy }, { transaction });
    }
    return { restored: moved.length, warnings };
  };
  return outer ? work(outer) : sequelize.transaction(work);
}
