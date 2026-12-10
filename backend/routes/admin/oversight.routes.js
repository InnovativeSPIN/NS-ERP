// Executive audit log and backup/security screens.
import express from 'express';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { Op } from 'sequelize';
import { protect, authorize } from '../../middleware/auth.js';
import asyncHandler from '../../middleware/async.js';
import { actor } from '../../middleware/audit.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { models, sequelize } from '../../models/index.js';
import { writeBackup, BACKUP_DIR } from '../../services/backup.js';
import { REPORTS, REPORT_DIR, writeReport, reportRows, reportFiles } from '../../services/reportFiles.js';
import { FREQUENCIES, automation, schedules, saveSchedules, runSchedule } from '../../services/scheduler.js';
import { restoreBackup, KEPT } from '../../services/restore.js';

const router = express.Router();
const viewers = [protect, authorize('executiveadmin', 'superadmin', 'secretary')];
const operators = [protect, authorize('executiveadmin', 'superadmin')];
const run = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Names a department's people appear under in the log (the log has no department column).
// ponytail: matched by name/email, so two people with the same name in different departments both match
const departmentNames = async (id) => {
  const rows = await run(`
    SELECT name n FROM users WHERE department_id = :id UNION SELECT email FROM users WHERE department_id = :id
    UNION SELECT Name FROM faculty_profiles WHERE department_id = :id UNION SELECT email FROM faculty_profiles WHERE department_id = :id
    UNION SELECT TRIM(CONCAT(firstName, ' ', COALESCE(lastName, ''))) FROM student_profile WHERE departmentId = :id
    UNION SELECT Name FROM student_profile WHERE departmentId = :id UNION SELECT email FROM student_profile WHERE departmentId = :id`, { id });
  return rows.map((r) => r.n).filter(Boolean);
};

const instant = (value, name) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new ErrorResponse(`The "${name}" date is not valid`, 400);
  return date;
};

// The date range and person filters, shared by the log list, the charts and the report counts
const scope = async ({ from, to, department, user_name }) => {
  const start = instant(from, 'from');
  const end = instant(to, 'to');
  if (start && end && start > end) throw new ErrorResponse('The "from" date is after the "to" date', 400);
  const range = start && end ? { [Op.between]: [start, end] } : start ? { [Op.gte]: start } : end ? { [Op.lte]: end } : null;
  const people = [];
  if (user_name) people.push(user_name);
  const names = department ? await departmentNames(Number(department) || 0) : null;
  return { start, end, range, user: user_name || null, names, people };
};
const person = ({ user, names }, column) => [
  ...(user ? [{ [column]: user }] : []),
  ...(names ? [{ [column]: { [Op.in]: names } }] : []),
];

const logWhere = (query, s) => {
  const { module, action, search } = query;
  const where = { [Op.and]: person(s, 'user_name') };
  if (s.range) where.timestamp = s.range;
  if (module) where.module = module;
  if (action) where.action = action;
  if (search) where[Op.or] = ['details', 'action', 'module', 'user_name'].map((k) => ({ [k]: { [Op.like]: `%${search}%` } }));
  return where;
};

router.get('/audit/logs', viewers, asyncHandler(async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 50, 500);
  const data = await models.AuditLog.findAll({ where: logWhere(req.query, await scope(req.query)), order: [['timestamp', 'DESC']], limit });
  res.json({ success: true, data });
}));

// Every file the app builds in the browser (PDF or CSV) is reported here, so it can be counted
router.post('/report-downloads', protect, asyncHandler(async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 200);
  if (!/\.(pdf|csv|xlsx)$/i.test(name)) throw new ErrorResponse('A .pdf, .csv or .xlsx file name is required', 400);
  await models.AuditLog.create({ ...actor(req), module: 'Reports', action: 'Download Report', details: name, ip_address: req.ip, severity: 'Low' });
  res.locals.audited = true;
  res.status(201).json({ success: true });
}));

// One point per day: the chosen range (at most its last 31 days), otherwise the last 7
const dailyTrend = async (where, { start, end }) => {
  const last = new Date(end || Date.now());
  last.setHours(0, 0, 0, 0);
  const first = new Date(start || last);
  first.setHours(0, 0, 0, 0);
  if (!start) first.setDate(last.getDate() - 6);
  const days = new Map();
  for (const d = new Date(last); d >= first && days.size < 31; d.setDate(d.getDate() - 1)) days.set(d.toDateString(), { name: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }), value: 0 });
  const rows = await models.AuditLog.findAll({ where, attributes: ['timestamp'], raw: true });
  for (const r of rows) {
    const day = days.get(new Date(r.timestamp).toDateString());
    if (day) day.value += 1;
  }
  return [...days.values()].reverse();
};

