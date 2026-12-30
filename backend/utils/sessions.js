import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { DataTypes } from 'sequelize';
import { sequelize } from '../config/db.js';
import { models } from '../models/index.js';

// One row per account: the only session that may use the API right now
export const AuthSession = sequelize.define('AuthSession', {
  principal: { type: DataTypes.STRING(40), primaryKey: true },
  session_hash: { type: DataTypes.CHAR(64), allowNull: false },
}, { tableName: 'auth_sessions', timestamps: true });

const TABLE_KIND = { student_profile: 'student', faculty_profiles: 'faculty', users: 'user' };
const hash = (sid) => crypto.createHash('sha256').update(String(sid)).digest('hex');
const principalOfRecord = (record) =>
  `${TABLE_KIND[record.constructor.getTableName()]}:${record.getDataValue(record.constructor.primaryKeyAttribute)}`;
// `via`: a "My Teaching" token belongs to the office sign-in that opened it, and ends with it
const principalOfToken = (decoded) =>
  decoded.via || `${decoded.type === 'student' ? 'student' : ['faculty', 'department-admin'].includes(decoded.type) ? 'faculty' : 'user'}:${decoded.id}`;

// The mark travels inside the signed sign-in token, so the browser cannot remove it
export const CHANGE_FIRST = 'change-';
export const startSession = async (record, changeFirst = false) => {
  const sid = (changeFirst ? CHANGE_FIRST : '') + crypto.randomBytes(24).toString('hex');
  await AuthSession.upsert({ principal: principalOfRecord(record), session_hash: hash(sid) });
  return sid;
};

// An account is "in use" while its device has called the server in this many minutes.
// A device that was closed without logging out frees the account after that.
const IDLE_MS = (Number(process.env.LOGIN_IDLE_MINUTES) || 10) * 60000;

export const isSessionActive = async (decoded) => {
  if (!decoded?.sid) return false;
  const row = await AuthSession.findByPk(principalOfToken(decoded));
  if (!row || row.session_hash !== hash(decoded.sid)) return false;
  if (Date.now() - row.updatedAt > 60000) { // note "still here", at most once a minute
    row.changed('updatedAt', true);
    await row.save();
  }
  return true;
};

// Is someone else signed in to this account right now? The device that holds the session may sign in again.
export const sessionInUse = async (record, req) => {
  const row = await AuthSession.findByPk(principalOfRecord(record));
  if (!row || Date.now() - row.updatedAt >= IDLE_MS) return false;
  const tokens = [req.headers.authorization?.replace(/^Bearer /, ''), req.cookies?.token].filter(Boolean);
  return !tokens.some((token) => {
    try { return hash(jwt.verify(token, process.env.JWT_SECRET).sid) === row.session_hash; } catch { return false; }
  });
};

// The account and session behind an already authenticated request
export const sessionOfRequest = (req) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : req.cookies?.token;
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  return { principal: principalOfToken(decoded), session_hash: hash(decoded.sid) };
};

export const endSessionForToken = async (req) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : req.cookies?.token;
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const own = { principal: principalOfToken(decoded), session_hash: hash(decoded.sid) };
    await AuthSession.destroy({ where: own });
    await sequelize.models.DeviceToken?.destroy({ where: own }); // signing out on a phone stops its notifications
  } catch { /* no usable token: nothing to end */ }
};

// The signed-in person's own row, from the table they actually belong to
export const selfRecord = async (req) => {
  const Model = req.user.constructor;
  const id = Model === models.Faculty ? req.user.faculty_id : req.user.id;
  const options = { attributes: { include: ['password'] } };
  if (Model === models.Student) options.attributes = { exclude: ['userId'] };
  return Model.unscoped().findByPk(id, options);
};

// Any password change (own or by an administrator) signs that account out, and so does
// a change of post, department or standing: the open session still has the old access
const SIGN_OUT_ON = {
  users: ['password', 'role_id', 'isActive'],
  faculty_profiles: ['password', 'role_id', 'department_id', 'status'],
  student_profile: ['password', 'status'],
};
for (const Model of [models.User, models.Faculty, models.Student]) {
  Model.addHook('afterUpdate', 'endSessionOnAccessChange', async (record) => {
    const changed = SIGN_OUT_ON[Model.getTableName()].some((field) =>
      record.changed(field) && String(record.previous(field)) !== String(record.getDataValue(field)));
    if (!changed) return;
    const where = { principal: principalOfRecord(record) };
    await AuthSession.destroy({ where });
    await sequelize.models.DeviceToken?.destroy({ where }); // and no phone of theirs hears from us until it signs in again
  });
}
