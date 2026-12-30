import { randomBytes } from 'crypto';
import { models, sequelize } from '../models/index.js';

// The Leave Admin login is always listed in the Super Admin's Admins page. It starts with a
// random password nobody knows; the Super Admin sets one there (Edit) before it can be used.
export async function ensureLeaveAdmin() {
  const { Role, User, PushNotification } = models;
  // an older database lists the logins that can be notified; the missing ones are added after the rest, so saved rows keep theirs
  const [[column]] = await sequelize.query("SHOW COLUMNS FROM push_notifications LIKE 'recipient_type'");
  const missing = PushNotification.rawAttributes.recipient_type.values.filter((v) => !column.Type.includes(`'${v}'`));
  if (column.Type.startsWith('enum(') && missing.length) {
    await sequelize.query(`ALTER TABLE push_notifications MODIFY recipient_type ${column.Type.slice(0, -1)},${missing.map((v) => `'${v}'`).join(',')}) NOT NULL`);
  }
  // the Secretary answers the Principal's requests; the login itself is created in Super Admin > Admins
  if (!await Role.findOne({ where: { role_name: 'secretary' } })) await Role.create({ role_id: (await Role.max('role_id')) + 1, role_name: 'secretary' });
  let role = await Role.findOne({ where: { role_name: 'leave-admin' } });
  role ||= await Role.create({ role_id: (await Role.max('role_id')) + 1, role_name: 'leave-admin' });
  if (await User.findOne({ where: { role_id: role.role_id } })) return;
  await User.create({
    name: 'Leave Admin',
    email: 'leaveadmin@nscet.org',
    password: randomBytes(24).toString('hex'),
    role_id: role.role_id,
  });
  console.log('Leave Admin login added: set its password in Super Admin > Admins');
}
