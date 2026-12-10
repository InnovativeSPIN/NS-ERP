// One-time setup on a new PC:  node setup.mjs
// Installs the packages, writes backend/.env (with fresh secrets) and loads the database.
// Needs Node 20+ and MySQL 8+. Set your MySQL login first, either by editing backend/.env after the first run
// or by passing MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE in the environment.
import { execSync } from 'child_process';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { randomBytes } from 'crypto';
import { createRequire } from 'module';
import path from 'path';

const root = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: 'inherit' });

run('npm install', path.join(root, 'backend'));
run('npm install', path.join(root, 'frontend'));

const envFile = path.join(root, 'backend', '.env');
if (!existsSync(envFile)) {
  let text = readFileSync(path.join(root, 'backend', '.env.example'), 'utf8');
  const require = createRequire(path.join(root, 'backend', 'package.json'));
  const keys = require('web-push').generateVAPIDKeys();
  const set = (k, v) => { text = text.replace(new RegExp(`^${k}=.*$`, 'm'), `${k}=${v}`); };
  set('JWT_SECRET', randomBytes(48).toString('hex'));
  set('VAPID_PUBLIC_KEY', keys.publicKey);
  set('VAPID_PRIVATE_KEY', keys.privateKey);
  for (const k of ['MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE', 'MYSQL_HOST', 'MYSQL_PORT']) if (process.env[k]) set(k, process.env[k]);
  writeFileSync(envFile, text);
  console.log('\nWrote backend/.env. Open it and check MYSQL_USER / MYSQL_PASSWORD (and SMTP_* if you want password-reset emails).');
}

try {
  run('node database/restore.mjs');
} catch {
  console.log('\nCould not load the database. Fix the MySQL login in backend/.env, then run:  node database/restore.mjs');
  process.exit(1);
}
console.log('\nDone. Start the app:\n  npm --prefix backend start\n  npm --prefix frontend run dev\nThen open http://localhost:8086');
