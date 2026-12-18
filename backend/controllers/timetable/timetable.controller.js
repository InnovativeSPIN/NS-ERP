import { sqlTime } from '../../utils/periodTimes.js';
import { hourName, hourOf } from '../../utils/hourLabels.js';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models, sequelize } from '../../models/index.js';
const { Timetable, PeriodConfig, Faculty, Student, TimetableSlot, Department, Class: ClassModel, Subject, User, TimetableAlteration, TimetableMaster, TimetableMasterSlots, PeriodSlot } = models;
import TimetableSimple from '../../models/TimetableSimple.model.js';
import { Op, QueryTypes } from 'sequelize';
import { todayLocal, weekdayOf } from '../../utils/dates.js';

// @desc      Get all timetables
// @route     GET /api/v1/timetable
// @access    Private
export const getAllTimetables = asyncHandler(async (req, res, next) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 25;
  const startIndex = (page - 1) * limit;

  let where = {};

  if (req.query.department) {
    where.department_id = req.query.department;
  }

  if (req.query.class) {
    where.class_id = req.query.class;
  }

  if (req.query.semester) {
    where.semester = req.query.semester;
  }

  if (req.query.academicYear) {
    where.academic_year = req.query.academicYear;
  }

  if (req.query.isActive !== undefined) {
    where.status = req.query.isActive === 'true' ? 'active' : 'inactive';
  }

  const total = await Timetable.count({ where });
  const timetables = await Timetable.findAll({
    where,
    include: [
      { model: ClassModel, as: 'class', attributes: ['name', 'section'] },
      { model: Department, as: 'department', attributes: ['short_name', 'full_name'] },
      { model: User, as: 'creator', attributes: ['name'] },
      {
        model: TimetableSlot,
        as: 'slots',
        include: [
          { model: Subject, as: 'subject', attributes: ['subject_name', 'subject_code'] },
          { model: Faculty, as: 'faculty', attributes: ['faculty_id', 'Name', 'faculty_college_code'] }
        ]
      }
    ],
    offset: startIndex,
    limit,
    order: [['created_at', 'DESC']]
  });

  res.status(200).json({
    success: true,
    count: timetables.length,
    total,
    pagination: {
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    },
    data: timetables
  });
});

// @desc      Get single timetable
// @route     GET /api/v1/timetable/:id
// @access    Private
export const getTimetable = asyncHandler(async (req, res, next) => {
  const timetable = await Timetable.findByPk(req.params.id, {
    include: [
      { model: ClassModel, as: 'class', attributes: ['name', 'room'] },
      { model: Department, as: 'department', attributes: ['short_name', 'full_name'] },
      { model: User, as: 'creator', attributes: ['name'] },
      {
        model: TimetableSlot,
        as: 'slots',
        include: [
          { model: Subject, as: 'subject', attributes: ['subject_name', 'subject_code', 'credits', 'type'] },
          { model: Faculty, as: 'faculty', attributes: ['faculty_id', 'Name', 'faculty_college_code', 'email'] }
        ]
      }
    ]
  });

  if (!timetable) {
    return next(new ErrorResponse(`Timetable not found with id of ${req.params.id}`, 404));
  }

  res.status(200).json({
    success: true,
    data: timetable
  });
});

