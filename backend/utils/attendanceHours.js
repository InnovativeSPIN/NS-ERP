// Attendance time limits for every teaching hour of the day.
// Staff mark an hour freely until its deadline, then only with the HOD's permission until the cut-off,
// and not at all after that (the hour then stays pending, see services/attendanceWatch.js).
// The HOD of the class's department can always enter it.
import { startedSql, startOf } from './attendanceStart.js';
import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';
import { todayLocal, weekdayOf } from './dates.js';
import { settings } from './collegeSettings.js';

export const FirstHourPermission = sequelize.define('FirstHourPermission', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  attendance_date: { type: DataTypes.DATEONLY, allowNull: false },
  class_id: { type: DataTypes.INTEGER, allowNull: false },
  subject_id: { type: DataTypes.INTEGER, allowNull: false },
  period_slot_id: { type: DataTypes.INTEGER, allowNull: false },
  faculty_id: { type: DataTypes.INTEGER, allowNull: false },
  reason: { type: DataTypes.STRING(255), allowNull: false },
  status: { type: DataTypes.ENUM('pending', 'approved', 'rejected'), allowNull: false, defaultValue: 'pending' },
  decided_by: { type: DataTypes.INTEGER },
  decided_at: { type: DataTypes.DATE },
}, {
  tableName: 'first_hour_permissions', // the table keeps its first name; it now holds every hour
  timestamps: true,
  indexes: [{ unique: true, fields: ['attendance_date', 'class_id', 'subject_id', 'period_slot_id', 'faculty_id'], name: 'first_hour_once' }],
});

export const Holiday = sequelize.define('Holiday', {
  date: { type: DataTypes.DATEONLY, primaryKey: true },
  name: { type: DataTypes.STRING(150), allowNull: false },
  addedBy: { type: DataTypes.STRING(150) },
}, { tableName: 'holidays', timestamps: true });

export const minutes = (time) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};
export const minutesOf = (now) => now.getHours() * 60 + now.getMinutes();

// An hour that passed its cut-off without attendance. It stays until the attendance is saved.
export const PendingHour = sequelize.define('PendingHour', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  attendance_date: { type: DataTypes.DATEONLY, allowNull: false },
  class_id: { type: DataTypes.INTEGER, allowNull: false },
  subject_id: { type: DataTypes.INTEGER, allowNull: false },
  period_slot_id: { type: DataTypes.INTEGER, allowNull: false },
  lab_group: { type: DataTypes.STRING(20), allowNull: false, defaultValue: '' },
  faculty_id: { type: DataTypes.INTEGER, allowNull: false },
  hour: { type: DataTypes.INTEGER, allowNull: false },
  resolved_at: { type: DataTypes.DATE },
}, {
  tableName: 'attendance_pending_hours',
  timestamps: true,
  indexes: [{ unique: true, fields: ['attendance_date', 'class_id', 'period_slot_id', 'lab_group'], name: 'pending_hour_once' }],
});

/** The limits of one hour for a year of study, or null when that hour has none. */
export const ruleFor = (year, hour) => {
  if (!(year >= 1 && year <= 4)) return null;
  // An "hour" is the Nth teaching period of the class's day; the times are set by the super admin
  const found = settings().timings[year <= 2 ? 'junior' : 'senior'][hour - 1];
  if (!found) return null;
  const first = hour === 1;
  return {
    hour,
    start: found.start,
    deadline: (first && process.env.FIRST_HOUR_DEADLINE) || found.deadline,
    graceEnd: (first && process.env.FIRST_HOUR_GRACE_END) || found.cutoff,
  };
};

/** 'open' = enter freely, 'permission' = needs the HOD, 'closed' = only the HOD can enter. Server local time. */
export const windowState = (dateStr, rule, now = new Date()) => {
  const today = todayLocal();
  if (dateStr < today) return 'closed';
  if (dateStr > today) return 'open';
  const current = minutesOf(now);
  if (current < minutes(rule.deadline)) return 'open';
  return current < minutes(rule.graceEnd) ? 'permission' : 'closed';
};

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

