import { DataTypes } from 'sequelize';
import { models } from '../models/index.js';

// Columns added to tables that already exist (sync() only creates whole tables).
const ADDED = [['users', 'designation', { type: DataTypes.STRING(100), allowNull: true }]];

export default async function addMissingColumns() {
  const query = models.User.sequelize.getQueryInterface();
  for (const [table, column, definition] of ADDED) {
    if (!(await query.describeTable(table))[column]) await query.addColumn(table, column, definition);
  }
}
