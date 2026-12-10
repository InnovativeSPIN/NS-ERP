// A readable export of tables as gzipped JSON lines in backend/db_backup (gitignored).
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { once } from 'events';
import { fileURLToPath } from 'url';
import { models, sequelize } from '../models/index.js';

export const BACKUP_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'db_backup');
const run = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT });

export async function writeBackup(type, tables, createdBy) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const name = `${type.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl.gz`;
  const gzip = zlib.createGzip();
  const file = gzip.pipe(fs.createWriteStream(path.join(BACKUP_DIR, name)));
  for (const table of tables) {
    for (let offset = 0; ; offset += 5000) {
      const rows = await run(`SELECT * FROM \`${table}\` LIMIT 5000 OFFSET ${offset}`);
      if (rows.length && !gzip.write(rows.map((row) => JSON.stringify({ table, row })).join('\n') + '\n')) await once(gzip, 'drain');
      if (rows.length < 5000) break;
    }
  }
  gzip.end();
  await once(file, 'finish');
  const sizeMb = (fs.statSync(path.join(BACKUP_DIR, name)).size / 1024 ** 2).toFixed(2);
  return models.BackupRecord.create({ name, type, sizeMb, createdBy });
}