const idList = (value) => {
  try {
    const list = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(list) ? list.map(Number) : [];
  } catch {
    return [];
  }
};

const teachingSlots = () => select(
  "SELECT id, period_number AS periodNumber FROM period_slots WHERE slot_type = 'teaching' AND is_active = 1 ORDER BY slot_order");

/** 1 for the first teaching period of a day with these breaks, 2 for the next, and so on. */
const hourNumber = (slots, breakIds, periodSlotId) => {
  const breaks = new Set(idList(breakIds));
  return slots.filter((s) => !breaks.has(s.id)).findIndex((s) => s.id === Number(periodSlotId)) + 1;
};

/** The limits of one period of one class, or null when the class has no active timetable or no limit there. */
export const ruleOfPeriod = async (classId, periodSlotId) => {
  const [row] = await select(
    `SELECT c.semester, tm.break_period_ids AS breakIds FROM classes c
       JOIN timetable_master tm ON tm.class_id = c.id AND tm.status = 'active'
      WHERE c.id = :classId LIMIT 1`, { classId });
  if (!row) return null;
  return ruleFor(Math.ceil(Number(row.semester) / 2), hourNumber(await teachingSlots(), row.breakIds, periodSlotId));
};

/** Every timetabled hour of a day, with any substitute applied and each hour's limits. */
export const hoursOf = async (dateStr, filter = '1 = 1', replacements = {}) => {
  const [slots, rows] = await Promise.all([teachingSlots(), select(
    `SELECT DISTINCT c.id AS classId, c.name AS className, c.department_id AS departmentId, c.semester,
            COALESCE(c.academic_year, tm.academic_year) AS academicYear, tm.break_period_ids AS breakIds,
            tms.period_slot_id AS periodSlotId, tms.lab_group AS labGroup, tms.id AS masterSlotId, ps.period_number AS periodNumber,
            s.id AS subjectId, s.subject_code AS subjectCode, s.subject_name AS subjectName,
            f.faculty_id AS facultyId, f.Name AS facultyName, f.department_id AS facultyDepartmentId, f.role_id AS facultyRoleId
       FROM timetable_master tm
       JOIN classes c ON c.id = tm.class_id AND c.status = 'active'
       JOIN timetable_master_slots tms ON tms.master_id = tm.id AND tms.day = :day AND COALESCE(tms.session_type, 'theory') NOT IN ('free', 'break')
       JOIN period_slots ps ON ps.id = tms.period_slot_id AND ps.slot_type = 'teaching'
       LEFT JOIN timetable_overlay o
         ON o.master_id = tm.id AND DATE(o.overlay_date) = :dateStr AND o.period_slot_id = tms.period_slot_id AND o.status = 'active'
       JOIN subjects s ON s.id = COALESCE(o.substitute_subject_id, tms.subject_id)
       JOIN faculty_profiles f ON f.faculty_id = COALESCE(o.substitute_faculty_id, tms.faculty_id)
      WHERE tm.status = 'active' AND ${startedSql('c.id', ':dateStr')} AND ${filter}
      ORDER BY c.name, tms.period_slot_id`,
    { day: weekdayOf(dateStr), dateStr, ...replacements })]);
  return rows.map(({ breakIds, ...row }) => {
    const hour = hourNumber(slots, breakIds, row.periodSlotId);
    return { ...row, hour, rule: ruleFor(Math.ceil(Number(row.semester) / 2), hour) };
  });
};

/** Sundays and the dates the super admin added. */
export const isHoliday = async (dateStr) => weekdayOf(dateStr) === 'Sunday' || Boolean(await Holiday.findByPk(dateStr));

