// A student's results across every semester, read live from marks, attendance and promotion history.
import { models, sequelize } from '../models/index.js';

const num = (v) => Number(v) || 0;
const round2 = (v) => Math.round(v * 100) / 100;
const PRESENT = "('present','late','od','duty_leave')";

/** One row per student and subject: the latest attempt, with the number of attempts. A cleared arrear counts once. */
export function latestAttempts(marks) {
  const bySubject = new Map();
  const oldestFirst = [...marks].sort((a, b) => String(a.academicYear).localeCompare(String(b.academicYear)) || a.id - b.id);
  for (const m of oldestFirst) {
    const key = `${m.studentId}|${m.subjectId}`;
    bySubject.set(key, { ...m, attempts: (bySubject.get(key)?.attempts || 0) + 1 });
  }
  return [...bySubject.values()];
}

const isGraded = (m) => m.status === 'pass' || m.status === 'fail';

/** GPA = Σ(course credits × grade point) / Σ(course credits), over graded courses (a failed one scores 0). */
export function gpaOf(marks) {
  const graded = marks.filter(isGraded);
  const credits = graded.reduce((t, m) => t + num(m.credits), 0);
  return credits ? graded.reduce((t, m) => t + num(m.credits) * num(m.gradePoints), 0) / credits : null;
}

/** CGPA = Σ(semester GPA × semester credits) / Σ(semester credits). Pass one row per course (its latest attempt). */
export function cgpaOf(latest) {
  const semesters = new Map();
  for (const m of latest.filter(isGraded)) semesters.set(m.semester, [...(semesters.get(m.semester) || []), m]);
  let points = 0;
  let credits = 0;
  for (const marks of semesters.values()) {
    const total = marks.reduce((t, m) => t + num(m.credits), 0);
    if (!total) continue;
    points += gpaOf(marks) * total; // unrounded, so no rounding error adds up
    credits += total;
  }
  return credits ? round2(points / credits) : null;
}

/** GPA over graded subjects, standing arrears and credits earned. */
export function summarise(latest) {
  const graded = latest.filter(isGraded);
  const gpa = gpaOf(latest);
  return {
    gpa: gpa === null ? null : round2(gpa),
    arrears: graded.filter((m) => m.status === 'fail').length,
    creditsEarned: graded.filter((m) => m.status === 'pass').reduce((t, m) => t + num(m.credits), 0),
  };
}

// past: every semester. results: the just-finished semester's exam results and standing arrears.
// currentOnly: no earlier semester at all, not even an uncleared arrear.
export async function buildPerformance(student, { publishedOnly, past = true, results = true, currentOnly = false }) {
  const run = (sql) => sequelize.query(sql, { replacements: { id: student.id }, type: sequelize.QueryTypes.SELECT });
  const [rawMarks, internals, attendance, history, subjects, classes] = await Promise.all([
    models.StudentMarks.findAll({ where: { studentId: student.id }, raw: true }),
    run(`SELECT semester, subjectId, internalNumber, totalScore, status FROM student_internal_marks WHERE studentId = :id
         AND ${publishedOnly ? "status = 'published'" : "status <> 'draft'"} ORDER BY internalNumber`),
    run(`SELECT semester, subject_id subjectId, class_id classId, COUNT(*) total, SUM(status IN ${PRESENT}) attended
         FROM student_attendance WHERE student_id = :id GROUP BY semester, subject_id, class_id`),
    models.StudentSemesterHistory.findAll({ where: { studentId: student.id, undoneAt: null }, order: [['id', 'ASC']], raw: true }),
    models.Subject.findAll({ attributes: ['id', 'subject_code', 'subject_name', 'credits'], raw: true }),
    models.Class.findAll({ attributes: ['id', 'name'], raw: true }),
  ]);
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const className = new Map(classes.map((c) => [c.id, c.name]));
  const latest = latestAttempts(rawMarks);
  const start = Number(String(student.batch).slice(0, 4));
  // nobody has records of a semester they have not reached: a wrong entry must not add one to the screen
  const last = num(student.semester);
  const percent = (rows) => {
    const total = rows.reduce((t, r) => t + num(r.total), 0);
    return total ? Math.round((100 * rows.reduce((t, r) => t + num(r.attended), 0)) / total) : null;
  };

  const floor = num(student.semester) + (student.status === 'graduated' ? 1 : 0);
  const all = Array.from({ length: last }, (_, i) => {
    const semester = i + 1;
    const marks = latest.filter((m) => m.semester === semester);
    const present = attendance.filter((a) => a.semester === semester);
    const tests = internals.filter((t) => t.semester === semester);
    const step = history.filter((h) => h.fromSemester === semester).at(-1);
    const current = student.status === 'active' && student.semester === semester;
    // class: today's for the current semester, then the promotion history, then wherever attendance was taken
    const classId = current ? student.classId : step?.fromClassId ?? [...present].sort((a, b) => num(b.total) - num(a.total))[0]?.classId;
    const ids = [...new Set([...marks, ...present, ...tests].map((r) => r.subjectId))];
    const outcome = step?.outcome === 'graduated' ? 'Graduated'
      : current ? (step?.outcome === 'detained' ? 'Repeating' : 'In progress')
      : semester < student.semester ? 'Completed' : '';
    const { gpa, arrears, creditsEarned } = summarise(marks);
    return {
      semester, year: Math.ceil(semester / 2), academicYear: `${start + Math.ceil(semester / 2) - 1}-${start + Math.ceil(semester / 2)}`,
      className: className.get(classId) || null, outcome, gpa, arrears, creditsEarned, attendance: percent(present),
      recorded: ids.length > 0,
      subjects: ids.map((subjectId) => {
        const s = subjectById.get(subjectId) || {};
        const m = marks.find((x) => x.subjectId === subjectId);
        const internal = (n) => { const t = tests.find((x) => x.subjectId === subjectId && x.internalNumber === n); return t ? num(t.totalScore) : null; };
        return {
          subjectId, code: s.subject_code, name: s.subject_name, credits: num(m?.credits ?? s.credits),
          internal1: internal(1), internal2: internal(2), total: m ? num(m.totalMarks) : null, grade: m?.grade || null,
          status: m?.status || null, attempts: m?.attempts || 0, attendance: percent(present.filter((a) => a.subjectId === subjectId)),
        };
      }).sort((a, b) => String(a.code).localeCompare(String(b.code))),
    };
  });

  // what is left for someone who may not see past semesters
  const trim = (s) => {
    if (s.semester >= floor) return s;
    const finished = results && s.semester === floor - 1;
    const subjects = s.subjects.filter((x) => x.status && (finished || x.status === 'fail'))
      .map((x) => ({ ...x, internal1: null, internal2: null, attendance: null }));
    return subjects.length
      ? { ...s, subjects, attendance: null, ...(finished ? {} : { gpa: null, creditsEarned: 0, arrears: subjects.length }) }
      : null;
  };
  const semesters = past ? all : currentOnly ? all.filter((s) => s.semester >= floor) : all.map(trim).filter(Boolean);
  const overall = summarise(latest);
  return {
    student: {
      id: student.id, name: `${student.firstName} ${student.lastName || ''}`.trim(), rollNumber: student.rollNumber,
      batch: student.batch, semester: student.semester, status: student.status,
    },
    summary: { currentOnly: !past, cgpa: cgpaOf(latest) ?? 0, arrears: overall.arrears, creditsEarned: overall.creditsEarned, attendance: percent(past ? attendance : attendance.filter((a) => a.semester >= floor)) },
    semesters,
  };
}