const reportCounts = async (s) => {
  const logs = (extra) => models.AuditLog.count({ where: { ...extra, ...(s.range && { timestamp: s.range }), [Op.and]: person(s, 'user_name') } });
  const downloaded = (ext) => logs({ module: 'Reports', action: 'Download Report', details: { [Op.like]: `%.${ext}` } });
  const [pdf, csv, backups, backupDownloads] = await Promise.all([
    downloaded('pdf'), downloaded('csv'),
    models.BackupRecord.count({ where: { ...(s.range && { createdAt: s.range }), [Op.and]: person(s, 'createdBy') } }),
    logs({ module: 'Backup', action: 'Download Backup' }),
  ]);
  return { pdf, csv, backups, backupDownloads };
};

router.get('/audit/stats', viewers, asyncHandler(async (req, res) => {
  const filters = await scope(req.query);
  const where = logWhere(req.query, filters);
  const group = async (column) => (await models.AuditLog.findAll({
    where, attributes: [column, [sequelize.fn('COUNT', sequelize.col('id')), 'value']], group: [column], order: [[sequelize.literal('value'), 'DESC']], raw: true,
  })).map((r) => ({ name: r[column], value: Number(r.value) }));
  // dropdown choices come from the whole log, so a filter never empties them
  const choices = async (column) => (await run(`SELECT DISTINCT ${column} v FROM audit_logs ORDER BY v`)).map((r) => r.v);
  const [severity, modules, trend, topUsers, pending, reports, actions, users, moduleNames, departments] = await Promise.all([
    group('severity'), group('module'), dailyTrend(where, filters),
    models.AuditLog.findAll({
      where, attributes: [['user_name', 'name'], [sequelize.fn('MAX', sequelize.col('role')), 'role'], [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
      group: ['user_name'], order: [[sequelize.literal('count'), 'DESC']], limit: 5, raw: true,
    }),
    run("SELECT (SELECT COUNT(*) FROM leaves WHERE status IN ('pending','hod_approved')) + (SELECT COUNT(*) FROM exam_cell_submissions WHERE status = 'submitted') n"),
    reportCounts(filters), choices('action'), choices('user_name'), choices('module'),
    run('SELECT id, full_name name FROM departments ORDER BY full_name'),
  ]);
  const severityStats = { Critical: 0, High: 0, Medium: 0, Low: 0, ...Object.fromEntries(severity.map((s) => [s.name, s.value])) };
  const totalLogs = Object.values(severityStats).reduce((a, b) => a + b, 0);
  // six slices: the five busiest modules, the rest together
  const moduleStats = modules.length > 6 ? [...modules.slice(0, 5), { name: 'Other', value: modules.slice(5).reduce((n, m) => n + m.value, 0) }] : modules;
  res.json({
    success: true,
    data: {
      totalLogs,
      criticalActivities: severityStats.Critical,
      pendingReviews: Number(pending[0].n),
      reportsGenerated: reports.pdf + reports.csv,
      reports,
      complianceScore: totalLogs ? Math.round(1000 * (1 - (severityStats.Critical + severityStats.High) / totalLogs)) / 10 : 100,
      severityStats, moduleStats, modules: moduleNames, actions, users, departments, trend,
      topUsers: topUsers.map((u) => ({ ...u, count: Number(u.count) })),
    },
  });
}));

// ---------- backup & security ----------
const setting = async (key, fallback) => (await models.SystemSetting.findByPk(key))?.value ?? fallback;
const DEFAULTS = {
  fullBackupSchedule: 'Manual (use Backup Now)', incrementalSchedule: 'Not scheduled', logSchedule: 'Not scheduled', retentionDays: 30,
  encryptionEnabled: false, offsiteStorageEnabled: false, twoFactorEnabled: false, firewallEnabled: false, malwareEnabled: false, intrusionPreventionEnabled: false,
};
const dirStats = (dir) => {
  if (!fs.existsSync(dir)) return { files: 0, bytes: 0 };
  return fs.readdirSync(dir, { withFileTypes: true }).reduce((acc, e) => {
    const full = path.join(dir, e.name);
    const s = e.isDirectory() ? dirStats(full) : { files: 1, bytes: fs.statSync(full).size };
    return { files: acc.files + s.files, bytes: acc.bytes + s.bytes };
  }, { files: 0, bytes: 0 });
};
const GB = 1024 ** 3;

router.get('/backup-security/status', viewers, asyncHandler(async (req, res) => {
  const timed = await automation();
  const [settings, scan, history, successful, failed, db, admins] = await Promise.all([
    setting('backup', {}), setting('securityScan', null),
    models.BackupRecord.findAll({ order: [['createdAt', 'DESC']], limit: 10 }),
    models.BackupRecord.count({ where: { status: 'Success' } }), models.BackupRecord.count({ where: { status: 'Failed' } }),
    run('SELECT COALESCE(SUM(data_length + index_length), 0) bytes FROM information_schema.tables WHERE table_schema = DATABASE()'),
    run('SELECT u.id, u.name, u.email, r.role_name role FROM users u JOIN roles r ON r.role_id = u.role_id WHERE u.isActive = 1 ORDER BY u.role_id, u.name LIMIT 15'),
  ]);
  const merged = { ...DEFAULTS, ...settings };
  const disk = fs.statfsSync(root);
  const uploads = dirStats(path.join(root, 'public', 'uploads'));
  const backups = dirStats(BACKUP_DIR);
  const gb = (b) => Math.round((100 * b) / GB) / 100;
  const total = gb(disk.blocks * disk.bsize);
  const used = gb((disk.blocks - disk.bfree) * disk.bsize);
  const dbBytes = Number(db[0].bytes);
  const alerts = scan?.alerts || [];
  const threats = { high: alerts.filter((a) => a.severity === 'High').length, medium: alerts.filter((a) => a.severity === 'Medium').length, low: alerts.filter((a) => a.severity === 'Low').length };
  const on = (flag) => (flag ? 'Marked enabled' : 'Not configured');
  res.json({
    success: true,
    data: {
      backupStatus: { health: failed ? 'Attention' : successful ? 'Healthy' : 'No backups yet', successful, failed, inProgress: 0, lastBackup: history[0]?.createdAt || null, nextBackup: timed.autoBackup === 'off' ? 'Manual only' : `${timed.autoBackup === 'daily' ? 'Daily' : 'Weekly'} at ${timed.backupTime}` },
      totalBackups: successful + failed,
      storageUsage: { total, used, database: gb(dbBytes), files: gb(uploads.bytes), logs: gb(backups.bytes), other: Math.max(0, Math.round(100 * (used - gb(dbBytes + uploads.bytes + backups.bytes))) / 100) },
      securityStatus: { status: !scan ? 'Not scanned' : threats.high ? 'At risk' : 'Secure', score: scan?.score ?? 0, lastScan: scan?.at || '', nextScan: 'Manual only', threats },
      activeThreats: alerts.length,
      backupHistory: history.map((b) => ({ id: b.id, name: b.name, type: b.type, size: `${b.sizeMb} MB`, status: b.status, createdAt: b.createdAt })),
      securityAlerts: alerts,
      backupSchedule: { full: merged.fullBackupSchedule, incremental: merged.incrementalSchedule, log: merged.logSchedule, retention: merged.retentionDays },
      securityChecks: { firewall: on(merged.firewallEnabled), malware: on(merged.malwareEnabled), ssl: req.secure ? 'Valid' : 'Off (plain HTTP)', twoFactor: on(merged.twoFactorEnabled), intrusion: on(merged.intrusionPreventionEnabled) },
      systemInfo: { databaseSize: `${Math.round(dbBytes / 1024 ** 2)} MB`, totalFiles: String(uploads.files), serverUptime: `${Math.floor(process.uptime() / 3600)}h ${Math.floor((process.uptime() % 3600) / 60)}m`, lastBootTime: new Date(Date.now() - os.uptime() * 1000).toLocaleString() },
      accessControlUsers: admins,
      settings: merged,
    },
  });
}));

router.get('/backup-security/logs', viewers, asyncHandler(async (req, res) => {
  const data = await models.AuditLog.findAll({
    where: { [Op.or]: [{ module: 'Authentication' }, { severity: ['High', 'Critical'] }] }, order: [['timestamp', 'DESC']], limit: 100,
  });
  res.json({ success: true, data });
}));

// A real, readable export: every table as JSON lines, gzipped, into backend/db_backup.
router.post('/backup-security/backup-now', operators, asyncHandler(async (req, res) => {
  const type = ['Full Backup', 'Incremental', 'Log Backup'].includes(req.body.type) ? req.body.type : 'Full Backup';
  const tables = await run("SELECT table_name name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'");
  const wanted = type === 'Log Backup' ? tables.filter((t) => /log|notification/.test(t.name)) : tables;
  // ponytail: incremental exports everything too; add change tracking if real incrementals are needed
  const record = await writeBackup(type, wanted.map((t) => t.name), req.user.name);
  res.status(201).json({ success: true, data: record });
}));

// The file holds every table, password hashes included: operators only, and each download is recorded
router.get('/backup-security/download/:id', operators, asyncHandler(async (req, res) => {
  const record = await models.BackupRecord.findByPk(req.params.id);
  const file = record && path.join(BACKUP_DIR, path.basename(record.name));
  if (!file || !fs.existsSync(file)) return res.status(404).json({ success: false, message: 'That backup file is no longer on the server' });
  await models.AuditLog.create({
    user_name: String(req.user.name || req.user.email || 'Unknown').slice(0, 150),
    role: String(req.user.role?.role_name || req.user.role || '').slice(0, 50),
    module: 'Backup', action: 'Download Backup', details: path.basename(file), ip_address: req.ip, severity: 'High',
  });
  res.set('Cache-Control', 'no-store');
  res.download(file);
}));

// Restore replaces live data: the word RESTORE must be sent, and today's data is saved first
let restoring = false;
router.post('/backup-security/restore/:id', operators, asyncHandler(async (req, res) => {
  const refuse = (message, status = 400) => res.status(status).json({ success: false, error: message, message });
  if (req.body?.confirm !== 'RESTORE') return refuse('Type RESTORE to confirm');
  const record = await models.BackupRecord.findByPk(req.params.id);
  const file = record && path.join(BACKUP_DIR, path.basename(record.name));
  if (!file || !fs.existsSync(file)) return refuse('That backup file is no longer on the server', 404);
  if (record.type !== 'Full Backup') return refuse('Only a Full Backup can be restored');
  if (restoring) return refuse('A restore is already running', 409);
  restoring = true;
  try {
    const tables = await run("SELECT table_name name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'");
    const safety = await writeBackup('Full Backup', tables.map((t) => t.name), req.user.name);
    let done;
    try {
      done = await restoreBackup(file);
    } catch (error) {
      console.error('Restore failed:', error.message);
      return refuse('This backup could not be restored (the file may be damaged). Nothing was changed.', 422);
    }
    await models.AuditLog.create({ ...actor(req), module: 'Backup', action: 'Restore Backup', details: `${record.name} (before it: ${safety.name})`, ip_address: req.ip, severity: 'Critical' });
    res.locals.audited = true;
    res.json({ success: true, message: `Restored ${done.rows} rows in ${done.tables} tables. The data from just before is saved as ${safety.name}.`, data: { ...done, safety: safety.name, kept: KEPT } });
  } finally {
    restoring = false;
  }
}));

// ---------- reports the server prepares ----------
router.get('/audit/reports', viewers, asyncHandler(async (req, res) => {
  const list = await schedules();
  res.json({
    success: true,
    data: {
      templates: Object.entries(REPORTS).map(([key, r]) => ({ key, name: r.name, about: r.about, columns: r.columns })),
      schedules: list.map((s) => ({ ...s, name: REPORTS[s.report]?.name || s.report })),
      files: reportFiles(),
    },
  });
}));

const known = (key) => {
  if (!Object.hasOwn(REPORTS, key)) throw new ErrorResponse('Unknown report', 400);
  return key;
};

router.get('/audit/reports/preview/:key', viewers, asyncHandler(async (req, res) => {
  const key = known(req.params.key);
  res.json({ success: true, data: { columns: REPORTS[key].columns, rows: await reportRows(key) } });
}));

router.post('/audit/reports/generate', operators, asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await writeReport(known(req.body.report)) });
}));