/** Staff who are not at work that day: approved leave, or entered as absent, on leave or on duty. */
export const awayFaculty = async (dateStr) => {
  const rows = await select(
    `SELECT applicantId AS id FROM leaves
      WHERE applicantType = 'faculty' AND COALESCE(overall_status, '') NOT IN ('rejected', 'cancelled')
        AND (status = 'approved' OR overall_status IN ('approved', 'executive_approved'))
        AND :dateStr BETWEEN DATE(startDate) AND DATE(endDate)
     UNION SELECT faculty_id FROM faculty_leave_schedules WHERE is_active = 1 AND :dateStr BETWEEN DATE(from_date) AND DATE(to_date)
     UNION SELECT staff_id FROM staff_attendance_entry
      WHERE DATE(work_date) = :dateStr AND period_session_number IS NULL AND attendance_status IN ('Absent', 'On-Leave', 'On-Duty')`,
    { dateStr });
  return new Set(rows.map((r) => Number(r.id)));
};

export const AWAY_MESSAGE = 'You are on leave or marked absent for this day, so you cannot mark attendance.';

/** Why this staff member may not save this period right now, or null when they may. */
export const markingBlock = async ({ date, classId, subjectId, periodSlotId, facultyId }) => {
  if ((await awayFaculty(date)).has(Number(facultyId))) return AWAY_MESSAGE;
  const start = await startOf(classId);
  if (start && date < start) return `Attendance for this class starts on ${start.split('-').reverse().join('-')}.`;
  if (await isHoliday(date)) return null;
  const rule = await ruleOfPeriod(classId, periodSlotId);
  if (!rule) return null;
  const state = windowState(date, rule);
  if (state === 'open') return null;
  if (state === 'closed') {
    return `Attendance for hour ${rule.hour} closed at ${rule.graceEnd}. Ask your HOD to enter or correct it.`;
  }
  const permitted = await FirstHourPermission.findOne({
    where: { attendance_date: date, class_id: classId, subject_id: subjectId, period_slot_id: periodSlotId, faculty_id: facultyId, status: 'approved' },
    attributes: ['id'],
  });
  return permitted ? null : `The ${rule.deadline} deadline for hour ${rule.hour} has passed. Ask your HOD for permission (until ${rule.graceEnd}).`;
};

/** Where in-app and push notifications for a staff member go: HODs and principals have their own lists. */
export const staffRecipient = (facultyId, roleId) => ({
  recipient_type: Number(roleId) === 7 ? 'department-admin' : [3, 4].includes(Number(roleId)) ? 'executiveadmin' : 'faculty',
  recipient_id: facultyId,
});

/** Closes the pending hours whose attendance has been saved since. */
export const resolvePending = () => sequelize.query(
  `UPDATE attendance_pending_hours p SET p.resolved_at = NOW()
    WHERE p.resolved_at IS NULL AND EXISTS (
      SELECT 1 FROM student_attendance a JOIN student_profile s ON s.id = a.student_id
       WHERE a.attendance_date = p.attendance_date AND a.class_id = p.class_id AND a.period_slot_id = p.period_slot_id
         AND a.approval_status <> 'draft' AND (p.lab_group = '' OR s.lab_group = p.lab_group))`);

/** Hours still waiting for attendance, oldest first. A date later declared a holiday is left out. */
export const pendingHours = async (filter = '1 = 1', replacements = {}) => {
  await resolvePending();
  return select(
    `SELECT p.attendance_date AS date, p.hour, p.class_id AS classId, c.name AS className, c.department_id AS departmentId,
            p.subject_id AS subjectId, s.subject_code AS subjectCode, p.period_slot_id AS periodSlotId, p.lab_group AS labGroup,
            p.faculty_id AS facultyId, f.Name AS facultyName
       FROM attendance_pending_hours p
       JOIN classes c ON c.id = p.class_id
       JOIN subjects s ON s.id = p.subject_id
       JOIN faculty_profiles f ON f.faculty_id = p.faculty_id
      WHERE p.resolved_at IS NULL AND p.attendance_date NOT IN (SELECT date FROM holidays) AND ${startedSql('p.class_id', 'p.attendance_date')} AND ${filter}
      ORDER BY p.attendance_date, c.name, p.hour`, replacements);
};
