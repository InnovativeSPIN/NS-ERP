// Super Admin entry into Timetable Master: the same records the HOD and timetable in-charge edit
import { isWholeDay, WHOLE_DAY_SEMESTER } from '../../utils/wholeDay.js';
import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { models, sequelize } from '../../models/index.js';
import { createSlot } from './timetable-slots.controller.js';
import { todayLocal } from '../../utils/dates.js';
import { usualBreakIds } from '../../utils/hourLabels.js';

const run = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const YEAR = /^(\d{4})-(\d{4})$/;

// The timetable periods are added to: the active one, otherwise the newest
export const masterOf = async (classId) => {
  const [row] = await run("SELECT id, academic_year, semester, status, break_period_ids, DATE_FORMAT(effective_from, '%Y-%m-%d') effective_from FROM timetable_master WHERE class_id = :c AND id NOT IN (SELECT master_id FROM deleted_timetables) ORDER BY status = 'active' DESC, id DESC LIMIT 1", { c: classId });
  return row || null;
};

export const createMasterFor = async (cls, year) => {
  const match = String(year || '').match(YEAR);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) throw new ErrorResponse('Academic year must look like 2026-2027', 400);
  if (await masterOf(cls.id)) throw new ErrorResponse(`${cls.name} already has a timetable`, 409);
  if (!cls.semester || !cls.batch) throw new ErrorResponse(`${cls.name} needs a semester and batch first (Classes screen)`, 400);
  // the table records a faculty member as the maker, so a new one is filed under the department's HOD
  const hod = await models.Faculty.findOne({ where: { department_id: cls.department_id, role_id: 7 } });
  if (!hod) throw new ErrorResponse('This department has no HOD yet; add one before making its timetable', 400);
  return models.TimetableMaster.create({
    class_id: cls.id, department_id: cls.department_id, academic_year: year, semester: cls.semester,
    semester_type: cls.semester % 2 ? 'odd' : 'even', batch: cls.batch, room_no: cls.room || null,
    effective_from: todayLocal(), status: 'draft', hod_id: hod.faculty_id, created_by: hod.faculty_id, break_period_ids: usualBreakIds(cls.semester),
  });
};

const findClass = async (id) => {
  const cls = await models.Class.findByPk(Number(id) || 0);
  if (!cls) throw new ErrorResponse('Class not found', 404);
  return cls;
};

// A faculty member cannot take two classes in the same period of an active or draft timetable
// Only a class's current-semester timetable counts: one of a finished semester, even if left switched on, never does. And semesters that run together are all odd or
// all even (semester 1 starts late, so it can still be running beside an even one).
export const facultyBusy = async (facultyId, day, period, exceptClass = 0, semester = null) => {
  if (isWholeDay(semester)) return null; // 8th semester hours never clash (utils/wholeDay.js)
  const [row] = await run(`SELECT c.name, tm.semester FROM timetable_master_slots s JOIN timetable_master tm ON tm.id = s.master_id JOIN classes c ON c.id = tm.class_id
    WHERE s.faculty_id = :f AND s.day = :d AND s.period_slot_id = :p AND tm.status <> 'inactive' AND c.status = 'active' AND c.id <> :x AND tm.semester = c.semester AND tm.semester <> ${WHOLE_DAY_SEMESTER}
      AND (tm.semester = 1 OR MOD(tm.semester, 2) = COALESCE(MOD(COALESCE(:s, (SELECT semester FROM classes WHERE id = :x)), 2), MOD(tm.semester, 2)))
    LIMIT 1`, { f: facultyId, d: day, p: period, x: exceptClass, s: semester });
  return row ? `${row.name} (${['I', 'II', 'III', 'IV'][Math.ceil(row.semester / 2) - 1] || ''} year, semester ${row.semester})` : null;
};

export const getEntryOptions = asyncHandler(async (req, res) => {
  const [classes, subjects, faculty, periods] = await Promise.all([
    run("SELECT c.id, c.name, c.department_id, d.short_name department FROM classes c JOIN departments d ON d.id = c.department_id WHERE c.status = 'active' ORDER BY d.short_name, c.name"),
    run('SELECT id, subject_name name, subject_code code, department_id, available_to_all_departments `shared` FROM subjects ORDER BY subject_code'),
    run("SELECT faculty_id id, Name name, department_id FROM faculty_profiles WHERE status = 'active' ORDER BY Name"),
    run('SELECT id, period_label label, start_time, end_time FROM period_slots WHERE is_active = 1 ORDER BY slot_order'),
  ]);
  res.json({ success: true, data: { classes, subjects, faculty, periods } });
});

export const getClassMaster = asyncHandler(async (req, res) => {
  await findClass(req.params.classId);
  const master = await masterOf(req.params.classId);
  const filled = master ? await run('SELECT day, period_slot_id period FROM timetable_master_slots WHERE master_id = :m', { m: master.id }) : [];
  res.json({ success: true, data: { master, filled } });
});

export const createClassMaster = asyncHandler(async (req, res) => {
  const master = await createMasterFor(await findClass(req.params.classId), req.body.academic_year);
  res.status(201).json({ success: true, data: master });
});

export const addPeriod = asyncHandler(async (req, res, next) => {
  const cls = await findClass(req.body.class_id);
  const { day, period_slot_id, faculty_id } = req.body;
  const busy = faculty_id && await facultyBusy(faculty_id, day, period_slot_id, cls.id, cls.semester);
  if (busy) throw new ErrorResponse(`That faculty member already has ${busy} in this period`, 409);
  const master = (await masterOf(cls.id)) || await createMasterFor(cls, req.body.academic_year);
  req.params = { masterId: master.id };
  return createSlot(req, res, next);
});
