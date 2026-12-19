// The class hours a leave, on-duty or permission form takes a staff member away from, and who can cover them.
import { sqlTime } from './periodTimes.js';
import { Op } from 'sequelize';
import { models, sequelize } from '../models/index.js';
import { StaffLeaveForm } from '../models/StaffLeaveForm.model.js';
import { hourOf, hourName } from './hourLabels.js';
import { weekdayOf } from './dates.js';
import { workingDates, inWindow, DEAD } from './staffLeaveRules.js';

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const iso = (v) => String(v instanceof Date ? v.toISOString() : v).slice(0, 10);

/** `window`: { from, to, half?: 'morning'|'afternoon', slot?: 'morning'|'evening' } (slot only for permission). */
export async function periodsFor(facultyId, window) {
  const dates = workingDates(window.from, window.to);
  if (!dates.length) return { periods: [], staff: [] };
  const slots = await select(
    `SELECT s.day, s.period_slot_id, s.subject_id, m.id master_id, m.class_id, m.break_period_ids,
            TIME_FORMAT(${sqlTime('m.semester', 's.period_slot_id', 'start')}, '%H:%i') start, TIME_FORMAT(${sqlTime('m.semester', 's.period_slot_id', 'end')}, '%H:%i') end,
            CONCAT_WS(' ', c.name, c.section) className, sub.subject_name subject
       FROM timetable_master_slots s
       JOIN timetable_master m ON m.id = s.master_id AND m.status = 'active'
       JOIN period_slots p ON p.id = s.period_slot_id
       JOIN classes c ON c.id = m.class_id
       JOIN subjects sub ON sub.id = s.subject_id
      WHERE s.faculty_id = :facultyId
      ORDER BY s.period_slot_id`, { facultyId });

  // hours already arranged (an earlier hour alteration or form) need nothing more
  const taken = await models.HourAlteration.findAll({
    where: { requesting_faculty_id: facultyId, alteration_date: { [Op.in]: dates }, substitute_status: { [Op.ne]: 'rejected' }, hod_status: { [Op.ne]: 'rejected' } },
    raw: true,
  });
  const arranged = new Set(taken.map((t) => `${iso(t.alteration_date)}|${t.period_slot_id}|${t.master_id}`));

  const periods = new Map();
  for (const date of dates) {
    const day = weekdayOf(date);
    for (const s of slots) {
      if (s.day !== day || !hourOf(s.break_period_ids, s.period_slot_id) || !inWindow(s, window)) continue;
      if (arranged.has(`${date}|${s.period_slot_id}|${s.master_id}`)) continue;
      const key = `${date}|${s.period_slot_id}|${s.master_id}`;
      periods.set(key, {
        key, date, day, start: s.start, end: s.end, className: s.className, subject: s.subject,
        periodLabel: hourName(s.break_period_ids, s.period_slot_id),
        periodSlotId: s.period_slot_id, masterId: s.master_id, classId: s.class_id, subjectId: s.subject_id,
      });
    }
  }
  const list = [...periods.values()];
  return { periods: list, staff: await staffFor(facultyId, list) };
}

/** Colleagues of the same department; `busy` lists the keys of the hours each one cannot take. */
export async function staffFor(facultyId, periods) {
  const staff = await select(
    `SELECT f.faculty_id id, f.Name name FROM faculty_profiles f
       JOIN faculty_profiles me ON me.faculty_id = :facultyId AND me.department_id = f.department_id
      WHERE f.status = 'active' AND f.faculty_id <> :facultyId ORDER BY f.Name`, { facultyId });
  if (!staff.length || !periods.length) return staff.map((s) => ({ ...s, busy: [] }));
  const ids = staff.map((s) => s.id);
  const dates = [...new Set(periods.map((p) => p.date))];

  const teaching = await select(
    `SELECT s.faculty_id, s.day, s.period_slot_id FROM timetable_master_slots s
       JOIN timetable_master m ON m.id = s.master_id AND m.status = 'active' WHERE s.faculty_id IN (:ids)`, { ids });
  const covering = await models.HourAlteration.findAll({
    where: { substitute_faculty_id: { [Op.in]: ids }, alteration_date: { [Op.in]: dates }, substitute_status: { [Op.ne]: 'rejected' }, hod_status: { [Op.ne]: 'rejected' } },
    raw: true,
  });
  const away = await StaffLeaveForm.findAll({
    where: { faculty_id: ids, kind: ['cl', 'od'], status: { [Op.notIn]: DEAD }, from_date: { [Op.lte]: dates.at(-1) }, to_date: { [Op.gte]: dates[0] } },
    raw: true,
  });
  const has = new Set([
    ...teaching.map((t) => `${t.faculty_id}|${t.day}|${t.period_slot_id}`),
    ...covering.map((c) => `${c.substitute_faculty_id}|${iso(c.alteration_date)}|${c.period_slot_id}`),
  ]);
  return staff.map((s) => ({
    ...s,
    busy: periods.filter((p) => has.has(`${s.id}|${p.day}|${p.periodSlotId}`) || has.has(`${s.id}|${p.date}|${p.periodSlotId}`)
      || away.some((a) => a.faculty_id === s.id && a.from_date <= p.date && p.date <= a.to_date)).map((p) => p.key),
  }));
}