router.get('/audit/reports/files/:name', viewers, (req, res) => {
  const file = path.join(REPORT_DIR, path.basename(req.params.name));
  if (!file.endsWith('.csv') || !fs.existsSync(file)) return res.status(404).json({ success: false, message: 'That report is no longer on the server' });
  res.set('Cache-Control', 'no-store');
  res.download(file);
});

router.post('/audit/reports/schedules', operators, asyncHandler(async (req, res) => {
  const { frequency, firstRun } = req.body;
  const report = known(req.body.report);
  if (!Object.hasOwn(FREQUENCIES, frequency)) throw new ErrorResponse('Choose daily, weekly or monthly', 400);
  const next = new Date(firstRun);
  if (Number.isNaN(next.getTime())) throw new ErrorResponse('Choose when the first copy should be made', 400);
  const list = await schedules();
  if (list.length >= 20) throw new ErrorResponse('There are already 20 scheduled reports', 400);
  const item = { id: Date.now(), report, frequency, nextRun: next.toISOString(), lastRun: null };
  await saveSchedules([...list, item]);
  res.status(201).json({ success: true, data: item });
}));

router.post('/audit/reports/schedules/:id/run', operators, asyncHandler(async (req, res) => {
  const list = await schedules();
  const item = list.find((s) => String(s.id) === req.params.id);
  if (!item) throw new ErrorResponse('Schedule not found', 404);
  const made = await runSchedule(item);
  await saveSchedules(list);
  res.json({ success: true, data: made });
}));

