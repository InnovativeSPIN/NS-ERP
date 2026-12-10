// Creates the support staff directory table and the view-only vice-principal role. Safe to run again.
// Run: node migrations/110-support-staff-and-vice-principal.mjs
import 'dotenv/config';
import { sequelize } from '../config/db.js';
import initModels, { models } from '../models/index.js';
import { SupportStaff } from '../routes/support-staff.routes.js';

try {
  await sequelize.authenticate();
  initModels();
  await SupportStaff.sync();
  if (!(await models.Role.findOne({ where: { role_name: 'vice-principal' } }))) {
    await models.Role.create({ role_id: Number(await models.Role.max('role_id')) + 1, role_name: 'vice-principal' });
  }
  console.log('support_staff table and vice-principal role are ready');
  process.exit(0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
