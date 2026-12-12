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

/** Runs once, on the first start after this update: every subject uploaded so far belongs to the past semester. */
export async function archiveExistingSubjectsOnce() {
  const key = 'subjects_archived_v1';
  if (await models.SystemSetting.findByPk(key)) return;
  const [n] = await models.Subject.update({ status: 'archived' }, { where: { status: { [Op.ne]: 'archived' } }, hooks: false });
  await models.SystemSetting.upsert({ key, value: { archived: n, at: new Date().toISOString() } });
  console.log(`Subjects: ${n} existing subjects moved to past records`);
}
