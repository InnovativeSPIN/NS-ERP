// Temporary lock after repeated wrong passwords (kept in memory: a server restart clears it)
const WINDOW = 15 * 60 * 1000;
const LIMITS = { pair: 5, account: 20 };
const failures = new Map();

const recent = (key) => {
  const list = (failures.get(key) || []).filter((time) => Date.now() - time < WINDOW);
  if (list.length) failures.set(key, list); else failures.delete(key);
  return list;
};

// After a password reset the old wrong tries no longer count
export const clearLoginFailures = (email) => {
  const account = email.toLowerCase();
  for (const key of failures.keys()) if (key === account || key.startsWith(`${account}|`)) failures.delete(key);
};

export const loginGuard = (req, res, next) => {
  const { password } = req.body || {};
  const email = req.body?.email ?? req.body?.studentId;
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    return res.status(400).json({ success: false, error: 'Please provide an email and password', message: 'Please provide an email and password' });
  }
  const account = email.trim().toLowerCase();
  const pair = `${account}|${req.ip}`;
  if (recent(pair).length >= LIMITS.pair || recent(account).length >= LIMITS.account) {
    const message = 'Too many wrong passwords. Try again after 15 minutes.';
    return res.status(429).json({ success: false, error: message, message });
  }
  res.on('finish', () => {
    if (res.statusCode === 401) {
      for (const key of [pair, account]) failures.set(key, [...recent(key), Date.now()]);
    } else if (res.statusCode < 300) {
      failures.delete(pair);
      failures.delete(account);
    }
  });
  next();
};
