// Once, at server start: brings the current M.E. MFE subjects back and puts past subjects back in the past.
// Two updates of 2026-12-31 caused this. One took back the M.E. MFE promotion, which closed the semester 2 and 4
// classes and so hid their subjects. The other made every archived subject active. Nothing is deleted here.
import { Op, QueryTypes, literal } from 'sequelize';
import { models, sequelize } from '../models/index.js';
import { promote, courseOf } from '../services/promotion.js';
import { restoreIfPast } from './archiveSubjects.js';
import { oldSubjectSql } from './pastRecords.js';

const KEY = 'mfe_subjects_restored_2027';
const UNDONE_BY = 'Server update 2026-12-31';
// after the even semester ends this must never run (say, on a freshly restored database)
const LAST_DAY = new Date(2027, 4, 1);
// the college's list of current M.E. MFE subjects
const CODES = ['MF25006', 'MF25017', 'MF25201', 'MF25202', 'MF25203', 'MF25204', 'MF25206'];

const clean = (code) => String(code || '').replace(/\s+/g, '').toUpperCase();

/** Promotes again the students that the update had moved back, if they are still where it put them. */
async function promoteAgain(departmentId) {
  const runs = await models.PromotionRun.findAll({ where: { departmentId, status: 'undone', performedBy: UNDONE_BY, undoneBy: UNDONE_BY }, raw: true });
  for (const run of runs.filter((r) => courseOf(r.batch).semesters === 4)) {
    const moved = await models.StudentSemesterHistory.findAll({ where: { runId: run.id, outcome: 'promoted' }, attributes: ['studentId'], raw: true });
    const here = await models.Student.findAll({
      where: { id: moved.map((m) => m.studentId), departmentId, batch: run.batch, semester: run.fromSemester, status: 'active' }, attributes: ['id'], raw: true,
    });
    if (!here.length) continue; // the college has already moved them itself
    await promote({ departmentId, batch: run.batch, semester: run.fromSemester, promoteIds: here.map((s) => s.id) }, 'Server update 2027-01-02');
    console.log(`M.E. MFE ${run.batch}: ${here.length} student(s) in semester ${run.toSemester} again`);
  }
}

/** Shows each subject on the list that is hidden. */
async function showListed(mechId) {
  const ids = (await models.Department.findAll({ where: { [Op.or]: [{ id: mechId }, { parent_id: mechId }] }, attributes: ['id'], raw: true })).map((d) => d.id);
  const rows = (await models.Subject.findAll({ where: { department_id: ids, subject_code: { [Op.like]: 'MF%' } } })).filter((s) => CODES.includes(clean(s.subject_code)));
  for (const code of CODES) {
    const mine = rows.filter((s) => clean(s.subject_code) === code);
    if (!mine.length) { console.warn(`M.E. MFE subject ${code} is not in the database`); continue; }
    const hidden = await models.Subject.findAll({ where: { id: mine.map((s) => s.id), [Op.and]: [literal(oldSubjectSql())] }, attributes: ['id'], raw: true });
    const back = mine.filter((s) => s.status !== 'active' || hidden.some((h) => h.id === s.id));
    if (back.length === mine.length) { // a copy that already shows is enough
      const subject = back.sort((a, b) => b.id - a.id)[0];
      // a link to an open class is enough to show it: restoreIfPast would retire that link and the staff allocation
      const [{ n }] = await sequelize.query(`SELECT COUNT(*) n FROM subject_class_mappings m JOIN classes c ON c.id = m.class_id AND c.status = 'active'
        WHERE m.subject_id = :id AND m.status = 'active'`, { replacements: { id: subject.id }, type: QueryTypes.SELECT });
      if (Number(n) || !await restoreIfPast(subject)) await subject.update({ status: 'active' });
      console.log(`M.E. MFE subject ${code} shown again`);
    }
  }
  return rows.map((s) => s.id);
}

/** Archives again what the update made active, except subjects a current class uses or someone has edited since. */
async function archiveAgain(keep) {
  const setting = await models.SystemSetting.findByPk('subjects_restored_2026');
  const saved = typeof setting?.value === 'string' ? JSON.parse(setting.value) : setting?.value;
  const ids = (saved?.ids || []).filter((id) => !keep.includes(id));
  if (!ids.length) return [];
  // an empty class left over from an earlier set-up does not count
  const current = "c.status = 'active' AND EXISTS (SELECT 1 FROM student_profile p WHERE p.classId = c.id AND p.status = 'active')";
  const rows = await sequelize.query(`SELECT s.id FROM subjects s WHERE s.id IN (:ids) AND s.status = 'active' AND s.updated_at <= :until
    AND NOT EXISTS (SELECT 1 FROM subject_class_mappings m JOIN classes c ON c.id = m.class_id AND ${current} WHERE m.subject_id = s.id AND m.status = 'active')
    AND NOT EXISTS (SELECT 1 FROM faculty_subject_assignments a JOIN classes c ON c.id = a.class_id AND ${current} WHERE a.subject_id = s.id AND a.status = 'active')
    AND NOT EXISTS (SELECT 1 FROM timetable_master_slots x JOIN timetable_master t ON t.id = x.master_id AND t.status = 'active' JOIN classes c ON c.id = t.class_id AND ${current} WHERE x.subject_id = s.id)`,
  { replacements: { ids, until: new Date(new Date(saved.at).getTime() + 1000) }, type: QueryTypes.SELECT });
  const past = rows.map((r) => r.id);
  if (past.length) await models.Subject.update({ status: 'archived' }, { where: { id: past }, hooks: false });
  console.log(`Subjects: ${past.length} past subject(s) put back in the past records (${ids.length - past.length} are already there, in use or edited)`);
  return past;
}

export async function restoreMfe(now = new Date()) {
  if (now >= LAST_DAY || await models.SystemSetting.findByPk(KEY)) return;
  const mech = await models.Department.findOne({ where: { short_name: 'MECH' } });
  if (!mech) return;
  await promoteAgain(mech.id);
  const listed = await showListed(mech.id);
  const archived = await archiveAgain(listed);
  await models.SystemSetting.create({ key: KEY, value: { listed, archived, at: now.toISOString() } });
}
