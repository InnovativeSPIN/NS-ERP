// Internal exams: the HOD's dates, the coaching classes that follow from them, and the Internal 1 / 2 split.
// Coaching is a record of staff workload only. It never creates or changes student attendance.
import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';
import { hoursOf, isHoliday, awayFaculty } from './attendanceHours.js';

export const InternalExamCycle = sequelize.define('InternalExamCycle', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  department_id: { type: DataTypes.INTEGER, allowNull: false },
  semester: { type: DataTypes.INTEGER, allowNull: false },
  number: { type: DataTypes.INTEGER, allowNull: false }, // 1 or 2
  from_date: { type: DataTypes.DATEONLY, allowNull: false },
  to_date: { type: DataTypes.DATEONLY, allowNull: false },
  created_by: { type: DataTypes.INTEGER },
}, { tableName: 'internal_exam_cycles', timestamps: true });

export const InternalExam = sequelize.define('InternalExam', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  cycle_id: { type: DataTypes.INTEGER, allowNull: false },
  exam_date: { type: DataTypes.DATEONLY, allowNull: false },
  subject_id: { type: DataTypes.INTEGER, allowNull: false },
  // the exam fills the day up to and including this hour
  ends_after_hour: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 3 },
}, {
  tableName: 'internal_exams',
  timestamps: true,
  indexes: [{ unique: true, fields: ['cycle_id', 'exam_date'], name: 'one_exam_a_day' }],
});

export const CoachingHour = sequelize.define('CoachingHour', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  exam_id: { type: DataTypes.INTEGER, allowNull: false },
  coaching_date: { type: DataTypes.DATEONLY, allowNull: false },
  class_id: { type: DataTypes.INTEGER, allowNull: false },
  period_slot_id: { type: DataTypes.INTEGER, allowNull: false },
  hour: { type: DataTypes.INTEGER, allowNull: false },
  subject_id: { type: DataTypes.INTEGER, allowNull: false },
  subject_faculty_id: { type: DataTypes.INTEGER }, // who teaches the subject
  faculty_id: { type: DataTypes.INTEGER }, // who takes the coaching; empty until someone is chosen
  note: { type: DataTypes.STRING(255) },
  handover_reason: { type: DataTypes.STRING(255) },
  cancelled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'coaching_hours',
  timestamps: true,
  indexes: [{ unique: true, fields: ['coaching_date', 'class_id', 'period_slot_id'], name: 'coaching_once' }],
});

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

export const dayBefore = (date) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/** Whether a class is inside its internal exam dates, when any staff member may mark its timetable. */
export const inExamPeriod = async (classId, date) => (await select(
  `SELECT 1 FROM internal_exam_cycles x JOIN classes c ON c.department_id = x.department_id AND c.semester = x.semester
    WHERE c.id = :classId AND :date BETWEEN x.from_date AND x.to_date LIMIT 1`, { classId, date })).length > 0;

/** The one staff member who teaches a subject to a class. */
const subjectStaff = async (classId, subjectId) => {
  const [row] = await select(
    `SELECT t.faculty_id AS id FROM timetable_master_slots t JOIN timetable_master m ON m.id = t.master_id AND m.status = 'active'
      WHERE m.class_id = :classId AND t.subject_id = :subjectId AND t.faculty_id IS NOT NULL
      UNION ALL SELECT faculty_id FROM faculty_subject_assignments WHERE class_id = :classId AND subject_id = :subjectId AND status = 'active'
      LIMIT 1`, { classId, subjectId });
  return row?.id || null;
};

