import { sequelize } from '../models/index.js';

export const todayIST = (at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(at);
/** A request can be approved until 5:00 pm (India) on the day the leave starts. This is the earliest start date still open. */
export const firstOpenDay = (now = Date.now()) => todayIST(new Date(now + (24 - 17) * 3600_000));
export const TOO_LATE = 'Leave can be approved only until 5:00 pm on the day it starts, and that time is over. Choose a later date.';
const NOTE = 'Not approved by 5:00 pm on the day the leave started';

/** Requests nobody approved in time are cancelled: they can no longer be approved or changed. */
export async function expireLeaves(day = firstOpenDay(), today = todayIST()) {
  const open = "('substitutes', 'pending', 'hod_approved', 'vp_approved')";
  await sequelize.transaction(async (transaction) => {
    const run = (sql) => sequelize.query(sql, { replacements: { day, today, note: NOTE }, transaction });
    await run(`UPDATE hour_alterations h JOIN staff_leave_forms s ON s.id = h.form_id SET h.hod_status = 'rejected'
                WHERE s.status IN ${open} AND s.from_date < :day AND h.hod_status = 'pending'`);
    await run(`UPDATE staff_leave_forms SET status = 'cancelled', remarks = :note WHERE status IN ${open} AND from_date < :day`);
    await run(`UPDATE leaves SET status = 'cancelled' WHERE status IN ('pending', 'hod_approved') AND DATE(startDate) < :day`);
    await run("UPDATE student_leaves SET overall_status = 'cancelled', cancel_remarks = :note WHERE overall_status = 'pending' AND startDate < :day");
    // an approved leave that is already over stays approved
    await run(`UPDATE student_leaves SET cancel_status = 'refused', cancel_remarks = 'The leave date ended before the HOD answered', cancel_decided_at = NOW()
                WHERE cancel_status = 'requested' AND overall_status = 'approved' AND endDate < :today`);
  });
}

// the first leave request after midnight and after 5:00 pm does it, and the others wait for it
let done = { day: '', work: null };
export const expireLeavesDaily = async (req, res, next) => {
  const day = `${todayIST()} ${firstOpenDay()}`;
  if (done.day !== day) done = { day, work: expireLeaves() };
  try { await done.work; } catch (error) {
    console.error('Old leave requests not closed:', error.message);
    done = { day: '', work: null };
  }
  next();
};
