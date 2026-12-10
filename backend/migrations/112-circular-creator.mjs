// Circulars remember who posted them: logins come from three tables, so createdById alone is ambiguous
import 'dotenv/config';
import { sequelize } from '../config/db.js';

const columns = await sequelize.getQueryInterface().describeTable('announcements');
if (!columns.creatorName) await sequelize.query('ALTER TABLE announcements ADD COLUMN creatorName VARCHAR(255) NULL');
if (!columns.creatorKey) await sequelize.query('ALTER TABLE announcements ADD COLUMN creatorKey VARCHAR(40) NULL');
console.log('announcements: creatorName, creatorKey ready');
await sequelize.close();