/** Why this staff member cannot take a coaching hour, or null. */
const unavailable = async (facultyId, date, periodSlotId) => {
  if (!facultyId) return 'No staff is set for this subject';
  if ((await awayFaculty(date)).has(Number(facultyId))) return 'Subject staff is on leave';
  const [duty] = await select('SELECT id FROM invigilation_duties WHERE facultyId = :facultyId AND date = :date LIMIT 1', { facultyId, date });
  if (duty) return 'Subject staff has invigilation duty';
  const [other] = await select(
    'SELECT id FROM coaching_hours WHERE faculty_id = :facultyId AND coaching_date = :date AND period_slot_id = :periodSlotId AND cancelled = 0 LIMIT 1',
    { facultyId, date, periodSlotId });
  return other ? 'Subject staff is coaching another class this hour' : null;
};

/**
 * Brings a cycle's coaching hours in line with its exams.
 * The day before an exam, the classes left after that day's own exam (or, on a day without one, after the hour
 * the next exam ends) become coaching for the next exam's subject. A Sunday or holiday gets none.
 * Hours already handed over or cancelled are left as they are.
 */
export const planCoaching = async (cycleId) => {
  const cycle = await InternalExamCycle.findByPk(cycleId, { raw: true });
  const exams = cycle ? await InternalExam.findAll({ where: { cycle_id: cycleId }, order: [['exam_date', 'ASC']], raw: true }) : [];
  const classes = cycle ? await select(
    "SELECT id FROM classes WHERE department_id = :d AND semester = :s AND status = 'active'",
    { d: cycle.department_id, s: cycle.semester }) : [];

  const wanted = new Map();
  for (const exam of exams) {
    const date = dayBefore(exam.exam_date);
    if (await isHoliday(date)) continue;
    const own = exams.find((e) => e.exam_date === date);
    const after = own ? own.ends_after_hour : exam.ends_after_hour;
    for (const { id: classId } of classes) {
      const hours = await hoursOf(date, 'c.id = :classId', { classId });
      for (const h of hours) {
        if (h.hour > after) wanted.set(`${date}|${classId}|${h.periodSlotId}`, { exam, date, classId, periodSlotId: h.periodSlotId, hour: h.hour });
      }
    }
  }

  const examIds = (await InternalExam.findAll({ where: { cycle_id: cycleId }, attributes: ['id'], raw: true })).map((e) => e.id);
  const existing = await CoachingHour.findAll({ where: { exam_id: examIds.length ? examIds : [0] } });
  for (const row of existing) {
    const key = `${row.coaching_date}|${row.class_id}|${row.period_slot_id}`;
    const plan = wanted.get(key);
    if (plan && plan.exam.id === row.exam_id && plan.exam.subject_id === row.subject_id) wanted.delete(key);
    else await row.destroy();
  }

  for (const plan of wanted.values()) {
    const staff = await subjectStaff(plan.classId, plan.exam.subject_id);
    const problem = await unavailable(staff, plan.date, plan.periodSlotId);
    await CoachingHour.findOrCreate({
      where: { coaching_date: plan.date, class_id: plan.classId, period_slot_id: plan.periodSlotId },
      defaults: {
        exam_id: plan.exam.id, hour: plan.hour, subject_id: plan.exam.subject_id,
        subject_faculty_id: staff, faculty_id: problem ? null : staff, note: problem,
      },
    });
  }
};

/** The coaching hours of a cycle's exams that no longer exist. */
export const dropCoaching = (examIds) => CoachingHour.destroy({ where: { exam_id: examIds.length ? examIds : [0] } });

// Internal 1 runs to the end date of the first internal exams; Internal 2 from the next day to the end of the second.
// A semester number comes back a year later, so only exam dates within half a year of the class count.
export const periodOf = (cycles, departmentId, semester, date) => {
  const near = (c) => c.department_id === departmentId && c.semester === semester
    && Math.abs(new Date(c.to_date) - new Date(date)) <= 180 * 86400000;
  const first = cycles.find((c) => near(c) && c.number === 1);
  if (!first) return null;
  if (date <= first.to_date) return 1;
  const second = cycles.find((c) => near(c) && c.number === 2);
  return !second || date <= second.to_date ? 2 : null;
};
