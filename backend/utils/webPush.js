import crypto from 'crypto';
import webpush from 'web-push';
import fs from 'fs';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { DataTypes, Op } from 'sequelize';
import { sequelize } from '../config/db.js';
import { models } from '../models/index.js';
import { AuthSession } from './sessions.js';

// One row per browser that asked for notifications
export const PushSubscription = sequelize.define('PushSubscription', {
  endpoint_hash: { type: DataTypes.CHAR(64), primaryKey: true },
  endpoint: { type: DataTypes.TEXT, allowNull: false },
  p256dh: { type: DataTypes.STRING(200), allowNull: false },
  auth: { type: DataTypes.STRING(100), allowNull: false },
  principal: { type: DataTypes.STRING(40), allowNull: false },
  session_hash: { type: DataTypes.CHAR(64), allowNull: false },
  recipient_type: { type: DataTypes.STRING(30), allowNull: false },
  recipient_id: { type: DataTypes.INTEGER, allowNull: false },
  department_id: { type: DataTypes.INTEGER, allowNull: true },
}, { tableName: 'push_subscriptions', timestamps: true });

export const endpointHash = (endpoint) => crypto.createHash('sha256').update(String(endpoint)).digest('hex');

// One row per phone running the NS-ERP app (Firebase Cloud Messaging token)
export const DeviceToken = sequelize.define('DeviceToken', {
  token_hash: { type: DataTypes.CHAR(64), primaryKey: true },
  token: { type: DataTypes.TEXT, allowNull: false },
  platform: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'android' },
  principal: { type: DataTypes.STRING(40), allowNull: false },
  session_hash: { type: DataTypes.CHAR(64), allowNull: false },
  recipient_type: { type: DataTypes.STRING(30), allowNull: false },
  recipient_id: { type: DataTypes.INTEGER, allowNull: false },
  department_id: { type: DataTypes.INTEGER, allowNull: true },
}, { tableName: 'device_tokens', timestamps: true });

// Firebase is optional: with no service account configured, phones just get nothing
let fcm;
const messaging = () => {
  if (fcm !== undefined) return fcm;
  fcm = null;
  try {
    const { FIREBASE_SERVICE_ACCOUNT_PATH, FIREBASE_SERVICE_ACCOUNT } = process.env;
    const raw = FIREBASE_SERVICE_ACCOUNT_PATH
      ? (fs.existsSync(FIREBASE_SERVICE_ACCOUNT_PATH) ? fs.readFileSync(FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8') : null)
      : FIREBASE_SERVICE_ACCOUNT;
    if (raw) {
      const app = getApps()[0] || initializeApp({ credential: cert(JSON.parse(raw)) });
      fcm = getMessaging(app);
    }
  } catch (error) {
    console.error('Phone push disabled, check the Firebase service account:', error.message);
  }
  return fcm;
};
export const phonePushReady = () => Boolean(messaging());

// The server posts to this address, so only the browser vendors' push services are accepted
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /\.push\.apple\.com$/];
export const isPushEndpoint = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
};

let configured;
export const publicKey = () => {
  if (configured === undefined) {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
    configured = null;
    if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
      try {
        webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:admin@example.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
        configured = VAPID_PUBLIC_KEY;
      } catch (error) {
        console.error('Web push disabled, check the VAPID settings:', error.message);
      }
    }
  }
  return configured;
};

// a staff member signs in as faculty or as department-admin (HOD) with the same faculty id
export const sameStaff = (type) => (['faculty', 'department-admin'].includes(type) ? ['faculty', 'department-admin'] : type);

// Who should receive a notification: the same rule as the in-app list
const subscribersOf = (note) => {
  if (note.recipient_type === 'all') return {};
  if (note.recipient_id) return { recipient_type: sameStaff(note.recipient_type), recipient_id: note.recipient_id };
  return {
    recipient_type: note.recipient_type,
    ...(note.department_id ? { department_id: { [Op.or]: [note.department_id, null] } } : {}),
  };
};

