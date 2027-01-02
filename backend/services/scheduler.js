// Runs the timed jobs: scheduled reports, automatic backups, attendance reminders.
// ponytail: one in-process timer checked every minute; use a job queue if the app ever runs on several servers
import { models, sequelize } from '../models/index.js';
import { writeBackup } from './backup.js';
import { writeReport, REPORTS } from './reportFiles.js';
import { notifyPendingAttendance } from '../controllers/notification.controller.js';
import { todayLocal } from '../utils/dates.js';
import { activateDue } from '../utils/timetableDates.js';
import { remindEvents } from './principalEvents.js';

export const FREQUENCIES = { daily: 1, weekly: 7, monthly: 30 };
export const AUTOMATION_DEFAULTS = { autoBackup: 'off', backupTime: '02:00', reminders: false, reminderTime: '16:00' };

const get = async (key, fallback) => (await models.SystemSetting.findByPk(key))?.value ?? fallback;
const put = (key, value) => models.SystemSetting.upsert({ key, value });
// a stored JSON value may come back as text, depending on the database
const parsed = (value) => (typeof value === 'string' ? JSON.parse(value) : value);

export const automation = async () => ({ ...AUTOMATION_DEFAULTS, ...parsed(await get('automation', {})) });
export const schedules = async () => parsed(await get('reportSchedules', []));
export const saveSchedules = (list) => put('reportSchedules', list);

export const runSchedule = async (schedule, now = new Date()) => {
  const made = await writeReport(schedule.report);
  schedule.lastRun = now.toISOString();
  schedule.lastFile = made.name;
  await models.PushNotification.create({
    recipient_type: 'executiveadmin', category: 'general', title: `${REPORTS[schedule.report].name} report is ready`,
    message: `The ${schedule.frequency} report has been prepared (${made.rows} rows). Open Audit & Reports to download it.`,
    action_url: '/admin/executive/audit-and-reports',
  });
  return made;
};

const clock = (now) => `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
const backupNow = async () => {
  const tables = await sequelize.query("SELECT table_name name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'", { type: sequelize.QueryTypes.SELECT });
  return writeBackup('Full Backup', tables.map((t) => t.name), 'Automatic');
};

export const tick = async (now = new Date()) => {
  await remindEvents(now);
  const list = await schedules();
  let changed = false;
  for (const s of list) {
    if (!REPORTS[s.report] || new Date(s.nextRun) > now) continue;
    await runSchedule(s, now);
    const next = new Date(s.nextRun);
    while (next <= now) next.setDate(next.getDate() + FREQUENCIES[s.frequency]);
    s.nextRun = next.toISOString();
    changed = true;
  }
  if (changed) await saveSchedules(list);

  const settings = await automation();
  const done = parsed(await get('automationRuns', {}));
  const today = todayLocal();
  const daysSince = (day) => (day ? Math.round((new Date(today) - new Date(day)) / 86400000) : Infinity);
  if (settings.autoBackup !== 'off' && clock(now) >= settings.backupTime && daysSince(done.backup) >= (settings.autoBackup === 'weekly' ? 7 : 1)) {
    await put('automationRuns', { ...done, backup: today }); // marked first: a failing job is not retried every minute
    await backupNow();
    done.backup = today;
  }
  if (settings.reminders && clock(now) >= settings.reminderTime && done.reminder !== today) {
    await put('automationRuns', { ...done, reminder: today });
    await notifyPendingAttendance(today);
  }
};

let running = false;
export const startScheduler = () => setInterval(async () => {
  if (running) return;
  running = true;
  try {
    await activateDue();
    await tick();
  } catch (error) {
    console.error('Scheduled job failed:', error.message);
  } finally {
    running = false;
  }
}, 60 * 1000).unref();
