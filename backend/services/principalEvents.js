// Activity planner events and their reminders (the evening before and the morning of the day)
import { DataTypes as T, Op } from 'sequelize';
import { sequelize } from '../config/db.js';
import { models } from '../models/index.js';

export const PLANNER_PAGE = { 'department-admin': '/admin/department-admin/planner', faculty: '/faculty/planner' };
export const CATEGORIES = ['Examination', 'Academic', 'Department', 'Events', 'Administration', 'Holidays'];
export const EVE_TIME = '17:00';
export const DAY_TIME = '08:00';

export const PrincipalEvent = sequelize.define('PrincipalEvent', {
  id: { type: T.INTEGER, primaryKey: true, autoIncrement: true },
  title: { type: T.STRING(150), allowNull: false, validate: { notEmpty: { msg: 'Enter a title' } } },
  category: { type: T.STRING(30), allowNull: false, validate: { isIn: { args: [CATEGORIES], msg: 'Choose a category' } } },
  event_date: { type: T.DATEONLY, allowNull: false, validate: { isDate: { msg: 'Choose a date' } } },
  start_time: { type: T.STRING(5), allowNull: true, validate: { is: { args: /^([01]\d|2[0-3]):[0-5]\d$/, msg: 'Enter the time as HH:MM' } } },
  venue: { type: T.STRING(150), allowNull: true },
  notes: { type: T.STRING(500), allowNull: true },
  created_by: { type: T.STRING(100), allowNull: true },
  department_id: { type: T.INTEGER, allowNull: true }, // empty: the whole college
  owner_key: { type: T.STRING(60), allowNull: true }, // 'role:id' of the person whose own event this is; empty: a college event
  reminded_eve: { type: T.BOOLEAN, allowNull: false, defaultValue: false },
  reminded_day: { type: T.BOOLEAN, allowNull: false, defaultValue: false },
}, { tableName: 'principal_events', underscored: true });

// A college event: Principal, Executive Admin, Vice Principal and every HOD. A department event: that HOD.
const recipients = async (departmentId) => {
  const college = `SELECT 'executiveadmin' type, faculty_id id FROM faculty_profiles WHERE role_id IN (3, 4) AND status <> 'retired'
     UNION ALL
     SELECT r.role_name, u.id FROM users u JOIN roles r ON r.role_id = u.role_id
      WHERE r.role_name IN ('executiveadmin', 'vice-principal') AND u.isActive = 1
     UNION ALL`;
  const [rows] = await sequelize.query(
    `${departmentId ? '' : college}
     SELECT 'department-admin' type, faculty_id id FROM faculty_profiles
      WHERE role_id = 7 AND status <> 'retired' ${departmentId ? 'AND department_id = :departmentId' : ''}`,
    { replacements: { departmentId } });
  return rows;
};

const pad = (n) => String(n).padStart(2, '0');
const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const remindEvents = async (now = new Date()) => {
  const clock = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const due = [];
  if (clock >= DAY_TIME) due.push({ flag: 'reminded_day', date: day(now), when: 'Today' });
  if (clock >= EVE_TIME) due.push({ flag: 'reminded_eve', date: day(tomorrow), when: 'Tomorrow' });
  for (const { flag, date, when } of due) {
    for (const event of await PrincipalEvent.findAll({ where: { event_date: date, [flag]: { [Op.not]: true } } })) {
      await event.update({ [flag]: true }); // marked first, so a failure is not repeated every minute
      const detail = [event.category, event.start_time, event.venue].filter(Boolean).join(' · ');
      // a personal event reminds only its owner
      const [ownerType, ownerId] = (event.owner_key || '').split(':');
      const people = event.owner_key ? [{ type: ownerType, id: Number(ownerId) }] : await recipients(event.department_id);
      await models.PushNotification.bulkCreate(people.map((r) => ({
        recipient_type: r.type, recipient_id: r.id, category: 'general', reference_id: event.id,
        title: `${when}: ${event.title}`.slice(0, 200), message: detail, action_url: PLANNER_PAGE[r.type] || '/admin/executive/planner',
      })));
    }
  }
};