// Sends one message to each of these browsers that is still signed in
const deliver = async (subscriptions, message) => {
  if (!subscriptions.length) return;

  // Signed out, or replaced by a sign-in elsewhere: that browser gets nothing
  const sessions = await AuthSession.findAll({ where: { principal: subscriptions.map((s) => s.principal) } });
  const active = new Map(sessions.map((s) => [s.principal, s.session_hash]));
  const payload = JSON.stringify(message);

  await Promise.all(subscriptions
    .filter((s) => active.get(s.principal) === s.session_hash)
    .map((s) => webpush
      .sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, timeout: 10000 })
      .catch(async (error) => {
        if (error.statusCode === 404 || error.statusCode === 410) await s.destroy();
        else console.error('Web push failed:', error.statusCode || error.message);
      })));
};

// Same rule for phones: only those whose sign-in is still the current one
const deliverToPhones = async (devices, message) => {
  const client = messaging();
  if (!client || !devices.length) return;
  const sessions = await AuthSession.findAll({ where: { principal: devices.map((d) => d.principal) } });
  const active = new Map(sessions.map((x) => [x.principal, x.session_hash]));
  const targets = devices.filter((d) => active.get(d.principal) === d.session_hash);
  if (!targets.length) return;
  const result = await client.sendEach(targets.map((d) => ({
    token: d.token,
    notification: { title: String(message.title || 'NS-ERP'), body: String(message.message || '') },
    data: { action_url: String(message.action_url || '/'), tag: String(message.tag || '') },
    android: { priority: 'high', notification: { channelId: 'ns_erp_default', tag: String(message.tag || '') } },
  })));
  await Promise.all(result.responses.map(async (r, i) => {
    const code = r.error?.code;
    if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') await targets[i].destroy();
    else if (r.error) console.error('Phone push failed:', code || r.error.message);
  }));
};

const text = (value) => String(value || '').slice(0, 500);

export const sendWebPush = async (note) => {
  const message = { tag: `push-${note.id}`, title: note.title, message: text(note.message), action_url: note.action_url };
  await Promise.all([
    publicKey() ? PushSubscription.findAll({ where: subscribersOf(note) }).then((subs) => deliver(subs, message)) : null,
    phonePushReady() ? DeviceToken.findAll({ where: subscribersOf(note) }).then((devs) => deliverToPhones(devs, message)) : null,
  ]);
};

// Who can see a circular. 'faculty' means all staff, 'placement' the placement department.
const SEES_ALL = ['superadmin', 'super-admin', 'executiveadmin', 'academicadmin', 'vice-principal'];
export const canSee = (circular, role, departmentCode) => {
  if (SEES_ALL.includes(role)) return true;
  let roles = circular.targetRole;
  if (typeof roles === 'string') { try { roles = JSON.parse(roles); } catch { roles = [roles]; } }
  const targeted = roles.includes('all') || roles.includes(role)
    || (role !== 'student' && roles.includes('faculty'))
    || (role !== 'student' && departmentCode === 'PLACEMENT' && roles.includes('placement'));
  return targeted && (!circular.department || circular.department === departmentCode);
};

export const announcementAudience = async (announcement) => {
  const codes = new Map((await models.Department.findAll({ attributes: ['id', 'short_name'] })).map((d) => [d.id, d.short_name]));
  return (await PushSubscription.findAll()).filter((s) => canSee(announcement, s.recipient_type, codes.get(s.department_id)));
};

export const sendAnnouncementPush = async (announcement) => {
  if (announcement.isActive === false || (!publicKey() && !phonePushReady())) return;
  const message = { tag: `announcement-${announcement.id}`, title: `Circular: ${announcement.title}`, message: text(announcement.message || 'Open NS-ERP to read the attached file.'), action_url: '/' };
  const codes = new Map((await models.Department.findAll({ attributes: ['id', 'short_name'] })).map((d) => [d.id, d.short_name]));
  const audience = (rows) => rows.filter((r) => canSee(announcement, r.recipient_type, codes.get(r.department_id)));
  await Promise.all([
    publicKey() ? deliver(await announcementAudience(announcement), message) : null,
    phonePushReady() ? DeviceToken.findAll().then((devs) => deliverToPhones(audience(devs), message)) : null,
  ]);
};

