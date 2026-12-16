// Runs every minute: reminds staff every 10 minutes until their hour is marked or they have read the reminder, and tells HODs what needs them.
// An hour that passes its cut-off without attendance is kept as pending (nobody is marked absent), and the
// HOD and class in-charge are warned until it is entered. No reminders are sent on holidays.
import { Op } from 'sequelize';
import { models, sequelize } from '../models/index.js';
import { todayLocal } from '../utils/dates.js';
import {
  FirstHourPermission, PendingHour, hoursOf, isHoliday, awayFaculty, minutes, minutesOf, staffRecipient, pendingHours,
} from '../utils/attendanceHours.js';

// How far back a restarted server looks for hours it missed
const LOOK_BACK_DAYS = 7;
const WARN_MINUTES = 10;
// staff are reminded again this often until the hour is marked (half a minute early, as the timer drifts)
const REPEAT_MS = 9.5 * 60 * 1000;
// Remark on rows the earlier rule created; adding a holiday still removes them
export const AUTO_REMARK = 'Auto-marked absent';
const SINCE_KEY = 'attendance_pending_since';

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

const dateBack = (date, days) => {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() - days);
  return d.toLocaleDateString('en-CA');
};

/** The first day pending hours are collected from, so older history is not suddenly reported. */
async function pendingSince(today) {
  const [row] = await select('SELECT value FROM system_settings WHERE `key` = :key', { key: SINCE_KEY });
  if (row) return String(row.value).replace(/"/g, '');
  await models.SystemSetting.create({ key: SINCE_KEY, value: today });
  return today;
}

/** Keeps every hour that is past its cut-off and still not fully entered. */
async function collectPending(today, current) {
  const since = await pendingSince(today);
  for (let back = LOOK_BACK_DAYS; back >= 0; back -= 1) {
    const date = dateBack(today, back);
    if (date < since || await isHoliday(date)) continue;
    const hours = (await hoursOf(date)).filter((h) => h.rule && (back > 0 || current >= minutes(h.rule.graceEnd)));
    if (!hours.length) continue;
    const classIds = [...new Set(hours.map((h) => h.classId))];
    const [students, saved] = await Promise.all([
      select("SELECT id, classId, lab_group AS labGroup FROM student_profile WHERE classId IN (:classIds) AND status = 'active'", { classIds }),
      select(`SELECT student_id AS studentId, period_slot_id AS periodSlotId FROM student_attendance
               WHERE attendance_date = :date AND class_id IN (:classIds) AND approval_status <> 'draft'`, { date, classIds }),
    ]);
    const done = new Set(saved.map((r) => `${r.studentId}|${r.periodSlotId}`));
    for (const h of hours) {
      const mine = students.filter((s) => s.classId === h.classId);
      const batch = h.labGroup && mine.some((s) => s.labGroup) ? h.labGroup : '';
      if (!mine.some((s) => (!batch || s.labGroup === batch) && !done.has(`${s.id}|${h.periodSlotId}`))) continue;
      await PendingHour.findOrCreate({
        where: { attendance_date: date, class_id: h.classId, period_slot_id: h.periodSlotId, lab_group: batch },
        defaults: { subject_id: h.subjectId, faculty_id: h.facultyId, hour: h.hour },
      });
    }
  }
}

/** Warns the HOD and class in-charge: at once for each of today's hours, and once a day for older ones. */
async function warnPending(today) {
  const pending = await pendingHours();
  if (!pending.length) return;
  const classIds = [...new Set(pending.map((p) => p.classId))];
  const [hods, incharges, sent] = await Promise.all([
    models.Faculty.findAll({ where: { role_id: 7, status: 'active' }, attributes: ['faculty_id', 'department_id'], raw: true }),
    select(`SELECT i.class_id AS classId, f.faculty_id AS facultyId, f.role_id AS roleId, f.department_id AS departmentId
              FROM class_incharges i JOIN faculty_profiles f ON f.faculty_id = i.faculty_id
             WHERE i.status = 'active' AND i.class_id IN (:classIds)`, { classIds }),
    models.PushNotification.findAll({
      where: { category: 'pending_attendance', createdAt: { [Op.gte]: new Date(`${today}T00:00:00`) } },
      attributes: ['recipient_type', 'recipient_id', 'title'], raw: true,
    }),
  ]);
  const told = new Set(sent.map((n) => `${n.recipient_type}|${n.recipient_id}|${n.title}`));
  const warn = async (to, departmentId, title, message, actionUrl) => {
    const key = `${to.recipient_type}|${to.recipient_id}|${title}`;
    if (told.has(key)) return;
    told.add(key);
    await models.PushNotification.create({ ...to, department_id: departmentId, category: 'pending_attendance', title, message, action_url: actionUrl });
  };

  const older = new Map(); // one daily summary for each person
  for (const p of pending) {
    const people = [
      ...hods.filter((h) => h.department_id === p.departmentId).map((h) => ({
        to: { recipient_type: 'department-admin', recipient_id: h.faculty_id }, departmentId: p.departmentId, url: '/admin/department-admin/attendance',
      })),
      ...incharges.filter((i) => i.classId === p.classId).map((i) => ({
        to: staffRecipient(i.facultyId, i.roleId), departmentId: i.departmentId, url: '/faculty/attendance',
      })),
    ];
    for (const person of people) {
      if (p.date === today) {
        await warn(person.to, person.departmentId, `Warning: attendance pending, ${p.className} hour ${p.hour}`,
          `${p.subjectCode}, ${p.className} hour ${p.hour} has no attendance. Staff: ${p.facultyName}. The class's HOD must enter it.`, person.url);
      } else {
        const key = `${person.to.recipient_type}|${person.to.recipient_id}`;
        const entry = older.get(key) || { ...person, hours: new Set() };
        entry.hours.add(`${p.date}|${p.classId}|${p.periodSlotId}|${p.labGroup}`);
        older.set(key, entry);
      }
    }
  }
  for (const { to, departmentId, url, hours } of older.values()) {
    await warn(to, departmentId, 'Warning: earlier attendance is still pending',
      `${hours.size} hour(s) from earlier days still have no attendance.`, url);
  }
}

export async function watchAttendance(now = new Date()) {
  const date = todayLocal();
  const current = minutesOf(now);
  await collectPending(date, current);
  if (await isHoliday(date)) return;
  await warnPending(date);
  const hours = (await hoursOf(date)).filter((h) => h.rule && current >= minutes(h.rule.start)
    && current < minutes(h.rule.graceEnd));
  if (!hours.length) return;

  const classIds = [...new Set(hours.map((h) => h.classId))];
  const [students, saved, away, permissions, hods, sent] = await Promise.all([
    select("SELECT id, classId, lab_group AS labGroup FROM student_profile WHERE classId IN (:classIds) AND status = 'active'", { classIds }),
    select(`SELECT student_id AS studentId, period_slot_id AS periodSlotId FROM student_attendance
             WHERE attendance_date = :date AND class_id IN (:classIds) AND approval_status <> 'draft'`, { date, classIds }),
    awayFaculty(date),
    FirstHourPermission.findAll({ where: { attendance_date: date }, raw: true }),
    models.Faculty.findAll({ where: { role_id: 7, status: 'active' }, attributes: ['faculty_id', 'department_id'], raw: true }),
    models.PushNotification.findAll({
      where: { createdAt: { [Op.gte]: new Date(`${date}T00:00:00`) } }, attributes: ['recipient_type', 'recipient_id', 'title', 'createdAt', 'is_read'],
      order: [['createdAt', 'ASC']], raw: true,
    }),
  ]);
  const done = new Set(saved.map((r) => `${r.studentId}|${r.periodSlotId}`));
  // when each message was last sent today
  const told = new Map(sent.map((n) => [`${n.recipient_type}|${n.recipient_id}|${n.title}`, new Date(n.createdAt).getTime()]));
  // messages whose latest copy the person has already read: those are not repeated
  const seen = new Map(sent.map((n) => [`${n.recipient_type}|${n.recipient_id}|${n.title}`, Boolean(n.is_read)]));
  const hodOf = new Map(hods.map((h) => [h.department_id, h.faculty_id]));

  // once a day, or again after `every` milliseconds when given
  const notify = async (to, departmentId, title, message, actionUrl, category = 'pending_attendance', every = null) => {
    const key = `${to.recipient_type}|${to.recipient_id}|${title}`;
    const last = told.get(key);
    if (last !== undefined && (!every || now.getTime() - last < every)) return false;
    told.set(key, now.getTime());
    await models.PushNotification.create({ ...to, department_id: departmentId, category, title, message, action_url: actionUrl });
    return true;
  };
  const notifyHod = (departmentId, title, message, category) => (hodOf.has(departmentId)
    ? notify({ recipient_type: 'department-admin', recipient_id: hodOf.get(departmentId) }, departmentId, title, message, '/admin/department-admin/attendance', category)
    : null);

  for (const h of hours) {
    try {
      const mine = students.filter((s) => s.classId === h.classId);
      const batched = h.labGroup && mine.some((s) => s.labGroup);
      const missing = mine.filter((s) => (!batched || s.labGroup === h.labGroup) && !done.has(`${s.id}|${h.periodSlotId}`));
      if (!missing.length) continue;

      const { deadline, graceEnd } = h.rule;
      const label = `${h.className} hour ${h.hour}${h.labGroup ? ` (batch ${h.labGroup})` : ''}`;
      const what = `${h.subjectCode} - ${h.subjectName}, ${label}`;

      if (away.has(h.facultyId)) {
        if (current >= minutes(deadline)) {
          await notifyHod(h.departmentId, `Staff away: ${label}`, `${h.facultyName} is away. Please enter the attendance for ${what}.`);
        }
        continue;
      }

      const staff = staffRecipient(h.facultyId, h.facultyRoleId);
      // a newer reminder replaces the earlier ones of this hour in the bell, so they do not pile up
      const remind = async (title, message, every = REPEAT_MS) => {
        const titles = [`Mark attendance: ${label}`, `Last ${WARN_MINUTES} minutes: ${label}`, `Deadline passed: ${label}`];
        const key = `${staff.recipient_type}|${staff.recipient_id}|${title}`;
        if (seen.get(key)) return false;
        const due = !told.has(key) || (every && now.getTime() - told.get(key) >= every);
        if (due) await models.PushNotification.update({ is_read: true }, { where: { ...staff, title: titles, is_read: false } });
        return notify(staff, h.facultyDepartmentId, title, message, '/faculty/attendance', 'pending_attendance', every);
      };
      const permission = permissions.find((p) => p.class_id === h.classId && p.period_slot_id === h.periodSlotId && p.faculty_id === h.facultyId)?.status;

      if (current < minutes(deadline) - WARN_MINUTES) {
        await remind(`Mark attendance: ${label}`, `Mark attendance for ${what} before ${deadline}.`);
      } else if (current < minutes(deadline)) {
        await remind(`Last ${WARN_MINUTES} minutes: ${label}`, `Attendance for ${what} closes at ${deadline}.`);
      } else if (current < minutes(graceEnd)) {
        await remind(`Deadline passed: ${label}`, permission === 'approved'
          ? `Your HOD allowed it. Mark ${what} before ${graceEnd}.`
          : permission === 'pending'
            ? `Waiting for your HOD's permission for ${what}. It ends at ${graceEnd}.`
            : `Ask your HOD for permission and mark ${what} before ${graceEnd}, or only the class's HOD can enter it.`);
        if (permission === 'pending' && current >= minutes(graceEnd) - WARN_MINUTES) {
          await notifyHod(h.facultyDepartmentId, `Request waiting: ${label}`, `${h.facultyName} is waiting for your permission. It ends at ${graceEnd}.`, 'attendance_approval');
        }
      }
    } catch (error) {
      console.error(`Attendance watch failed for class ${h.classId} hour ${h.hour}:`, error.message);
    }
  }
}

let running = false;
export const startAttendanceWatch = () => {
  // ATTENDANCE_AUTO=off switches off reminders and pending-hour warnings (for test or demo copies)
  if (process.env.ATTENDANCE_AUTO === 'off') return;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await watchAttendance();
    } catch (error) {
      console.error('Attendance watch failed:', error.message);
    } finally {
      running = false;
    }
  }, 60 * 1000).unref();
};
