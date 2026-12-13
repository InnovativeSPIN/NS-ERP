// A year with a single section is just "II IT"; letters stay only where there really are two (I Year CSE A and B).
import { models, sequelize } from '../models/index.js';

/** Runs once, on the first start after this update. */
export async function dropSingleSectionLettersOnce() {
  const key = 'class_section_letters_v1';
  if (await models.SystemSetting.findByPk(key)) return;
  const classes = await models.Class.findAll({ where: { status: 'active' }, raw: true });
  const groupOf = (c) => [c.department_id, c.branch_department_id, c.batch, c.semester].join('|');
  const sizes = new Map();
  for (const c of classes) sizes.set(groupOf(c), (sizes.get(groupOf(c)) || 0) + 1);

  const renamed = [];
  await sequelize.transaction(async (transaction) => {
    for (const c of classes) {
      if (!c.section || sizes.get(groupOf(c)) > 1) continue;
      const suffix = ` ${c.section}`;
      const name = c.name.endsWith(suffix) ? c.name.slice(0, -suffix.length) : c.name;
      await models.Class.update({ name, section: null }, { where: { id: c.id }, transaction, hooks: false });
      renamed.push({ id: c.id, name: c.name, section: c.section }); // what it was, to put it back if ever needed
    }
    await models.SystemSetting.upsert({ key, value: { renamed, at: new Date().toISOString() } }, { transaction });
  });
  console.log(`Classes: removed the section letter from ${renamed.length} single-section classes`);
}