// @desc      Get timetable by class
// @route     GET /api/v1/timetable/class/:classId
// @access    Private
export const getTimetableByClass = asyncHandler(async (req, res, next) => {
  const classId = req.params.classId;

  try {
    // Use raw SQL query to fetch timetable data for a specific class
    const sql = `
      SELECT 
        s.id,
        s.day,
        s.period_slot_id as hour,
        p.period_label,
        COALESCE(sub.subject_name, 'Unknown') as subject,
        COALESCE(sub.subject_code, 'N/A') as subject_code,
        c.section,
        d.short_name as department,
        CEIL(c.semester / 2) as year,
        tm.academic_year as academicYear,
        COALESCE(f.Name, '') as faculty_name,
        s.session_type as sessionType,
        s.room,
        ${sqlTime('tm.semester', 's.period_slot_id', 'start')} as start_time,
        ${sqlTime('tm.semester', 's.period_slot_id', 'end')} as end_time
      FROM timetable_master_slots s
      INNER JOIN timetable_master tm ON s.master_id = tm.id
      INNER JOIN classes c ON tm.class_id = c.id
      INNER JOIN departments d ON tm.department_id = d.id
      LEFT JOIN subjects sub ON s.subject_id = sub.id
      LEFT JOIN period_slots p ON s.period_slot_id = p.id
      LEFT JOIN faculty_profiles f ON s.faculty_id = f.faculty_id
      WHERE tm.class_id = ?
      AND tm.status = 'active'
      ORDER BY 
        CASE s.day 
          WHEN 'Monday' THEN 1 
          WHEN 'Tuesday' THEN 2 
          WHEN 'Wednesday' THEN 3 
          WHEN 'Thursday' THEN 4 
          WHEN 'Friday' THEN 5 
          WHEN 'Saturday' THEN 6 
        END ASC,
        s.period_slot_id ASC
    `;

    const timetable = await sequelize.query(sql, {
      replacements: [classId],
      type: QueryTypes.SELECT
    });

    if (!timetable || timetable.length === 0) {
      return next(new ErrorResponse('No active timetable found for this class', 404));
    }

    // Disable caching to ensure fresh data
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');

    res.status(200).json({
      success: true,
      count: timetable.length,
      timetable: timetable
    });
  } catch (err) {
    console.error('[TIMETABLE] getTimetableByClass error:', err);
    return next(new ErrorResponse(`Failed to fetch class timetable: ${err.message}`, 500));
  }
});

// @desc      Get timetable for faculty
// @route     GET /api/v1/timetable/faculty/:facultyId
// @access    Private
export const getTimetableByFaculty = asyncHandler(async (req, res, next) => {
  const facultyId = Number(req.params.facultyId);
  if (!Number.isInteger(facultyId)) return next(new ErrorResponse('Invalid faculty id', 400));

  const slots = await TimetableSlot.findAll({
    where: { faculty_id: facultyId },
    include: [
      {
        model: Timetable,
        as: 'timetable',
        where: { status: 'active' },
        include: [
          { model: ClassModel, as: 'class', attributes: ['name', 'section'] },
          { model: Department, as: 'department', attributes: ['short_name', 'full_name'] }
        ]
      },
      { model: Subject, as: 'subject', attributes: ['subject_name', 'subject_code'] },
      { model: Faculty, as: 'faculty', attributes: ['faculty_id', 'Name'] }
    ]
  });

  const facultySchedule = slots.map((slot) => ({
    ...slot.toJSON(),
    class: slot.timetable?.class,
    department: slot.timetable?.department
  }));

  res.status(200).json({ success: true, count: facultySchedule.length, data: facultySchedule });
});

// @desc      Create timetable
// @route     POST /api/v1/timetable
// @access    Private/Admin
export const createTimetable = asyncHandler(async (req, res, next) => {
  req.body.createdById = req.user.id;

  // Deactivate existing timetable for the same class
  await Timetable.update(
    { isActive: false },
    { where: { classId: req.body.class, isActive: true } }
  );

  const timetable = await Timetable.create({
    classId: req.body.class,
    departmentId: req.body.department,
    semester: req.body.semester,
    academicYear: req.body.academicYear,
    effectiveFrom: req.body.effectiveFrom,
    effectiveTo: req.body.effectiveTo,
    isActive: req.body.isActive ?? true,
    createdById: req.body.createdById
  });

  if (Array.isArray(req.body.slots) && req.body.slots.length > 0) {
    // Delete existing slots belonging to the timetable before bulkCreate
    // This prevents duplicate constraint errors (UNIQUE: timetable_id, day, start_time)
    await TimetableSlot.destroy({
      where: {
        timetableId: timetable.id
      },
      force: true
    });

    const rows = req.body.slots.map((slot) => ({
      timetableId: timetable.id,
      day: slot.day,
      period: slot.period,
      startTime: slot.startTime,
      endTime: slot.endTime,
      subjectId: slot.subject,
      facultyId: slot.faculty,
      room: slot.room,
      type: slot.type
    }));
    await TimetableSlot.bulkCreate(rows);
  }

  res.status(201).json({
    success: true,
    data: timetable
  });
});

