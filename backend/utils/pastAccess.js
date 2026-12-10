// A department head sees the earlier semesters of their department's students only with the super admin's
// permission, which lasts one day from the moment it is given.
import { DataTypes as T, Op } from 'sequelize';
import { sequelize } from '../models/index.js';

export const ACCESS_HOURS = 24;

export const PastAccessRequest = sequelize.define('PastAccessRequest', {
  id: { type: T.INTEGER, primaryKey: true, autoIncrement: true },
  hodId: { type: T.INTEGER, allowNull: false },
  departmentId: { type: T.INTEGER, allowNull: false },
  reason: { type: T.STRING(500), allowNull: false },
  status: { type: T.ENUM('pending', 'approved', 'rejected'), allowNull: false, defaultValue: 'pending' },
  decidedBy: { type: T.STRING(150), allowNull: true },
  decidedAt: { type: T.DATE, allowNull: true },
  expiresAt: { type: T.DATE, allowNull: true },
}, { tableName: 'past_access_requests', indexes: [{ fields: ['hodId'] }] });

/** What the screens show: an approval that has run out is "expired". */
export const stateOf = (row) => (row.status === 'approved' && new Date(row.expiresAt) <= new Date() ? 'expired' : row.status);

/** This department head's permission: the one in force, otherwise the latest request. */
export async function accessState(hodId, departmentId) {
  const mine = { hodId, departmentId };
  const grant = await PastAccessRequest.findOne({
    where: { ...mine, status: 'approved', expiresAt: { [Op.gt]: new Date() } }, order: [['expiresAt', 'DESC']],
  });
  const row = grant || await PastAccessRequest.findOne({ where: mine, order: [['id', 'DESC']] });
  return { granted: Boolean(grant), status: row ? stateOf(row) : null, expiresAt: grant?.expiresAt || null };
}
