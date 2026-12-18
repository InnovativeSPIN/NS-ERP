// The data behind the downloadable class and faculty timetable sheets (active timetables only).
import { sqlTime, scheduleFor } from '../../utils/periodTimes.js';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { sequelize } from '../../config/db.js';
import { hourOf } from '../../utils/hourLabels.js';

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

const masterColumns = `tm.id, tm.academic_year AS academicYear, tm.room_no AS room, tm.effective_from AS effectiveFrom,
  tm.revision_no AS revision, tm.break_period_ids AS breakIds, c.name AS className, c.semester,
  d.short_name AS department,
  cc.Name AS coordinator, cc.designation AS coordinatorDesignation, ac.Name AS assistant, ac.designation AS assistantDesignation`;
const masterJoins = `JOIN classes c ON c.id = tm.class_id
  LEFT JOIN departments d ON d.id = tm.department_id
  LEFT JOIN faculty_profiles cc ON cc.faculty_id = tm.class_coordinator_id
  LEFT JOIN faculty_profiles ac ON ac.faculty_id = tm.asst_coordinator_id`;

const slotsOf = (where, replacements) => select(
  `SELECT s.master_id AS masterId, s.day, s.period_slot_id AS period, s.session_type AS type, s.notes, s.room,
          TIME_FORMAT(${sqlTime('tm.semester', 's.period_slot_id', 'start')}, '%H:%i') AS start, TIME_FORMAT(${sqlTime('tm.semester', 's.period_slot_id', 'end')}, '%H:%i') AS end,
          sub.subject_code AS code, sub.subject_name AS subject, f.Name AS faculty, f.designation
     FROM timetable_master_slots s
     JOIN timetable_master tm ON tm.id = s.master_id AND tm.status = 'active'
     LEFT JOIN period_slots p ON p.id = s.period_slot_id
     LEFT JOIN subjects sub ON sub.id = s.subject_id
     LEFT JOIN faculty_profiles f ON f.faculty_id = s.faculty_id
    WHERE ${where}
    ORDER BY s.period_slot_id, s.lab_group`, replacements);

// @route GET /api/v1/timetable-display/report/class/:id
export const getClassReport = asyncHandler(async (req, res, next) => {
  const [master] = await select(
    `SELECT ${masterColumns} FROM timetable_master tm ${masterJoins}
      WHERE tm.class_id = :id AND tm.status = 'active' ORDER BY tm.id DESC LIMIT 1`, { id: req.params.id });
  if (!master) return next(new ErrorResponse('This class has no activated timetable', 404));
  const slots = await slotsOf('tm.id = :id', { id: master.id });
  if (!slots.length) return next(new ErrorResponse('This timetable has no periods yet', 404));
  const periods = (await select('SELECT id FROM period_slots ORDER BY id')).map(({ id }) => {
    const [start, end] = scheduleFor(master.semester)[id] || [];
    return { id, start, end };
  });
  res.json({ success: true, data: { master, periods, slots: slots.map((s) => ({ ...s, hour: hourOf(master.breakIds, s.period) })) } });
});

// @route GET /api/v1/timetable-display/report/faculty/:id   (id, or "me")
export const getFacultyReport = asyncHandler(async (req, res, next) => {
  const id = req.params.id === 'me' ? req.user.faculty_id : req.params.id;
  const [faculty] = await select(
    `SELECT f.Name AS name, f.designation, d.short_name AS department
       FROM faculty_profiles f LEFT JOIN departments d ON d.id = f.department_id WHERE f.faculty_id = :id`, { id: id || 0 });
  if (!faculty) return next(new ErrorResponse('Staff member not found', 404));
  const slots = await slotsOf('s.faculty_id = :id', { id });
  if (!slots.length) return next(new ErrorResponse(`${faculty.name} has no hours in any activated timetable`, 404));
  const masters = await select(
    `SELECT ${masterColumns} FROM timetable_master tm ${masterJoins} WHERE tm.id IN (:ids)`, { ids: [...new Set(slots.map((s) => s.masterId))] });
  const byId = new Map(masters.map((m) => [m.id, m]));
  res.json({
    success: true,
    data: {
      faculty,
      academicYear: masters.map((m) => m.academicYear).sort().at(-1),
      semester: masters[0]?.semester,
      slots: slots.map((s) => ({ ...s, className: byId.get(s.masterId)?.className, hour: hourOf(byId.get(s.masterId)?.breakIds, s.period) })),
    },
  });
});
