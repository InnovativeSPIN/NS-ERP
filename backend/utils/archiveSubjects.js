// Subjects of a promoted (closed) class move to the past records by themselves: status "archived".
// Nothing is deleted, and promotion undo makes them active again.
import { Op } from 'sequelize';
import { models, sequelize } from '../models/index.js';
import { oldSubjectSql } from './pastRecords.js';

/** Archives the active subjects whose classes have all been closed; returns their ids. */
export async function archiveClosedSubjects(transaction) {
  const rows = await models.Subject.findAll({
    where: { status: 'active', [Op.and]: [sequelize.literal(oldSubjectSql())] }, attributes: ['id'], raw: true, transaction,
  });
  const ids = rows.map((r) => r.id);
  if (ids.length) await models.Subject.update({ status: 'archived' }, { where: { id: ids }, transaction, hooks: false });
  return ids;
}

/** A past subject being taught again: its old class mappings and allocations are retired (kept as history) and it is listed as current. */
export async function restoreIfPast(subject, changes = {}) {
  const past = await models.Subject.count({ where: { id: subject.id, [Op.and]: [sequelize.literal(oldSubjectSql())] } });
  if (!past) return false;
  await sequelize.transaction(async (transaction) => {
    const where = { subject_id: subject.id };
    await models.SubjectClassMapping.update({ status: 'inactive' }, { where, transaction, hooks: false });
    await models.FacultySubjectAssignment.update({ status: 'inactive' }, { where, transaction, hooks: false });
    await subject.update({ ...changes, status: 'active' }, { transaction });
  });
  return true;
}

/** Runs once, on the first start after this update: every subject uploaded so far belongs to the past semester. */
export async function archiveExistingSubjectsOnce() {
  const key = 'subjects_archived_v1';
  if (await models.SystemSetting.findByPk(key)) return;
  const [n] = await models.Subject.update({ status: 'archived' }, { where: { status: { [Op.ne]: 'archived' } }, hooks: false });
  await models.SystemSetting.upsert({ key, value: { archived: n, at: new Date().toISOString() } });
  console.log(`Subjects: ${n} existing subjects moved to past records`);
}

/**
 * Once: takes back the archiving of subjects, which on the college server hid current-semester, M.E. and past course
 * details. Subjects taught only to classes that promotion has closed still list as earlier. The ids are kept.
 */
export async function restoreArchivedSubjectsOnce() {
  const key = 'subjects_restored_2026';
  if (await models.SystemSetting.findByPk(key)) return;
  const ids = (await models.Subject.findAll({ where: { status: 'archived' }, attributes: ['id'], raw: true })).map((r) => r.id);
  if (ids.length) await models.Subject.update({ status: 'active' }, { where: { id: ids }, hooks: false });
  await models.SystemSetting.create({ key, value: { ids, at: new Date().toISOString() } });
  console.log(`Subjects: ${ids.length} hidden subject(s) shown again`);
}
