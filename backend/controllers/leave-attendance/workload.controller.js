// Staff workload: hours taken, and hours moved between staff.
// A transfer never changes the weekly timetable, so the assigned hours stay with the first staff member
// while the hour worked is counted for the substitute.
import { hourName } from '../../utils/hourLabels.js';
import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { sequelize } from '../../config/db.js';
import { todayLocal, parseDateOnly } from '../../utils/dates.js';

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

/** Leave, On Duty or Other: from the approved leave covering the day, else from how the reason was entered. */
const reasonType = (row) => {
  const type = row.leaveType || /^Leave:\s*([A-Za-z-]+)/.exec(row.reason || '')?.[1];
  if (type === 'On-Duty' || /^On Duty:/i.test(row.reason || '')) return 'On Duty';
  return type || /^Leave:/i.test(row.reason || '') ? 'Leave' : 'Other';
};

const transfersBetween = (from, to, staffIds) => select(
  `SELECT DATE_FORMAT(o.overlay_date, '%Y-%m-%d') AS date, o.period_slot_id AS periodSlotId, m.break_period_ids AS breakIds, c.name AS className,
          s.subject_code AS subjectCode,
          o.original_faculty_id AS fromId, a.Name AS fromName,
          o.substitute_faculty_id AS toId, b.Name AS toName, o.reason,
          (SELECT l.leaveType FROM leaves l WHERE l.applicantType = 'faculty' AND l.applicantId = o.original_faculty_id
              AND COALESCE(l.overall_status, '') NOT IN ('rejected', 'cancelled')
              AND (l.status = 'approved' OR l.overall_status IN ('approved', 'executive_approved'))
              AND DATE(o.overlay_date) BETWEEN DATE(l.startDate) AND DATE(l.endDate) LIMIT 1) AS leaveType,
          EXISTS (SELECT 1 FROM student_attendance t WHERE t.attendance_date = DATE(o.overlay_date) AND t.class_id = m.class_id
              AND t.period_slot_id = o.period_slot_id AND t.faculty_id = o.substitute_faculty_id AND t.approval_status <> 'draft') AS entered
     FROM timetable_overlay o
     JOIN timetable_master m ON m.id = o.master_id
     JOIN classes c ON c.id = m.class_id
     JOIN period_slots ps ON ps.id = o.period_slot_id
     LEFT JOIN subjects s ON s.id = COALESCE(o.substitute_subject_id, o.original_subject_id)
     JOIN faculty_profiles a ON a.faculty_id = o.original_faculty_id
     JOIN faculty_profiles b ON b.faculty_id = o.substitute_faculty_id
    WHERE o.status = 'active' AND DATE(o.overlay_date) BETWEEN :from AND :to
      AND o.original_faculty_id <> o.substitute_faculty_id
      AND DAYOFWEEK(o.overlay_date) <> 1 AND DATE(o.overlay_date) NOT IN (SELECT date FROM holidays)
      AND (o.original_faculty_id IN (:staffIds) OR o.substitute_faculty_id IN (:staffIds))
    ORDER BY o.overlay_date, ps.slot_order`,
  { from, to, staffIds })
  .then((rows) => rows.map(({ periodSlotId, breakIds, ...row }) => ({ ...row, period: hourName(breakIds, periodSlotId) })));

// An HOD also sees the department's classes that still need someone
const coachingBetween = (from, to, staffIds, departmentId) => select(
  `SELECT h.id, h.coaching_date AS date, h.hour, c.name AS className, s.subject_code AS subjectCode,
          h.faculty_id AS facultyId, f.Name AS facultyName, g.Name AS subjectStaffName,
          h.note, h.handover_reason AS handoverReason, h.cancelled
     FROM coaching_hours h
     JOIN classes c ON c.id = h.class_id
     JOIN subjects s ON s.id = h.subject_id
     LEFT JOIN faculty_profiles f ON f.faculty_id = h.faculty_id
     LEFT JOIN faculty_profiles g ON g.faculty_id = h.subject_faculty_id
    WHERE h.coaching_date BETWEEN :from AND :to
      AND (h.faculty_id IN (:staffIds)${departmentId ? ' OR c.department_id = :departmentId' : ''})
    ORDER BY h.coaching_date, c.name, h.hour`,
  { from, to, staffIds, departmentId });