router.delete('/audit/reports/schedules/:id', operators, asyncHandler(async (req, res) => {
  const list = await schedules();
  const rest = list.filter((s) => String(s.id) !== req.params.id);
  if (rest.length === list.length) throw new ErrorResponse('Schedule not found', 404);
  await saveSchedules(rest);
  res.json({ success: true });
}));

// ---------- timed backups and attendance reminders ----------
router.get('/automation', viewers, asyncHandler(async (req, res) => res.json({ success: true, data: await automation() })));

router.put('/automation', operators, asyncHandler(async (req, res) => {
  const value = await automation();
  const { autoBackup, backupTime, reminders, reminderTime } = req.body;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (autoBackup !== undefined) {
    if (!['off', 'daily', 'weekly'].includes(autoBackup)) throw new ErrorResponse('Automatic backup is off, daily or weekly', 400);
    value.autoBackup = autoBackup;
  }
  if (reminders !== undefined) value.reminders = reminders === true;
  for (const [key, given] of [['backupTime', backupTime], ['reminderTime', reminderTime]]) {
    if (given === undefined) continue;
    if (!time.test(given)) throw new ErrorResponse('Times are written as HH:MM', 400);
    value[key] = given;
  }
  await models.SystemSetting.upsert({ key: 'automation', value });
  res.json({ success: true, data: value });
}));

