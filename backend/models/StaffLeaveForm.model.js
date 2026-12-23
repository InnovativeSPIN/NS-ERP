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
  status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'pending' }, // pending | hod_approved | approved | rejected | cancelled | cancel_requested | reversed
  hod_id: { type: DataTypes.INTEGER, allowNull: true },
  decided_by: { type: DataTypes.STRING(150), allowNull: true },
  remarks: { type: DataTypes.STRING(500), allowNull: true },
}, { tableName: 'staff_leave_forms', underscored: true, indexes: [{ fields: ['faculty_id'] }, { fields: ['status'] }] });

// A manual credit or deduction by the Super Admin. Rows are never changed or removed: they are the audit trail.
export const StaffLeaveAdjustment = sequelize.define('StaffLeaveAdjustment', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  faculty_id: { type: DataTypes.INTEGER, allowNull: false },
  field: { type: DataTypes.STRING(12), allowNull: false }, // cl | overall_cl | lop | od | permission
  days: { type: DataTypes.DECIMAL(5, 1), allowNull: false },
  month: { type: DataTypes.STRING(7), allowNull: false }, // YYYY-MM
  note: { type: DataTypes.STRING(500), allowNull: false },
  by: { type: DataTypes.STRING(150), allowNull: false },
}, { tableName: 'staff_leave_adjustments', underscored: true, indexes: [{ fields: ['faculty_id'] }] });

// The supporting document sent with a form (base64), one per form.
export const StaffLeaveProof = sequelize.define('StaffLeaveProof', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  form_id: { type: DataTypes.INTEGER, allowNull: false },
  name: { type: DataTypes.STRING(200), allowNull: false },
  mime: { type: DataTypes.STRING(40), allowNull: false },
  data: { type: DataTypes.TEXT('long'), allowNull: false },
}, { tableName: 'staff_leave_proofs', underscored: true, indexes: [{ unique: true, fields: ['form_id'] }] });

// One e-signature per login: a student, a staff record, or an office user.
export const Signature = sequelize.define('Signature', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  owner_type: { type: DataTypes.STRING(10), allowNull: false }, // student | faculty | user
  owner_id: { type: DataTypes.INTEGER, allowNull: false },
  image: { type: DataTypes.TEXT('medium'), allowNull: false },
}, { tableName: 'e_signatures', underscored: true, indexes: [{ unique: true, fields: ['owner_type', 'owner_id'] }] });
