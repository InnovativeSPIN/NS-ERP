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

/**
 * Who teaches these classes this semester, from any department: faculty_id -> Set of class ids (timetable and subject
 * allocation). The class's current semester is that of its active timetable, so last semester's staff are left out.
 */
export async function handlersOf(classIds) {
  // the same year of a department can have more than one class record, so their staff count together
  const rows = classIds.length ? await select(
    `WITH same AS (SELECT c.id classId, o.id other,
                          COALESCE((SELECT MAX(t.semester) FROM timetable_master t WHERE t.class_id = c.id AND t.status = 'active'), c.semester) semester
                     FROM classes c JOIN classes o
                       ON o.id = c.id OR (o.department_id = c.department_id AND CEIL(o.semester / 2) = CEIL(c.semester / 2)
                                          AND COALESCE(o.section, '') = COALESCE(c.section, ''))
                    WHERE c.id IN (:classIds))
     SELECT s.faculty_id id, same.classId FROM same
       JOIN timetable_master m ON m.class_id = same.other AND m.status = 'active' AND m.semester = same.semester
       JOIN timetable_master_slots s ON s.master_id = m.id WHERE s.faculty_id IS NOT NULL
     UNION SELECT a.faculty_id, same.classId FROM same
       JOIN faculty_subject_assignments a ON a.class_id = same.other AND a.status = 'active'
       JOIN subjects sub ON sub.id = a.subject_id AND sub.semester = same.semester`, { classIds }) : [];
  const out = new Map();
  for (const r of rows) out.set(r.id, (out.get(r.id) || new Set()).add(r.classId));
  return out;
}

/** A colleague of one's own department can take any class; anyone else only a class they already teach. */
export const canCover = (person, classId) => person.own || person.classes.includes(classId);

/**
 * Own department, and staff of other departments who teach one of these classes (`own` false, department in the name).
 * `busy` lists the keys of the hours each one cannot take.
 */
export async function staffFor(facultyId, periods) {
  const handlers = await handlersOf([...new Set(periods.map((p) => p.classId).filter(Boolean))]);
  const rows = await select(
    `SELECT f.faculty_id id, f.Name name, f.department_id = me.department_id own, COALESCE(d.short_name, d.full_name) department
       FROM faculty_profiles f JOIN faculty_profiles me ON me.faculty_id = :facultyId LEFT JOIN departments d ON d.id = f.department_id
      WHERE f.status = 'active' AND f.faculty_id <> :facultyId AND (f.department_id = me.department_id OR f.faculty_id IN (:others))
      ORDER BY own DESC, f.Name`, { facultyId, others: [0, ...handlers.keys()] });
  const staff = rows.map((r) => ({
    id: r.id, name: r.own || !r.department ? r.name : `${r.name} (${r.department})`,
    own: Boolean(r.own), classes: [...(handlers.get(r.id) || [])],
  }));
  if (!staff.length || !periods.length) return staff.map((s) => ({ ...s, busy: [] }));
  const ids = staff.map((s) => s.id);
  const dates = [...new Set(periods.map((p) => p.date))];

  const teaching = await select(
    `SELECT s.faculty_id, s.day, s.period_slot_id FROM timetable_master_slots s
       JOIN timetable_master m ON m.id = s.master_id AND m.status = 'active' AND m.semester <> 8 WHERE s.faculty_id IN (:ids)`, { ids });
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
