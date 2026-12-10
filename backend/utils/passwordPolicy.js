import { randomInt } from 'crypto';
import ErrorResponse from './errorResponse.js';

export const passwordProblem = (value) => {
  const password = typeof value === 'string' ? value : '';
  if (password.length < 4) return 'The new password must be at least 4 characters long';
  return null;
};

// The default passwords accounts are given. Admins may hand them out; nobody may keep one.
const STARTING = /^(student|faculty|hod|principal|vp|executive|academicadmin|superadmin|examcell)123$/i;
const isStarting = (value) => STARTING.test(String(value ?? '').trim());

// An account still on a weak or default password may only change it until it has. On in production,
// or when REQUIRE_STRONG_PASSWORDS=true; off in development so the seeded test logins keep working.
export const mustChangePassword = (password) => {
  const setting = process.env.REQUIRE_STRONG_PASSWORDS;
  const enforced = setting ? setting === 'true' : process.env.NODE_ENV === 'production';
  return enforced && typeof password === 'string' && (isStarting(password) || Boolean(passwordProblem(password.trim())));
};

// For a new account created without a password. No look-alike characters (0/O, 1/l/I).
export const temporaryPassword = () => {
  const letters = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const pick = (set) => set[randomInt(set.length)];
  const chars = [pick(letters), pick(digits)];
  while (chars.length < 10) chars.push(pick(letters + digits));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
};

// For routes where the user chooses a new password
export const validateNewPassword = (req, res, next) => {
  const problem = passwordProblem(req.body?.newPassword ?? req.body?.password);
  return problem ? next(new ErrorResponse(problem, 400)) : next();
};

// For a user choosing their own password: a default one does not count as a change
export const validateOwnPassword = (req, res, next) =>
  isStarting(req.body?.newPassword ?? req.body?.password)
    ? next(new ErrorResponse('That is a default password. Choose one of your own', 400))
    : validateNewPassword(req, res, next);
