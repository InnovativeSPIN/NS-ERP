// Puts the data of a full backup back. All tables or none.
import fs from 'fs';
import zlib from 'zlib';
import readline from 'readline';
import { sequelize } from '../models/index.js';

// Left as they are: the audit trail is immutable, and the rest describes the running system
export const KEPT = ['audit_logs', 'auth_sessions', 'backup_records', 'password_reset_codes', 'push_subscriptions', 'system_settings'];
const ISO = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(\.\d+)?Z$/;

const value = (v) => {
  if (typeof v === 'string') return v.replace(ISO, '$1 $2$3'); // the database stores UTC, as the export wrote it
  if (v && v.type === 'Buffer') return Buffer.from(v.data);
  if (v && typeof v === 'object') return JSON.stringify(v);
  return v;
};

export const readBackup = async (file) => {
  const tables = new Map();
  const lines = readline.createInterface({ input: fs.createReadStream(file).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line) continue;
    const { table, row } = JSON.parse(line);
    if (!tables.has(table)) tables.set(table, []);
    tables.get(table).push(row);
  }
  return tables;
};

export const restoreBackup = async (file) => {
  const backup = await readBackup(file);
  const columns = await sequelize.query(
    `SELECT c.table_name t, c.column_name c FROM information_schema.columns c
     JOIN information_schema.tables x ON x.table_schema = c.table_schema AND x.table_name = c.table_name AND x.table_type = 'BASE TABLE'
     WHERE c.table_schema = DATABASE() AND c.extra NOT LIKE '%VIRTUAL GENERATED%' AND c.extra NOT LIKE '%STORED GENERATED%'`,
    { type: sequelize.QueryTypes.SELECT });
  const live = new Map();
  for (const { t, c } of columns) live.set(t, (live.get(t) || new Set()).add(c));
  const names = [...live.keys()].filter((t) => !KEPT.includes(t));

  let restored = 0;
  await sequelize.transaction(async (transaction) => {
    const q = (sql, replacements) => sequelize.query(sql, { transaction, replacements });
    await q('SET FOREIGN_KEY_CHECKS = 0');
    await q('SET @cn_restore = 1'); // lets locked (promoted) records be put back
    try {
      for (const table of names) {
        await q(`DELETE FROM \`${table}\``); // a table with no rows in the backup was empty then
        const rows = backup.get(table) || [];
        const cols = rows.length ? Object.keys(rows[0]).filter((c) => live.get(table).has(c)) : [];
        for (let i = 0; i < rows.length; i += 500) {
          const chunk = rows.slice(i, i + 500);
          const marks = chunk.map(() => `(${cols.map(() => '?').join(',')})`).join(',');
          await q(`INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(',')}) VALUES ${marks}`, chunk.flatMap((r) => cols.map((c) => value(r[c]))));
          restored += chunk.length;
        }
      }
    } finally {
      await q('SET FOREIGN_KEY_CHECKS = 1');
      await q('SET @cn_restore = NULL');
    }
  });
  return { tables: names.length, rows: restored };
};
