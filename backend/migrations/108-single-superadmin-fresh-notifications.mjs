// Run once: node migrations/108-single-superadmin-fresh-notifications.mjs
// 1. Keeps superadmin@nscet.org as the only super admin; what the old accounts created is moved to it.
// 2. Empties every notification list and makes the bell start fresh (announcements themselves are kept).
// Take a database backup first. Running it again does not clear newer notifications.
import dotenv from 'dotenv';
dotenv.config();
const { default: initModels } = await import('../models/index.js');
const { sequelize } = await import('../config/db.js');
const models = initModels();

const KEEP = 'superadmin@nscet.org';
const REMOVE = ['nscetadmin@nscet.org', 'nscetadmin@gmail.com'];
const CLEARED_KEY = 'notifications_cleared_at';
const NOTIFICATION_TABLES = [
  'course_file_notifications', 'course_lesson_plan_notifications', 'exam_cell_notifications', 'leave_notifications_v2',
  'portfolio_notifications', 'push_notifications', 'student_notifications', 'timetable_notifications',
];

await models.SystemSetting.sync();
await sequelize.transaction(async (transaction) => {
  const run = (sql, replacements = {}) => sequelize.query(sql, { replacements, transaction });
  const rows = async (sql, replacements) => sequelize.query(sql, { replacements, transaction, type: sequelize.QueryTypes.SELECT });

  const [keep] = await rows('SELECT id FROM users WHERE email = :email AND role_id = 2', { email: KEEP });
  if (!keep) throw new Error(`${KEEP} is not a super admin in this database. Nothing was changed.`);
  const old = (await rows('SELECT id FROM users WHERE email IN (:emails)', { emails: REMOVE })).map((u) => u.id);
  if (old.length) {
    const ids = { to: keep.id, old, principals: old.map((id) => `user:${id}`) };
    await run('UPDATE subjects SET created_by = :to WHERE created_by IN (:old)', ids);
    await run('UPDATE timetable_master SET created_by = :to WHERE created_by IN (:old)', ids);
    await run('UPDATE announcements SET createdById = :to WHERE createdById IN (:old)', ids);
    await run('UPDATE exam_cell_submissions SET reviewed_by = :to WHERE reviewed_by IN (:old)', ids);
    await run('DELETE FROM auth_sessions WHERE principal IN (:principals)', ids);
    await run('DELETE FROM users WHERE id IN (:old)', ids);
  }
  console.log(`Removed ${old.length} old super admin account(s).`);

  const others = await rows('SELECT email FROM users WHERE role_id = 2 AND email <> :email', { email: KEEP });
  if (others.length) console.warn('Other super admin accounts still exist:', others.map((u) => u.email).join(', '));

  if (await models.SystemSetting.findByPk(CLEARED_KEY, { transaction })) {
    console.log('Notifications were already cleared once; left as they are.');
    return;
  }
  const existing = new Set((await rows('SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE()')).map((t) => t.name));
  let removed = 0;
  for (const table of NOTIFICATION_TABLES.filter((t) => existing.has(t))) {
    const [{ n }] = await rows(`SELECT COUNT(*) n FROM \`${table}\``);
    await run(`DELETE FROM \`${table}\``);
    removed += Number(n);
  }
  await models.SystemSetting.create({ key: CLEARED_KEY, value: { at: new Date().toISOString() } }, { transaction });
  console.log(`Cleared ${removed} notification(s).`);
});
await sequelize.close();
