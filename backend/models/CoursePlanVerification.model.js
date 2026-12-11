import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';

// The Principal's / Vice Principal's "verified" mark on one allocation's course plan.
export const CoursePlanVerification = sequelize.define('CoursePlanVerification', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  assignment_id: { type: DataTypes.INTEGER, allowNull: false },
  role: { type: DataTypes.STRING(20), allowNull: false }, // 'principal' | 'vice-principal'
  verified_by: { type: DataTypes.STRING(150), allowNull: false },
  verified_at: { type: DataTypes.DATE, allowNull: false },
}, { tableName: 'course_plan_verifications', timestamps: false, indexes: [{ unique: true, fields: ['assignment_id', 'role'] }] });