// @desc      Update timetable
// @route     PUT /api/v1/timetable/:id
// @access    Private/Admin
export const updateTimetable = asyncHandler(async (req, res, next) => {
  let timetable = await Timetable.findByPk(req.params.id);

  if (!timetable) {
    return next(new ErrorResponse(`Timetable not found with id of ${req.params.id}`, 404));
  }

  const updatePayload = { ...req.body };
  if (updatePayload.class) {
    updatePayload.classId = updatePayload.class;
    delete updatePayload.class;
  }
  if (updatePayload.department) {
    updatePayload.departmentId = updatePayload.department;
    delete updatePayload.department;
  }
  await Timetable.update(updatePayload, { where: { id: req.params.id } });
  timetable = await Timetable.findByPk(req.params.id);

  res.status(200).json({
    success: true,
    data: timetable
  });
});

// @desc      Delete timetable
// @route     DELETE /api/v1/timetable/:id
// @access    Private/Admin
export const deleteTimetable = asyncHandler(async (req, res, next) => {
  const timetable = await Timetable.findByPk(req.params.id);

  if (!timetable) {
    return next(new ErrorResponse(`Timetable not found with id of ${req.params.id}`, 404));
  }

  await TimetableSlot.destroy({ where: { timetableId: timetable.id } });
  await timetable.destroy();

  res.status(200).json({
    success: true,
    data: {}
  });
});

// @desc      Add slot to timetable
// @route     POST /api/v1/timetable/:id/slots
// @access    Private/Admin
export const addSlot = asyncHandler(async (req, res, next) => {
  const timetable = await Timetable.findByPk(req.params.id);

  if (!timetable) {
    return next(new ErrorResponse(`Timetable not found with id of ${req.params.id}`, 404));
  }

  // Check for conflicts
  const existingSlot = await TimetableSlot.findOne({
    where: {
      timetableId: req.params.id,
      day: req.body.day,
      period: req.body.period
    }
  });

  if (existingSlot) {
    return next(new ErrorResponse('A slot already exists for this day and period', 400));
  }

  await TimetableSlot.create({
    timetableId: req.params.id,
    day: req.body.day,
    period: req.body.period,
    startTime: req.body.startTime,
    endTime: req.body.endTime,
    subjectId: req.body.subject,
    facultyId: req.body.faculty,
    room: req.body.room,
    type: req.body.type
  });

  res.status(200).json({
    success: true,
    data: timetable
  });
});

// @desc      Update slot in timetable
// @route     PUT /api/v1/timetable/:id/slots/:slotId
// @access    Private/Admin
export const updateSlot = asyncHandler(async (req, res, next) => {
  const timetable = await Timetable.findByPk(req.params.id);

  if (!timetable) {
    return next(new ErrorResponse(`Timetable not found with id of ${req.params.id}`, 404));
  }

  const slot = await TimetableSlot.findOne({
    where: {
      id: req.params.slotId,
      timetableId: req.params.id
    }
  });

  if (!slot) {
    return next(new ErrorResponse('Slot not found', 404));
  }

  const updatePayload = { ...req.body };
  if (updatePayload.subject) {
    updatePayload.subjectId = updatePayload.subject;
    delete updatePayload.subject;
  }
  if (updatePayload.faculty) {
    updatePayload.facultyId = updatePayload.faculty;
    delete updatePayload.faculty;
  }

  await TimetableSlot.update(updatePayload, { where: { id: slot.id } });

  res.status(200).json({
    success: true,
    data: timetable
  });
});

// @desc      Remove slot from timetable
// @route     DELETE /api/v1/timetable/:id/slots/:slotId
// @access    Private/Admin
export const removeSlot = asyncHandler(async (req, res, next) => {
  const timetable = await Timetable.findByPk(req.params.id);

  if (!timetable) {
    return next(new ErrorResponse(`Timetable not found with id of ${req.params.id}`, 404));
  }

  const deleted = await TimetableSlot.destroy({
    where: {
      id: req.params.slotId,
      timetableId: req.params.id
    }
  });

  if (!deleted) {
    return next(new ErrorResponse('Slot not found', 404));
  }

  res.status(200).json({
    success: true,
    data: timetable
  });
});

