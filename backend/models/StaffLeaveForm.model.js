import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';

// A staff member's casual leave, on-duty or one-hour permission form.
export const StaffLeaveForm = sequelize.define('StaffLeaveForm', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  faculty_id: { type: DataTypes.INTEGER, allowNull: false },
  kind: { type: DataTypes.STRING(12), allowNull: false }, // cl | od | permission
  from_date: { type: DataTypes.DATEONLY, allowNull: false },
  to_date: { type: DataTypes.DATEONLY, allowNull: false },
  details: { type: DataTypes.JSON, allowNull: false },
  status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'pending' }, // pending | hod_approved | approved | rejected
  hod_id: { type: DataTypes.INTEGER, allowNull: true },
  decided_by: { type: DataTypes.STRING(150), allowNull: true },
  remarks: { type: DataTypes.STRING(500), allowNull: true },
}, { tableName: 'staff_leave_forms', underscored: true, indexes: [{ fields: ['faculty_id'] }, { fields: ['status'] }] });

// One e-signature per login: a student, a staff record, or an office user.
export const Signature = sequelize.define('Signature', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  owner_type: { type: DataTypes.STRING(10), allowNull: false }, // student | faculty | user
  owner_id: { type: DataTypes.INTEGER, allowNull: false },
  image: { type: DataTypes.TEXT('medium'), allowNull: false },
}, { tableName: 'e_signatures', underscored: true, indexes: [{ unique: true, fields: ['owner_type', 'owner_id'] }] });
