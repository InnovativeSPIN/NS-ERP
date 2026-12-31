// Moves MECH from the odd to the even semester of 2026-2027, once, at server start, with the ordinary
// promotion: nothing is deleted, the finished semester becomes past records and it can be undone on the
// promotion screen. First years are under S&H and stay where they are.
import { sequelize, models } from '../models/index.js';
import { promote } from '../services/promotion.js';
import { isCurrentBatch } from '../services/promotionAll.js';

const KEY = 'mech_even_sem_2026';
// after the even semester ends this must never run (say, on a freshly restored database)
const LAST_DAY = new Date(2027, 4, 1);
// second to fourth years' attendance in the new semester starts here
const ATTENDANCE_FROM = '2027-01-04';

export async function promoteMech(now = new Date()) {
  if (now >= LAST_DAY || await models.SystemSetting.findByPk(KEY)) return;
  const mech = await models.Department.findOne({ where: { short_name: 'MECH' } });
  if (!mech) return;

  const groups = await models.Student.findAll({
    where: { departmentId: mech.id, status: 'active' }, attributes: ['id', 'batch', 'semester'], raw: true,
  });
  const odd = new Map();
  for (const s of groups.filter((x) => x.semester % 2 === 1 && isCurrentBatch(x.batch, now))) {
    const key = `${s.batch}|${s.semester}`;
    (odd.get(key) || odd.set(key, { departmentId: mech.id, batch: s.batch, semester: s.semester, promoteIds: [] }).get(key)).promoteIds.push(s.id);
  }

  await sequelize.transaction(async (transaction) => {
    for (const group of odd.values()) {
      const { runId } = await promote(group, 'Server update 2026-12-31', transaction);
      const moved = await models.StudentSemesterHistory.findAll({ where: { runId }, attributes: ['toClassId', 'toSemester'], raw: true, transaction });
      for (const classId of new Set(moved.filter((m) => m.toSemester >= 3).map((m) => m.toClassId).filter(Boolean))) {
        await sequelize.query('INSERT IGNORE INTO attendance_starts (class_id, start_date) VALUES (:classId, :from)',
          { replacements: { classId, from: ATTENDANCE_FROM }, transaction });
      }
    }
    // empty odd-semester classes left over from earlier set-ups would still be listed as current
    await sequelize.query(`UPDATE classes c SET c.status = 'inactive' WHERE c.department_id = :d AND c.status = 'active' AND c.semester % 2 = 1
      AND NOT EXISTS (SELECT 1 FROM student_profile p WHERE p.classId = c.id AND p.status = 'active')`, { replacements: { d: mech.id }, transaction });
    await sequelize.query(`UPDATE timetable_master t JOIN classes c ON c.id = t.class_id SET t.status = 'inactive'
      WHERE c.department_id = :d AND c.status = 'inactive' AND t.status = 'active'`, { replacements: { d: mech.id }, transaction });
    // the signed MECH timetables must load again, into the even-semester classes
    if (odd.size) await sequelize.query("DELETE FROM timetable_imports WHERE name LIKE '2026-even:MECH:%'", { transaction });
    await models.SystemSetting.create({ key: KEY, value: { groups: odd.size, at: now.toISOString() } }, { transaction });
  });
  console.log(`MECH moved to the even semester: ${odd.size} group(s)`);
}
