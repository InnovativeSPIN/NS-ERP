// Forgot password: a 6-digit code is emailed, checked, then spent when the password changes
import crypto from 'crypto';
import { DataTypes, Op } from 'sequelize';
import { sequelize } from '../config/db.js';
import { models } from '../models/index.js';

export const CODE_MINUTES = 10;
const MAX_TRIES = 5;        // wrong guesses per code
const RESEND_SECONDS = 60;  // between two emails
const CODES_PER_HOUR = 5;

export const PasswordResetCode = sequelize.define('PasswordResetCode', {
  email: { type: DataTypes.STRING(191), primaryKey: true },
  code_hash: { type: DataTypes.CHAR(64), allowNull: false },
  expires_at: { type: DataTypes.DATE, allowNull: false },
  attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  sent_at: { type: DataTypes.DATE, allowNull: false },
  window_start: { type: DataTypes.DATE, allowNull: false },
  sent_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
}, { tableName: 'password_reset_codes', timestamps: false });

const hash = (email, code) =>
  crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${email}:${code}`).digest('hex');

const options = {
  Faculty: { attributes: { include: ['password'] } },
  Student: { attributes: { exclude: ['userId'] } },
  User: { attributes: { include: ['password'] } },
};

// One person can have a row in more than one table; all of them belong to the mailbox owner
export const findAccountsByEmail = async (email) => {
  const found = await Promise.all(
    Object.entries(options).map(([name, opts]) => models[name].findOne({ where: { email }, ...opts }))
  );
  return found.filter(Boolean);
};

/** A new code to email, or null when one was sent too recently or too often. */
export const createResetCode = async (email) => {
  const now = Date.now();
  const row = await PasswordResetCode.findByPk(email);
  const sameWindow = row && now - row.window_start.getTime() < 60 * 60 * 1000;
  if (row && now - row.sent_at.getTime() < RESEND_SECONDS * 1000) return null;
  if (sameWindow && row.sent_count >= CODES_PER_HOUR) return null;

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await PasswordResetCode.upsert({
    email,
    code_hash: hash(email, code),
    expires_at: new Date(now + CODE_MINUTES * 60 * 1000),
    attempts: 0,
    sent_at: new Date(now),
    window_start: sameWindow ? row.window_start : new Date(now),
    sent_count: sameWindow ? row.sent_count + 1 : 1,
  });
  return code;
};

export const isResetCodeValid = async (email, code) => {
  // Count the try before comparing, so parallel guesses cannot get extra ones
  const [counted] = await PasswordResetCode.update(
    { attempts: sequelize.literal('attempts + 1') },
    { where: { email, attempts: { [Op.lt]: MAX_TRIES }, expires_at: { [Op.gt]: new Date() } } }
  );
  if (!counted) return false;
  const row = await PasswordResetCode.findByPk(email);
  const ok = crypto.timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hash(email, code)));
  // A right code does not use up a try: it is checked again when the password is saved
  if (ok) await row.decrement('attempts');
  return ok;
};

/** Spends the code. False when another request already used it. */
export const spendResetCode = async (email, code) =>
  (await PasswordResetCode.update(
    { expires_at: new Date(0) },
    { where: { email, code_hash: hash(email, code), expires_at: { [Op.gt]: new Date() } } }
  ))[0] === 1;