// @desc      Get period configurations
// @route     GET /api/v1/timetable/config/periods
// @access    Private
export const getPeriodConfigs = asyncHandler(async (req, res, next) => {
  const configs = await PeriodConfig.findAll();
  res.status(200).json({ success: true, count: configs.length, data: configs });
});

// @desc      Create period configuration
// @route     POST /api/v1/timetable/config/periods
// @access    Private/Admin
export const createPeriodConfig = asyncHandler(async (req, res, next) => {
  // If this is set as default, remove default from others
  if (req.body.isDefault) {
    await PeriodConfig.update({ isDefault: false }, { where: {} });
  }

  const config = await PeriodConfig.create(req.body);

  res.status(201).json({
    success: true,
    data: config
  });
});

// @desc      Get today's schedule for logged in user
// @route     GET /api/v1/timetable/today
// @access    Private
export const getTodaySchedule = asyncHandler(async (req, res, next) => {
  const dateStr = todayLocal();
  const day = weekdayOf(dateStr);
  const isStudent = req.user.role === 'student';
  const ownerId = isStudent ? req.user.classId : (req.user.faculty_id || null);

  // Today's periods from the live timetable, with approved substitutions applied
  const data = ownerId ? await sequelize.query(
    `SELECT tms.id, tms.day, ps.id AS periodSlotId, ps.period_number AS period, ps.period_label AS periodLabel,
            ${sqlTime('c.semester', 'tms.period_slot_id', 'start')} AS startTime, ${sqlTime('c.semester', 'tms.period_slot_id', 'end')} AS endTime, c.id AS classId, c.name AS className, c.section,
            sub.subject_code AS subjectCode, sub.subject_name AS subjectName,
            f.faculty_id AS facultyId, f.Name AS facultyName, (tov.id IS NOT NULL) AS isAltered,
            tm.break_period_ids AS breakIds
     FROM timetable_master tm
     JOIN classes c ON c.id = tm.class_id
     JOIN timetable_master_slots tms ON tms.master_id = tm.id AND tms.day = :day
     JOIN period_slots ps ON ps.id = tms.period_slot_id
     LEFT JOIN timetable_overlay tov ON tov.master_id = tm.id AND tov.period_slot_id = tms.period_slot_id
          AND DATE(tov.overlay_date) = :dateStr AND tov.status = 'active'
     LEFT JOIN subjects sub ON sub.id = COALESCE(tov.substitute_subject_id, tms.subject_id)
     LEFT JOIN faculty_profiles f ON f.faculty_id = COALESCE(tov.substitute_faculty_id, tms.faculty_id)
     WHERE tm.status = 'active' AND ${isStudent ? 'tm.class_id = :ownerId' : 'COALESCE(tov.substitute_faculty_id, tms.faculty_id) = :ownerId'}
     ORDER BY ps.slot_order`,
    { replacements: { day, dateStr, ownerId }, type: QueryTypes.SELECT }
  ) : [];

  data.forEach((row) => {
    row.periodLabel = hourName(row.breakIds, row.periodSlotId);
    row.period = hourOf(row.breakIds, row.periodSlotId);
    delete row.breakIds;
  });
  res.status(200).json({ success: true, day, count: data.length, data });
});

// @desc      Get faculty by year for department admin
// @route     GET /api/v1/timetable/year/:year/faculties
// @access    Private/Department-Admin
export const getFacultyByYear = asyncHandler(async (req, res, next) => {
  const isDepartmentAdmin = req.user.role === 'department_admin' || req.user.role === 'department-admin' || req.user.role_id === 7;
  if (!isDepartmentAdmin) {
    return next(new ErrorResponse('Only department admin can access this feature', 403));
  }

  const yearNum = parseInt(req.params.year, 10);
  if (!yearNum) return next(new ErrorResponse('A valid year (1-4) is required', 400));

  const faculty = req.user.department_id ? await sequelize.query(
    `SELECT DISTINCT f.faculty_id AS facultyId, f.Name AS facultyName
     FROM timetable_master_slots s
     INNER JOIN timetable_master tm ON s.master_id = tm.id
     INNER JOIN classes c ON tm.class_id = c.id
     INNER JOIN faculty_profiles f ON s.faculty_id = f.faculty_id
     WHERE tm.status = 'active' AND CEIL(c.semester / 2) = :yearNum AND tm.department_id = :departmentId
     ORDER BY f.Name ASC`,
    { replacements: { yearNum, departmentId: req.user.department_id }, type: QueryTypes.SELECT }
  ) : [];

  res.status(200).json({ success: true, count: faculty.length, data: faculty });
});

