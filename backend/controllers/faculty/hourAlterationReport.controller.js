// Every hour handed from one staff member to another: who to whom, which day, hour and class, and where it stands.
import { sqlTime } from '../../utils/periodTimes.js';
import { hourName } from '../../utils/hourLabels.js';
import asyncHandler from '../../middleware/async.js';
import { sequelize } from '../../config/db.js';

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const PAGE = 100;

const STATUS = `CASE
  WHEN f.id IS NOT NULL AND f.status IN ('cancelled', 'reversed', 'rejected') THEN 'Cancelled'
  WHEN h.substitute_status = 'rejected' THEN 'Declined by staff'
  WHEN h.hod_status = 'rejected' THEN 'Rejected'
  WHEN h.hod_status = 'approved' AND h.overlay_id IS NOT NULL THEN 'Approved'
  WHEN h.substitute_status = 'pending' THEN 'Waiting for staff'
  ELSE 'Waiting for approval' END`;

// @route GET /api/v1/hour-alteration-report?from&to&from_staff&to_staff&class_id&department_id&status&page
export const getHourAlterationReport = asyncHandler(async (req, res) => {
  const q = req.query;
  const hod = req.user.role === 'department-admin';
  const where = ['1 = 1'];
  const values = {};
  if (hod) { where.push('rf.department_id = :dept'); values.dept = req.user.department_id || 0; }
  else if (q.department_id) { where.push('rf.department_id = :dept'); values.dept = Number(q.department_id) || 0; }
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.from || '')) { where.push('h.alteration_date >= :from'); values.from = q.from; }
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.to || '')) { where.push('h.alteration_date <= :to'); values.to = q.to; }
  if (q.from_staff) { where.push('rf.Name LIKE :fromStaff'); values.fromStaff = `%${String(q.from_staff).trim()}%`; }
  if (q.to_staff) { where.push('sf.Name LIKE :toStaff'); values.toStaff = `%${String(q.to_staff).trim()}%`; }
  if (q.class_id) { where.push('h.class_id = :cls'); values.cls = Number(q.class_id) || 0; }
  const status = String(q.status || '');
  const having = status ? `HAVING status = :status` : '';
  if (status) values.status = status;

  const base = `FROM hour_alterations h
    JOIN faculty_profiles rf ON rf.faculty_id = h.requesting_faculty_id
    JOIN faculty_profiles sf ON sf.faculty_id = h.substitute_faculty_id
    LEFT JOIN classes c ON c.id = h.class_id
    LEFT JOIN subjects sub ON sub.id = COALESCE(h.substitute_subject_id, h.subject_id)
    LEFT JOIN departments d ON d.id = rf.department_id
    LEFT JOIN timetable_master tm ON tm.id = h.master_id
    LEFT JOIN staff_leave_forms f ON f.id = h.form_id
    WHERE ${where.join(' AND ')}`;
  const select_ = `SELECT h.id, DATE_FORMAT(h.alteration_date, '%Y-%m-%d') date, DAYNAME(h.alteration_date) day, h.period_slot_id periodSlotId,
      tm.break_period_ids breakIds,
      TIME_FORMAT(${sqlTime('c.semester', 'h.period_slot_id', 'start')}, '%H:%i') start, TIME_FORMAT(${sqlTime('c.semester', 'h.period_slot_id', 'end')}, '%H:%i') end,
      CONCAT_WS(' ', c.name, c.section) className, sub.subject_name subject, rf.Name fromStaff, sf.Name toStaff, d.short_name department,
      CASE WHEN f.id IS NULL THEN 'Hour alteration' ELSE CASE f.kind WHEN 'cl' THEN 'Casual leave' WHEN 'od' THEN 'On duty' ELSE 'Permission' END END reason,
      ${STATUS} status`;
  const page = Math.max(1, Number(q.page) || 1);
  const rows = await select(`${select_} ${base} ${having} ORDER BY h.alteration_date DESC, h.period_slot_id, h.id LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`, values);
  const [{ total }] = await select(`SELECT COUNT(*) total FROM (SELECT ${STATUS} status ${base} ${having}) t`, values);
  const options = {
    classes: await select(`SELECT DISTINCT c.id, CONCAT_WS(' ', c.name, c.section) name FROM classes c JOIN hour_alterations h ON h.class_id = c.id
      JOIN faculty_profiles rf ON rf.faculty_id = h.requesting_faculty_id ${hod ? 'WHERE rf.department_id = :dept' : ''} ORDER BY name`, values.dept && hod ? { dept: values.dept } : {}),
    departments: hod ? [] : await select('SELECT id, short_name name FROM departments ORDER BY short_name', {}),
  };
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    data: { total, page, pageSize: PAGE, options, rows: rows.map(({ breakIds, ...r }) => ({ ...r, hour: hourName(breakIds, r.periodSlotId) })) },
  });
});
