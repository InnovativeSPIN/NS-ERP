import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';

// One row per Transfer Certificate. The student leaves every roster, but this row keeps who they were.
export const StudentTransferHistory = sequelize.define('StudentTransferHistory', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  student_id: { type: DataTypes.INTEGER, allowNull: false },
  register_no: { type: DataTypes.STRING(50), allowNull: false },
  name: { type: DataTypes.STRING(200), allowNull: false },
  department_id: { type: DataTypes.INTEGER, allowNull: true },
  department: { type: DataTypes.STRING(120), allowNull: true },
  class_name: { type: DataTypes.STRING(150), allowNull: true },
  semester: { type: DataTypes.INTEGER, allowNull: true },
  batch: { type: DataTypes.STRING(30), allowNull: true },
  reason: { type: DataTypes.STRING(500), allowNull: true },
  tc_date: { type: DataTypes.DATEONLY, allowNull: false },
  issued_by: { type: DataTypes.STRING(150), allowNull: false },
  issued_by_role: { type: DataTypes.STRING(40), allowNull: true },
  snapshot: { type: DataTypes.JSON, allowNull: true }, // the student's profile as it was, without the password
}, { tableName: 'student_transfer_history', timestamps: true, updatedAt: false });