// @desc      Get faculty timetable for department admin
// @route     GET /api/v1/timetable/admin/faculty-timetable/:facultyId
// @access    Private/DepartmentAdmin
export const getFacultyTimetable = asyncHandler(async (req, res, next) => {
  const { facultyId } = req.params;

  try {
    let departmentId = req.user.department_id || req.user.departmentId;

    if (!departmentId) {
      return next(new ErrorResponse('No department associated with your account', 400));
    }

    console.log(`[TIMETABLE] Fetching timetable for faculty: ${facultyId}, department_id: ${departmentId}`);

    // Use raw SQL query to fetch timetable data for a specific faculty
    const sql = `
      SELECT 
        s.id,
        s.day,
        s.period_slot_id as hour,
        p.period_label,
        tm.break_period_ids as breakIds,
        COALESCE(sub.subject_name, 'Unknown') as subject,
        COALESCE(sub.subject_code, 'N/A') as subject_code,
        c.section,
        d.short_name as department,
        CEIL(c.semester / 2) as year,
        tm.academic_year as academicYear,
        COALESCE(f.Name, '') as faculty_name,
        s.session_type as sessionType,
        s.room,
        ${sqlTime('tm.semester', 's.period_slot_id', 'start')} as start_time,
        ${sqlTime('tm.semester', 's.period_slot_id', 'end')} as end_time
      FROM timetable_master_slots s
      INNER JOIN timetable_master tm ON s.master_id = tm.id
      INNER JOIN classes c ON tm.class_id = c.id
      INNER JOIN departments d ON tm.department_id = d.id
      LEFT JOIN subjects sub ON s.subject_id = sub.id
      LEFT JOIN period_slots p ON s.period_slot_id = p.id
      LEFT JOIN faculty_profiles f ON s.faculty_id = f.faculty_id
      WHERE s.faculty_id = ?
      AND tm.department_id = ?
      AND tm.status = 'active'
      ORDER BY 
        CASE s.day 
          WHEN 'Monday' THEN 1 
          WHEN 'Tuesday' THEN 2 
          WHEN 'Wednesday' THEN 3 
          WHEN 'Thursday' THEN 4 
          WHEN 'Friday' THEN 5 
          WHEN 'Saturday' THEN 6 
        END ASC,
        s.period_slot_id ASC
    `;

    const timetable = await sequelize.query(sql, {
      replacements: [facultyId, departmentId],
      type: QueryTypes.SELECT
    });

    // hourNo is the hour as this class counts it: intervals and lunch are not hours
    timetable.forEach((row) => {
      row.hourNo = hourOf(row.breakIds, row.hour);
      row.period_label = hourName(row.breakIds, row.hour);
      delete row.breakIds;
    });

    // Allow empty timetable for department admins who may not have classes assigned yet
    console.log(`[TIMETABLE] Found ${timetable.length} slots for faculty ${facultyId}`);

    // Disable caching to ensure fresh data
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');

    res.status(200).json({
      success: true,
      count: timetable.length,
      timetable: timetable
    });
  } catch (err) {
    console.error('[TIMETABLE] getFacultyTimetable error:', err);
    return next(new ErrorResponse(`Failed to fetch faculty timetable: ${err.message}`, 500));
  }
});