// @route GET /api/v1/attendance/workload?from=YYYY-MM-DD&to=YYYY-MM-DD
// Faculty see their own; an HOD sees the teaching staff of the department.
export const getWorkload = asyncHandler(async (req, res) => {
  const today = todayLocal();
  const from = parseDateOnly(req.query.from) || `${today.slice(0, 8)}01`;
  const to = parseDateOnly(req.query.to) || today;
  if (from > to) throw new ErrorResponse('The start date is after the end date', 400);

  const hod = req.user.role === 'department-admin';
  const staff = await select(
    `SELECT faculty_id AS facultyId, Name AS name, faculty_college_code AS code FROM faculty_profiles
      WHERE ${hod ? "department_id = :id AND status = 'active' AND COALESCE(staff_type, 'teaching') = 'teaching'" : 'faculty_id = :id'}
      ORDER BY Name`,
    { id: hod ? req.user.department_id : req.user.faculty_id || req.user.id });
  const staffIds = staff.length ? staff.map((s) => s.facultyId) : [0];

  const [assigned, taken, transfers, coaching, colleagues] = await Promise.all([
    select(`SELECT t.faculty_id AS id, COUNT(DISTINCT t.day, t.period_slot_id) AS n FROM timetable_master_slots t
              JOIN timetable_master m ON m.id = t.master_id AND m.status = 'active'
             WHERE t.faculty_id IN (:staffIds) GROUP BY t.faculty_id`, { staffIds }),
    select(`SELECT faculty_id AS id, COUNT(DISTINCT attendance_date, class_id, period_slot_id) AS n FROM student_attendance
             WHERE faculty_id IN (:staffIds) AND attendance_date BETWEEN :from AND :to AND approval_status <> 'draft'
             GROUP BY faculty_id`, { staffIds, from, to }),
    transfersBetween(from, to, staffIds),
    coachingBetween(from, to, staffIds, hod ? req.user.department_id : null),
    // who a coaching class can be handed to
    select("SELECT faculty_id AS facultyId, Name AS name FROM faculty_profiles WHERE department_id = :d AND status = 'active' AND COALESCE(staff_type, 'teaching') = 'teaching' ORDER BY Name",
      { d: req.user.department_id }),
  ]);

  const rows = transfers.map(({ leaveType, entered, reason, ...t }) => ({
    ...t,
    reason,
    reasonType: reasonType({ leaveType, reason }),
    status: Number(entered) ? 'Taken' : t.date >= today ? 'Upcoming' : 'Not entered',
  }));
  const countOf = (list, id) => Number(list.find((r) => r.id === id)?.n || 0);

  res.json({
    success: true,
    data: {
      from,
      to,
      staff: staff.map((s) => ({
        ...s,
        weeklyAssigned: countOf(assigned, s.facultyId),
        hoursTaken: countOf(taken, s.facultyId),
        coveredForOthers: rows.filter((t) => t.toId === s.facultyId && t.status === 'Taken').length,
        handedOver: rows.filter((t) => t.fromId === s.facultyId).length,
        // coaching counts once its day has come
        coachingHours: coaching.filter((h) => h.facultyId === s.facultyId && !h.cancelled && h.date <= today).length,
      })),
      transfers: rows,
      coaching: coaching.map((h) => ({
        ...h,
        cancelled: Boolean(h.cancelled),
        canChange: hod || (h.facultyId === (req.user.faculty_id || req.user.id) && h.date >= today),
      })),
      colleagues,
      isHod: hod,
    },
  });
});
