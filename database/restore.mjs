// Loads a database dump from database/dumps into the database named in backend/.env.
//   node database/restore.mjs [dump-name] [--force]      default dump: nscet_erp (the college data)
// Run from the project folder. Without --force it refuses to touch a database that already has tables.
import { createRequire } from 'module';
import { gunzipSync } from 'zlib';
import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const here = path.dirname(fileURLToPath(import.meta.url));
const backend = path.join(here, '..', 'backend');
const require = createRequire(path.join(backend, 'package.json'));
require('dotenv').config({ path: path.join(backend, '.env') });
const mysql = require('mysql2/promise');

const name = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'nscet_erp';
const file = path.join(here, 'dumps', `${name}.sql.gz`);
if (!existsSync(file)) throw new Error(`No dump named ${name}. Available: see database/dumps`);
const db = process.env.MYSQL_DATABASE;
const connection = await mysql.createConnection({
  host: process.env.MYSQL_HOST || '127.0.0.1', port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER, password: process.env.MYSQL_PASSWORD,
});
await connection.query(`CREATE DATABASE IF NOT EXISTS \`${db}\` CHARACTER SET utf8mb4`);
await connection.query(`USE \`${db}\``);
const [tables] = await connection.query('SHOW TABLES');
if (tables.length && !process.argv.includes('--force')) {
  console.log(`Database ${db} already has ${tables.length} tables - left alone. Use --force to replace them.`);
  process.exit(0);
}

// The dump uses the mysql client's DELIMITER command around triggers, which the driver does not know, so split it here
let delimiter = ';';
let statement = '';
for (const line of gunzipSync(readFileSync(file)).toString('utf8').split(/\r?\n/)) {
  const change = /^DELIMITER\s+(\S+)/.exec(line);
  if (change) { delimiter = change[1]; continue; }
  if (!statement && (!line.trim() || line.startsWith('--'))) continue;
  statement += `${line}\n`;
  if (line.trimEnd().endsWith(delimiter)) {
    await connection.query(statement.trimEnd().slice(0, -delimiter.length));
    statement = '';
  }
}
const [after] = await connection.query('SHOW TABLES');
console.log(`Loaded ${name} into ${db}: ${after.length} tables.`);
await connection.end();