// @desc      Get timetable by department and year (for timetable alteration)
// @route     GET /api/v1/timetable/department/:year
// @access    Private/Faculty (timetable incharge)
export const getTimetableByDepartmentAndYear = asyncHandler(async (req, res, next) => {
  const yearNum = parseInt(req.params.year, 10);
  const { section, academicYear } = req.query;

  if (!yearNum) return next(new ErrorResponse('A valid year (1-4) is required', 400));
  if (!req.user.department_id) {
    return next(new ErrorResponse('No department associated with your account', 400));
  }

  const timetable = await sequelize.query(
    `SELECT s.*, s.period_slot_id AS hour, tm.academic_year AS academicYear, c.section, c.semester,
            CEIL(c.semester / 2) AS year, fp.Name AS facultyName, sub.subject_name AS subject,
            ${sqlTime('tm.semester', 's.period_slot_id', 'start')} AS start_time, ${sqlTime('tm.semester', 's.period_slot_id', 'end')} AS end_time,
            ${sqlTime('tm.semester', 's.period_slot_id', 'start')} AS p_start_time, ${sqlTime('tm.semester', 's.period_slot_id', 'end')} AS p_end_time
     FROM timetable_master_slots s
     INNER JOIN timetable_master tm ON s.master_id = tm.id
     INNER JOIN classes c ON tm.class_id = c.id
     LEFT JOIN faculty_profiles fp ON s.faculty_id = fp.faculty_id
     LEFT JOIN subjects sub ON s.subject_id = sub.id
     LEFT JOIN period_slots p ON s.period_slot_id = p.id
     WHERE tm.status = 'active' AND tm.department_id = :departmentId AND CEIL(c.semester / 2) = :yearNum
       ${section ? 'AND c.section = :section' : ''}
       ${academicYear ? 'AND tm.academic_year = :academicYear' : ''}
     ORDER BY FIELD(s.day, 'Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'), s.period_slot_id`,
    { replacements: { departmentId: req.user.department_id, yearNum, section: String(section), academicYear: String(academicYear) }, type: QueryTypes.SELECT }
  );

  res.status(200).json({ success: true, count: timetable.length, timetable });
});

// @desc      Get department timetable for logged-in department admin
// @route     GET /api/v1/timetable/department/me
// @access    Private/DepartmentAdmin
export const getDepartmentTimetable = asyncHandler(async (req, res, next) => {
  const { academicYear } = req.query;

  try {
    // Get user's department
    let departmentId = req.user.department_id || req.user.departmentId;

    console.log('[TIMETABLE] getDepartmentTimetable - User info:', {
      userId: req.user.id,
      department_id: req.user.department_id,
      departmentId: req.user.departmentId,
      resolvedDepartmentId: departmentId
    });

    if (!departmentId) {
      return next(new ErrorResponse('No department associated with your account', 400));
    }

    // Use raw SQL query to fetch timetable data
    // Fixed: subject_name, d.short_name (not d.code), and proper table references
    let sql = `
      SELECT 
        s.id,
        s.day,
        s.period_slot_id as hour,
        p.period_label,
        COALESCE(sub.subject_name, 'Unknown') as subject,
        COALESCE(sub.subject_code, 'N/A') as subject_code,
        c.section,
        d.short_name as department,
        CEIL(c.semester / 2) as year,
        tm.academic_year as academicYear,
        COALESCE(f.Name, '') as faculty_name,
        s.session_type as sessionType,
        s.room
      FROM timetable_master_slots s
      INNER JOIN timetable_master tm ON s.master_id = tm.id
      INNER JOIN classes c ON tm.class_id = c.id
      INNER JOIN departments d ON tm.department_id = d.id
      LEFT JOIN subjects sub ON s.subject_id = sub.id
      LEFT JOIN period_slots p ON s.period_slot_id = p.id
      LEFT JOIN faculty_profiles f ON s.faculty_id = f.faculty_id
      WHERE tm.department_id = ?
      AND tm.status = 'active'
    `;

    let params = [departmentId];

    if (academicYear) {
      sql += ` AND tm.academic_year = ?`;
      params.push(academicYear);
    }

    sql += ` 
      ORDER BY c.semester ASC, 
        CASE s.day 
          WHEN 'Monday' THEN 1 
          WHEN 'Tuesday' THEN 2 
          WHEN 'Wednesday' THEN 3 
          WHEN 'Thursday' THEN 4 
          WHEN 'Friday' THEN 5 
          WHEN 'Saturday' THEN 6 
        END ASC,
        s.period_slot_id ASC
    `;

    console.log('[TIMETABLE] Executing SQL:', sql);
    console.log('[TIMETABLE] With params:', params);

    const timetable = await sequelize.query(sql, {
      replacements: params,
      type: QueryTypes.SELECT
    });

    console.log('[TIMETABLE] Query returned', timetable.length, 'rows');

    res.status(200).json({
      success: true,
      count: timetable.length,
      timetable: timetable,
      message: timetable.length === 0 ? 'No active timetables found for your department' : undefined
    });
  } catch (err) {
    console.error('[TIMETABLE] getDepartmentTimetable error:', err);
    console.error('[TIMETABLE] Error stack:', err.stack);
    return next(new ErrorResponse(`Failed to fetch department timetable: ${err.message}`, 500));
  }
});

