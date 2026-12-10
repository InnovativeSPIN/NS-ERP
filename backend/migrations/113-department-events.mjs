// Planner events can belong to one department (set by its HOD); empty means the whole college
import 'dotenv/config';
import { sequelize } from '../config/db.js';

const columns = await sequelize.getQueryInterface().describeTable('principal_events');
if (!columns.department_id) await sequelize.query('ALTER TABLE principal_events ADD COLUMN department_id INT NULL');
console.log('principal_events: department_id ready');
await sequelize.close();
