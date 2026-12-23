// Creates the Leave Admin login (reads every leave record, prints approved forms, makes reports).
// Run once on the server, from backend/:  node scripts/create-leave-admin.mjs
// Only adds a role and a user; an existing login is left as it is.
import 'dotenv/config';
import crypto from 'crypto';
const { models } = await import('../models/index.js');

const email = 'leaveadmin@nscet.org';
let role = await models.Role.findOne({ where: { role_name: 'leave-admin' } });
role ||= await models.Role.create({ role_id: (await models.Role.max('role_id')) + 1, role_name: 'leave-admin' });
if (await models.User.findOne({ where: { email } })) {
  console.log(`${email} already exists; nothing changed.`);
} else {
  const password = process.argv[2] || `Leave-${crypto.randomBytes(5).toString('hex')}!`;
  await models.User.create({ name: 'Leave Admin', email, password, role_id: role.role_id });
  console.log(`Leave Admin created\n  Login: ${email}\n  Password: ${password}\nSign in and change the password.`);
}
process.exit(0);
