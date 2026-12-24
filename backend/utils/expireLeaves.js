import { sequelize } from '../models/index.js';

export const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const NOTE = 'Not approved before the leave date ended';

/** A request nobody approved before its last day ended is cancelled: it can no longer be approved. */
export async function expireLeaves(day = todayIST()) {
  const open = "('substitutes', 'pending', 'hod_approved', 'vp_approved')";
  await sequelize.transaction(async (transaction) => {
    const run = (sql) => sequelize.query(sql, { replacements: { day, note: NOTE }, transaction });
    await run(`UPDATE hour_alterations h JOIN staff_leave_forms s ON s.id = h.form_id SET h.hod_status = 'rejected'
                WHERE s.status IN ${open} AND s.to_date < :day AND h.hod_status = 'pending'`);
    await run(`UPDATE staff_leave_forms SET status = 'cancelled', remarks = :note WHERE status IN ${open} AND to_date < :day`);
    await run(`UPDATE leaves SET status = 'cancelled' WHERE status IN ('pending', 'hod_approved') AND DATE(endDate) < :day`);
    await run("UPDATE student_leaves SET overall_status = 'cancelled', cancel_remarks = :note WHERE overall_status = 'pending' AND endDate < :day");
    // an approved leave that is already over stays approved
    await run(`UPDATE student_leaves SET cancel_status = 'refused', cancel_remarks = 'The leave date ended before the HOD answered', cancel_decided_at = NOW()
                WHERE cancel_status = 'requested' AND overall_status = 'approved' AND endDate < :day`);
  });
}

// the first leave request handled each day does it, and the others wait for it
let done = { day: '', work: null };
export const expireLeavesDaily = async (req, res, next) => {
  const day = todayIST();
  if (done.day !== day) done = { day, work: expireLeaves(day) };
  try { await done.work; } catch (error) {
    console.error('Old leave requests not closed:', error.message);
    done = { day: '', work: null };
  }
  next();
};