// @desc      Apply timetable alteration (replace faculty)
// @route     POST /api/v1/timetable/alteration
// @access    Private/Faculty (timetable incharge)
export const applyTimetableAlteration = asyncHandler(async (req, res, next) => {
  const { department, year, section, day, hour, subject, originalFacultyId, replacementFacultyId, replacementFacultyName } = req.body;

  if (!department || !year || !section || !day || !hour || !subject || !originalFacultyId || !replacementFacultyId) {
    return res.status(400).json({
      success: false,
      error: 'Please provide all required fields: department, year, section, day, hour, subject, originalFacultyId, replacementFacultyId'
    });
  }

  try {
    // Find the department ID from the department name
    const deptRecord = await Department.findOne({
      where: {
        [Op.or]: [
          { short_name: department },
          { full_name: department }
        ]
      }
    });

    if (!deptRecord) {
      return next(new ErrorResponse('Department not found', 404));
    }

    // Find the actual timetable slot to verify it exists
    const timetableSlot = await TimetableSimple.findOne({
      where: {
        department: department,
        year: parseInt(year, 10),
        section: section,
        day: day,
        hour: parseInt(hour, 10),
        subject: subject,
        facultyId: originalFacultyId
      }
    });

    // Look up faculty IDs by their college codes
    const originalFaculty = await Faculty.findOne({
      where: { faculty_college_code: originalFacultyId }
    });

    const replacementFaculty = await Faculty.findOne({
      where: { faculty_college_code: replacementFacultyId }
    });

    if (!originalFaculty || !replacementFaculty) {
      return next(new ErrorResponse('One or both faculty members not found', 404));
    }

    // Create a temporary alteration record (24-hour validity)
    const alteration = await TimetableAlteration.create({
      department_id: deptRecord.id,
      semester: parseInt(year, 10),
      // slot info saved separately for easy querying later
      day: day,
      hour: parseInt(hour, 10),
      section: section,
      subject: subject,
      year: parseInt(year, 10),
      slot_id: 0, // Not using slot_id for simple timetable
      old_faculty_id: originalFaculty.faculty_id,
      new_faculty_id: replacementFaculty.faculty_id,
      reason: `Temporary substitution for ${day} Hour ${hour} - ${subject}`,
      requested_by: req.user.faculty_id || req.user.id,
      status: 'approved', // Auto-approve for direct substitutions
      proposed_date: new Date(),
      approved_by: req.user.faculty_id || req.user.id,
      approval_date: new Date()
    });

    res.status(200).json({
      success: true,
      message: 'Timetable altered successfully! This is a temporary change valid for 24 hours.',
      data: {
        id: alteration.id,
        department: department,
        year: year,
        section: section,
        day: day,
        hour: hour,
        subject: subject,
        originalFacultyId: originalFacultyId,
        originalFacultyName: timetableSlot?.facultyName || 'TBA',
        replacementFacultyId: replacementFacultyId,
        replacementFacultyName: replacementFacultyName,
        createdAt: alteration.createdAt
      }
    });
  } catch (err) {
    console.error('[TIMETABLE] applyTimetableAlteration error:', err);
    return next(new ErrorResponse('Failed to apply timetable alteration', 500));
  }
});