// Every saved notification is also pushed, after its transaction commits
const queue = (notes, options) => {
  const send = () => notes.forEach((note) => {
    sendWebPush(note).catch((error) => console.error('Web push failed:', error.message));
  });
  if (options?.transaction) options.transaction.afterCommit(send);
  else send();
};
models.PushNotification.addHook('afterCreate', 'webPush', (note, options) => queue([note], options));
models.PushNotification.addHook('afterBulkCreate', 'webPush', (notes, options) => queue(notes, options));
// Where each kind of notice opens, per login
const PAGES = {
  leave: { faculty: '/faculty/leave-management', 'department-admin': '/admin/department-admin/leave', student: '/student/academics/leave', executiveadmin: '/admin/executive/leave-forms/approvals' },
  course_plan: { faculty: '/faculty/course-plan', 'department-admin': '/admin/department-admin/course-plan-approvals' },
  timetable: { faculty: '/faculty/timetable', student: '/student/academics/timetable' },
};
export const pageFor = (kind, type) => PAGES[kind]?.[type] || '/';

/** Saves a notification for one person (or everyone); saving it pushes it. */
export const notify = (values) => models.PushNotification.create(values)
  .catch((error) => console.warn('Notification failed:', error.message));

// Notices kept in their own tables are copied into the push list, so every one is pushed and kept in one history
const alsoPush = (name, shape) => {
  const model = models[name];
  if (!model) return;
  const send = (rows, options) => {
    const go = () => rows.forEach((row) => {
      const note = shape(row);
      if (note.recipient_id) notify({ ...note, title: String(note.title).slice(0, 200), message: text(note.message) || 'Open NS-ERP to see it.' });
    });
    if (options?.transaction) options.transaction.afterCommit(go);
    else go();
  };
  model.addHook('afterCreate', 'webPush', (row, options) => send([row], options));
  model.addHook('afterBulkCreate', 'webPush', (rows, options) => { if (!options?.individualHooks) send(rows, options); });
};
alsoPush('LeaveNotification', (n) => ({ recipient_type: n.recipientType, recipient_id: n.recipientId, category: 'leave', title: n.title, message: n.message, action_url: pageFor('leave', n.recipientType) }));
const PLAN = { approval_request: 'A course plan is waiting for your approval', approved: 'Your course plan was approved', rejected: 'Your course plan was rejected', revision_requested: 'Changes were asked for in your course plan' };
alsoPush('CourseLessonPlanNotification', (n) => ({ recipient_type: n.recipient_type, recipient_id: n.recipient_id, category: 'course_plan', title: PLAN[n.notification_type] || 'Course plan update', message: '', action_url: pageFor('course_plan', n.recipient_type) }));
alsoPush('StudentNotification', (n) => ({ recipient_type: 'student', recipient_id: n.studentId, category: n.type === 'leave' ? 'leave' : 'general', title: n.title, message: n.message, action_url: n.actionUrl || (n.type === 'leave' ? pageFor('leave', 'student') : '/student/notifications') }));
alsoPush('CourseFileNotification', (n) => ({ recipient_type: n.recipient_type, recipient_id: n.recipient_id, category: 'general', title: n.title, message: n.message, action_url: n.action_url || '/' }));
alsoPush('PortfolioNotification', (n) => ({ recipient_type: 'faculty', recipient_id: n.recipientId, category: 'general', title: n.title, message: n.message, action_url: '/faculty/class-incharge' }));
alsoPush('TimetableNotification', (n) => ({ recipient_type: 'faculty', recipient_id: n.faculty_id, category: 'general', title: 'Timetable request', message: `${n.subject_code || ''} ${n.subject_name || ''}`.trim(), action_url: pageFor('timetable', 'faculty') }));

models.Announcement.addHook('afterCreate', 'webPush', (announcement, options) => {
  const send = () => sendAnnouncementPush(announcement).catch((error) => console.error('Web push failed:', error.message));
  if (options?.transaction) options.transaction.afterCommit(send);
  else send();
});
