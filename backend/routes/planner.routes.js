// Activity planner for every login except students: each person keeps their own events, and sees the
// college events the office shares. Principal, Executive Admin and HOD can also share an event.
import express from 'express';
import { protect } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { sequelize } from '../config/db.js';
import { PrincipalEvent, CATEGORIES } from '../services/principalEvents.js';

const router = express.Router();
router.use(protect);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.user.role === 'student') return next(new ErrorResponse('The activity planner is not available to students', 403));
  req.owner = `${req.user.role}:${req.user.faculty_id ?? req.user.id}`;
  // the department whose shared events this person sees; the college office sees every department's
  req.dept = ['faculty', 'department-admin'].includes(req.user.role) ? Number(req.user.department_id) || -1 : null;
  req.mayShare = ['executiveadmin', 'superadmin', 'department-admin'].includes(req.user.role);
  next();
});

const values = (body) => Object.fromEntries(['title', 'category', 'event_date', 'start_time', 'venue', 'notes']
  .filter((f) => f in body).map((f) => [f, String(body[f] ?? '').trim() || null]));
const save = async (write) => {
  try {
    return await write();
  } catch (error) {
    if (error.name === 'SequelizeValidationError') throw new ErrorResponse(error.errors[0].message, 400);
    throw error;
  }
};
// the event to change: your own, or a shared one you may edit (an HOD only their department's)
const find = async (req) => {
  const event = await PrincipalEvent.findByPk(req.params.id);
  if (!event) throw new ErrorResponse('Event not found', 404);
  if (event.owner_key) {
    if (event.owner_key !== req.owner) throw new ErrorResponse('This is another person\'s event', 403);
  } else if (!req.mayShare || (req.user.role === 'department-admin' && event.department_id !== req.dept)) {
    throw new ErrorResponse('Only the college office can change this event', 403);
  }
  return event;
};

router.get('/', asyncHandler(async (req, res) => {
  const [events] = await sequelize.query(
    `SELECT e.id, e.title, e.category, e.event_date, e.start_time, e.venue, e.notes, e.department_id, d.short_name department,
            (e.owner_key IS NOT NULL) personal
     FROM principal_events e LEFT JOIN departments d ON d.id = e.department_id
     WHERE e.owner_key = :owner
        OR (e.owner_key IS NULL ${req.dept ? 'AND (e.department_id IS NULL OR e.department_id = :dept)' : ''})
     ORDER BY e.event_date, e.start_time`,
    { replacements: { owner: req.owner, dept: req.dept } });
  const [holidays] = await sequelize.query("SELECT DATE_FORMAT(date, '%Y-%m-%d') date, name FROM holidays ORDER BY date");
  res.json({ success: true, categories: CATEGORIES, data: { events: events.map((e) => ({ ...e, personal: !!e.personal })), holidays } });
}));

router.post('/', asyncHandler(async (req, res) => {
  const share = req.mayShare && (req.body.shared === true || req.body.shared === 'Yes'); // the phone form sends Yes
  const data = await save(() => PrincipalEvent.create({
    ...values(req.body),
    owner_key: share ? null : req.owner,
    department_id: share && req.user.role === 'department-admin' ? req.dept : null,
    created_by: req.user.name || req.user.Name || null,
  }));
  res.status(201).json({ success: true, data });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const event = await find(req);
  const next = values(req.body);
  // a moved event is reminded again
  if (next.event_date && next.event_date !== event.event_date) Object.assign(next, { reminded_eve: false, reminded_day: false });
  res.json({ success: true, data: await save(() => event.update(next)) });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  await (await find(req)).destroy();
  res.json({ success: true, data: {} });
}));

export default router;
