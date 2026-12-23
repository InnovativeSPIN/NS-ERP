// The data behind the downloadable class and faculty timetable sheets (active timetables only).
import { sqlTime, scheduleFor } from '../../utils/periodTimes.js';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { sequelize } from '../../config/db.js';
import { hourOf, usualBreakIds } from '../../utils/hourLabels.js';
import { buildSheet, toDocx, toXlsx } from '../../utils/timetableSheet.js';

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

// the timetable's own room, else the room allocated to the class; empty prints as a blank to fill in
const masterColumns = `tm.id, tm.academic_year AS academicYear, COALESCE(NULLIF(TRIM(tm.room_no), ''), NULLIF(TRIM(c.room), '')) AS room, tm.effective_from AS effectiveFrom,
  tm.revision_no AS revision, tm.break_period_ids AS breakIds, c.name AS className, c.semester,
  d.short_name AS department,
  cc.Name AS coordinator, cc.designation AS coordinatorDesignation, ac.Name AS assistant, ac.designation AS assistantDesignation`;
const masterJoins = `JOIN classes c ON c.id = tm.class_id
  LEFT JOIN departments d ON d.id = tm.department_id
  LEFT JOIN faculty_profiles cc ON cc.faculty_id = tm.class_coordinator_id
  LEFT JOIN faculty_profiles ac ON ac.faculty_id = tm.asst_coordinator_id`;

// active and already in force: one that starts on a later date is not shown or downloaded yet
const live = "tm.status = 'active' AND DATE(tm.effective_from) <= CURDATE()";

const slotsOf = (where, replacements) => select(
  `SELECT s.master_id AS masterId, s.day, s.period_slot_id AS period, s.session_type AS type, s.notes, s.room,
          TIME_FORMAT(${sqlTime('tm.semester', 's.period_slot_id', 'start')}, '%H:%i') AS start, TIME_FORMAT(${sqlTime('tm.semester', 's.period_slot_id', 'end')}, '%H:%i') AS end,
          sub.subject_code AS code, sub.subject_name AS subject, f.Name AS faculty, f.designation
     FROM timetable_master_slots s
     JOIN timetable_master tm ON tm.id = s.master_id AND ${live}
     LEFT JOIN period_slots p ON p.id = s.period_slot_id
     LEFT JOIN subjects sub ON sub.id = s.subject_id
     LEFT JOIN faculty_profiles f ON f.faculty_id = s.faculty_id
    WHERE ${where}
    ORDER BY s.period_slot_id, s.lab_group`, replacements);

const classData = async (id) => {
  const [master] = await select(
    `SELECT ${masterColumns} FROM timetable_master tm ${masterJoins}
      WHERE tm.class_id = :id AND ${live} ORDER BY tm.id DESC LIMIT 1`, { id });
  if (!master) throw new ErrorResponse('This class has no activated timetable', 404);
  const slots = await slotsOf('tm.id = :id', { id: master.id });
  if (!slots.length) throw new ErrorResponse('This timetable has no periods yet', 404);
  const periods = (await select('SELECT id FROM period_slots ORDER BY id')).map(({ id: periodId }) => {
    const [start, end] = scheduleFor(master.semester)[periodId] || [];
    return { id: periodId, start, end };
  });
  return { master, periods, slots: slots.map((s) => ({ ...s, hour: hourOf(usualBreakIds(master.semester), s.period) })) };
};

const facultyData = async (param, user) => {
  const id = param === 'me' ? user.faculty_id : param;
  const [faculty] = await select(
    `SELECT f.Name AS name, f.designation, d.short_name AS department
       FROM faculty_profiles f LEFT JOIN departments d ON d.id = f.department_id WHERE f.faculty_id = :id`, { id: id || 0 });
  if (!faculty) throw new ErrorResponse('Staff member not found', 404);
  const slots = await slotsOf('s.faculty_id = :id', { id });
  if (!slots.length) throw new ErrorResponse(`${faculty.name} has no hours in any activated timetable`, 404);
  const masters = await select(
    `SELECT ${masterColumns} FROM timetable_master tm ${masterJoins} WHERE tm.id IN (:ids)`, { ids: [...new Set(slots.map((s) => s.masterId))] });
  const byId = new Map(masters.map((m) => [m.id, m]));
  return {
    faculty,
    academicYear: masters.map((m) => m.academicYear).sort().at(-1),
    semester: masters[0]?.semester,
    rooms: [...new Set(masters.map((m) => m.room).filter(Boolean))].sort(),
    slots: slots.map((s) => ({ ...s, className: byId.get(s.masterId)?.className, semester: byId.get(s.masterId)?.semester, hour: hourOf(usualBreakIds(byId.get(s.masterId)?.semester), s.period) })),
  };
};

const sheetOf = async (req) => {
  const { kind, id } = req.params;
  if (!['class', 'faculty'].includes(kind)) throw new ErrorResponse('Invalid timetable', 400);
  // a student's own class
  if (kind === 'class') return buildSheet(kind, await classData(id === 'me' ? req.user.classId : id));
  return buildSheet(kind, await facultyData(id, req.user));
};

// @route GET /api/v1/timetable-display/report/:kind/:id/sheet   (the sheet as data, for the PDF)
export const getSheet = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await sheetOf(req) });
});

// @route GET /api/v1/timetable-display/report/:kind/:id/file?format=docx|xlsx
export const getSheetFile = asyncHandler(async (req, res, next) => {
  const format = req.query.format;
  if (!['docx', 'xlsx'].includes(format)) return next(new ErrorResponse('Choose Word or Excel', 400));
  const sheet = await sheetOf(req);
  const bytes = format === 'docx' ? await toDocx(sheet) : await toXlsx(sheet);
  res.set({
    'Content-Type': format === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${sheet.fileName.replace(/[^\w .()-]+/g, '_')}.${format}"`,
    'Access-Control-Expose-Headers': 'Content-Disposition',
  });
  res.send(bytes);
});