// Checks this installation actually has the problems it reports.
router.post('/backup-security/scan', operators, asyncHandler(async (req, res) => {
  const alerts = [];
  const add = (severity, title, details) => alerts.push({ id: alerts.length + 1, severity, title, details, status: 'Open', ip_address: req.ip, createdAt: new Date() });
  const users = await run('SELECT password FROM users WHERE isActive = 1');
  const weak = (await Promise.all(users.map((u) => bcrypt.compare('password', u.password)))).filter(Boolean).length;
  if (weak) add('High', 'Default passwords in use', `${weak} staff account(s) still use the seed password.`);
  if ((process.env.JWT_SECRET || '').length < 32) add('High', 'Weak sign-in secret', 'JWT_SECRET is shorter than 32 characters.');
  if (process.env.NODE_ENV !== 'production') add('Low', 'Development mode', 'NODE_ENV is not production, so API rate limiting is off.');
  const score = Math.max(0, 100 - alerts.reduce((n, a) => n + ({ High: 20, Medium: 10, Low: 5 })[a.severity], 0));
  await models.SystemSetting.upsert({ key: 'securityScan', value: { at: new Date(), score, alerts } });
  res.json({ success: true, message: `Scan finished: ${alerts.length} finding(s), score ${score}.` });
}));

router.put('/backup-security/settings', operators, asyncHandler(async (req, res) => {
  const value = Object.fromEntries(Object.keys(DEFAULTS).filter((k) => k in req.body).map((k) => [k, req.body[k]]));
  await models.SystemSetting.upsert({ key: 'backup', value });
  res.json({ success: true, data: value });
}));

export default router;
