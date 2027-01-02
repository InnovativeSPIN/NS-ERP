import { periodStart, periodEnd } from '../../utils/periodTimes.js';
import { hourNames } from '../../utils/hourLabels.js';
import { getBreakPeriodIds } from '../../utils/periods.js';
import { startOf } from '../../utils/attendanceStart.js';
import { markingBlock, hoursOf, isHoliday } from '../../utils/attendanceHours.js';
import { inExamPeriod } from '../../utils/internalExams.js';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models } from '../../models/index.js';
const {
  Attendance, FacultyAttendance, Student, StudentAttendance,
  Class: ClassModel, Subject, Faculty, FacultySubjectAssignment,
  PeriodTopicLog, CourseLessonPlan, PeriodSlot,
  TimetableMaster, TimetableMasterSlots, TimetableOverlay,
} = models;
import { Op } from 'sequelize';
import { isSameDepartment } from '../../utils/attendanceAccess.js';
import { parseDateOnly, todayLocal, weekdayOf } from '../../utils/dates.js';
import { limit as currentOnly, currentSql } from '../../utils/pastRecords.js';
import { assertUnlocked } from '../../utils/recordLock.js';
import { isWholeDay, dayPeriods } from '../../utils/wholeDay.js';

// null for anything that is not a known status: it is never silently turned into "absent"
const STATUS_ALIASES = {
  present: 'present', absent: 'absent', late: 'late', od: 'od', 'on-duty': 'od', 'on duty': 'od',
  medical_leave: 'medical_leave', 'medical leave': 'medical_leave', duty_leave: 'duty_leave', 'duty leave': 'duty_leave',
  leave: 'absent', 'on-leave': 'absent', 'on leave': 'absent',
};
const normalizeAttendanceStatus = (status) => STATUS_ALIASES[String(status ?? '').trim().toLowerCase()] || null;

// @desc      Get all attendance records
// @route     GET /api/v1/attendance
// @access    Private
export const getAllAttendance = asyncHandler(async (req, res, next) => {
  // When class + date are provided, treat it as a student attendance lookup
  // (used by the faculty attendance UI).
  if (req.query.class && req.query.date) {
    const classId = parseInt(req.query.class, 10);
    const attendanceDate = new Date(req.query.date);
    const attendanceDateStr = attendanceDate.toISOString().slice(0, 10); // YYYY-MM-DD

    const where = {
      attendance_date: attendanceDateStr
    };

    if (!Number.isNaN(classId)) {
      where.class_id = classId;
    }

    if (req.query.subject) {
      where.subject_id = parseInt(req.query.subject, 10);
    }

    if (req.query.period) {
      where.period_slot_id = parseInt(req.query.period, 10);
    }

    if (req.query.faculty) {
      where.faculty_id = parseInt(req.query.faculty, 10);
    }

    const records = await StudentAttendance.findAll({
      where: currentOnly(req.user, where, currentSql(`\`${StudentAttendance.name}\``)),
      include: [
        {
          model: Student,
          as: 'student',
          required: true, // INNER JOIN to exclude students who changed classes
          where: { classId: classId }, 
          attributes: ['id', 'studentId', 'firstName', 'lastName', 'rollNumber', 'photo']
        }
      ],
      order: [['period_number', 'ASC'], ['student_id', 'ASC']]
    });

    // Group records by period + subject (one session = one attendance sheet)
    const sessions = {};
    records.forEach((record) => {
      const key = `${record.subject_id}_${record.period_slot_id}`;
      if (!sessions[key]) {
        sessions[key] = {
          classId: record.class_id,
          subjectId: record.subject_id,
          facultyId: record.faculty_id,
          period: record.period_slot_id,
          periodNumber: record.period_number,
          attendanceDate: record.attendance_date,
          academicYear: record.academic_year,
          semester: record.semester,
          isLabSession: record.is_lab_session,
          labGroup: record.lab_group,
          sessionType: record.session_type,
          remarks: record.remarks,
          lesson_plan_id: record.lesson_plan_id,
          approvalStatus: record.approval_status || 'submitted',
          approvedBy: record.approved_by || null,
          approvedAt: record.approved_at || null,
          students: []
        };
      }

      sessions[key].students.push({
        studentId: record.student_id,
        status: record.status,
        remarks: record.remarks
      });
    });

    return res.status(200).json({
      success: true,
      count: Object.keys(sessions).length,
      data: Object.values(sessions)
    });
  }

  // Fallback: return a flat list of student attendance entries (paginated)
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 25;
  const startIndex = (page - 1) * limit;

  const where = {};

  if (req.query.class) {
    const classId = parseInt(req.query.class, 10);
    if (!Number.isNaN(classId)) {
      where.class_id = classId;
    }
  }

  if (req.query.subject) {
    const subjectId = parseInt(req.query.subject, 10);
    if (!Number.isNaN(subjectId)) {
      where.subject_id = subjectId;
    }
  }

  if (req.query.faculty) {
    where.faculty_id = parseInt(req.query.faculty, 10);
  }

  if (req.query.date) {
    const date = new Date(req.query.date);
    const dateStr = date.toISOString().slice(0, 10);
    where.attendance_date = dateStr;
  }

  if (req.query.startDate && req.query.endDate) {
    where.attendance_date = {
      [Op.gte]: new Date(req.query.startDate).toISOString().slice(0, 10),
      [Op.lte]: new Date(req.query.endDate).toISOString().slice(0, 10)
    };
  }

  // a department admin only sees the classes of their own department
  if (req.user.role === 'department-admin') {
    const own = (await ClassModel.findAll({ where: { department_id: req.user.department_id }, attributes: ['id'] })).map((c) => c.id);
    where.class_id = where.class_id === undefined ? own : own.filter((id) => id === where.class_id);
  }

  const scoped = currentOnly(req.user, where, currentSql(`\`${StudentAttendance.name}\``));
  const total = await StudentAttendance.count({ where: scoped });
  const attendance = await StudentAttendance.findAll({
    where: scoped,
    include: [
      { model: Student, as: 'student', attributes: ['id', 'studentId', 'firstName', 'lastName', 'rollNumber', 'photo'] },
      { model: Subject, as: 'subject', attributes: ['subject_name', 'subject_code'] },
      { model: ClassModel, as: 'class', attributes: ['id', 'name', 'section'] },
      { model: Faculty, as: 'faculty', attributes: ['Name'] }
    ],
    offset: startIndex,
    limit,
    order: [['attendance_date', 'DESC']]
  });

  res.status(200).json({
    success: true,
    count: attendance.length,
    total,
    pagination: {
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    },
    data: attendance
  });
});


// @desc      Mark attendance (create or update per student)
// @route     POST /api/v1/attendance
// @access    Private/Faculty
export const markAttendance = asyncHandler(async (req, res, next) => {
  const classId = parseInt(req.body.classId ?? req.body.class, 10);
  const subjectId = parseInt(req.body.subjectId ?? req.body.subject, 10);
  // Faculty can only mark as themselves; HOD and admins may name the faculty member
  const ownId = req.user.faculty_id || req.user.facultyId || req.user.id;
  let facultyId = req.user.role === 'faculty'
    ? ownId
    : parseInt(req.body.facultyId ?? req.body.faculty, 10) || ownId;
  const periodSlotId = parseInt(req.body.periodSlotId ?? req.body.period, 10);
  const attendanceDate = req.body.attendanceDate ?? req.body.date;
  const students = Array.isArray(req.body.students) ? req.body.students : [];
  const masterSlotId = req.body.masterSlotId ? parseInt(req.body.masterSlotId, 10) : null;
  const lessonPlanId = req.body.lesson_plan_id ? parseInt(req.body.lesson_plan_id, 10) : null;
  const markedBy = req.user.faculty_id || req.user.facultyId || req.user.id;

  if (!classId || !subjectId || !periodSlotId || !attendanceDate || !students.length) {
    console.error('[markAttendance] Missing required fields', {
      classId,
      subjectId,
      periodSlotId,
      attendanceDate,
      studentCount: students.length,
      bodyClass: req.body.classId ?? req.body.class,
      bodySubject: req.body.subjectId ?? req.body.subject,
      bodyPeriod: req.body.periodSlotId ?? req.body.period,
    });
    return next(new ErrorResponse('Missing required fields', 400));
  }

  const periodSlots = await PeriodSlot.findAll({ attributes: ['id', 'slot_type', 'period_number'], raw: true });
  const periodById = new Map(periodSlots.map((p) => [p.id, p]));
  const breakPeriodIds = await getBreakPeriodIds(classId);
  if (!periodById.has(periodSlotId) || periodById.get(periodSlotId).slot_type === 'break' || breakPeriodIds.has(Number(periodSlotId))) {
    return next(new ErrorResponse('Cannot mark attendance for a non-teaching period', 400));
  }

  const classRow = await ClassModel.findByPk(classId, {
    attributes: ['id', 'academic_year', 'semester', 'department_id']
  });

  if (!classRow) {
    return next(new ErrorResponse('Class not found', 404));
  }

  const academicYear = (req.body.academicYear || classRow.academic_year || '').toString();
  const semester = parseInt(req.body.semester, 10) || parseInt(classRow.semester, 10);

  if (!academicYear || !semester) {
    return next(new ErrorResponse('academic_year and semester are required for attendance', 400));
  }

  const attendanceDateStr = parseDateOnly(attendanceDate);
  if (!attendanceDateStr) {
    return next(new ErrorResponse('A valid date (YYYY-MM-DD) is required', 400));
  }
  if (attendanceDateStr > todayLocal()) {
    return next(new ErrorResponse('Attendance cannot be marked for a future date', 400));
  }
  if (await isHoliday(attendanceDateStr)) {
    return next(new ErrorResponse('That date is a Sunday or a holiday, so attendance cannot be marked', 400));
  }
  const classStart = await startOf(classId);
  if (classStart && attendanceDateStr < classStart) {
    return next(new ErrorResponse(`Classes start on ${classStart.split('-').reverse().join('-')}, so attendance before that date cannot be marked`, 400));
  }
  const startsAt = periodStart(classRow.semester, periodSlotId, null);
  if (attendanceDateStr === todayLocal() && startsAt && new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata' }) < startsAt) {
    return next(new ErrorResponse(`This period starts at ${startsAt.slice(0, 5)}. Mark attendance after it begins.`, 400));
  }
  const dayName = weekdayOf(attendanceDateStr);

  if (students.some((st) => !st || !normalizeAttendanceStatus(st.status))) {
    return next(new ErrorResponse('Every student needs a valid attendance status', 400));
  }

  const userRole = typeof req.user.role === 'object' ? req.user.role.role_name || req.user.role : req.user.role;
  const isFacultyUser = String(userRole).toLowerCase() === 'faculty';

  const sessionType = req.body.sessionType || 'theory';
  const isLabSession = Number(req.body.isLabSession) ? 1 : 0;
  let labGroup = req.body.labGroup || null;

  const studentIds = students.map((s) => parseInt(s.studentId ?? s.student ?? s.id, 10)).filter(Boolean);
  const roster = await Student.findAll({ where: { classId }, attributes: ['id', 'status', 'lab_group'], raw: true });
  const rosterById = new Map(roster.map((r) => [r.id, r]));
  if (studentIds.length !== students.length || studentIds.some((id) => !rosterById.has(id))) {
    return next(new ErrorResponse('Every student must belong to this class', 400));
  }
  if (new Set(studentIds).size !== studentIds.length) {
    return next(new ErrorResponse('A student is listed twice', 400));
  }
  await assertUnlocked(studentIds, semester);

  // Lab batches are decided by the timetable, not by the request
  const hourSlots = await TimetableMasterSlots.findAll({
    where: { subject_id: subjectId, period_slot_id: periodSlotId, day: dayName },
    include: [{ model: TimetableMaster, as: 'master', where: { class_id: classId, status: 'active' }, required: true, attributes: ['id'] }],
    attributes: ['id', 'lab_group'],
  });
  const timetabledGroups = [...new Set(hourSlots.map((h) => h.lab_group).filter(Boolean))];
  const classHasBatches = roster.some((r) => r.lab_group);
  let expected = roster.filter((r) => r.status === 'active');
  const wholeDay = isWholeDay(classRow.semester);
  if (wholeDay) labGroup = null; // one mark a day covers the whole class
  // in a lab hour the staff member picks the batch in front of them, whichever the timetable names
  const pickedBatch = !wholeDay && isLabSession && labGroup && roster.some((r) => r.lab_group === labGroup);
  if (pickedBatch) {
    if (studentIds.some((id) => rosterById.get(id).lab_group !== labGroup)) {
      return next(new ErrorResponse(`Only students of lab batch ${labGroup} can be marked for that batch`, 400));
    }
    expected = expected.filter((r) => r.lab_group === labGroup);
  } else if (!wholeDay && timetabledGroups.length && classHasBatches) {
    if (labGroup && !timetabledGroups.includes(labGroup)) {
      return next(new ErrorResponse('That lab batch is not timetabled for this hour', 400));
    }
    labGroup = labGroup || (timetabledGroups.length === 1 ? timetabledGroups[0] : null);
    const groups = labGroup ? [labGroup] : timetabledGroups;
    if (studentIds.some((id) => !groups.includes(rosterById.get(id).lab_group))) {
      return next(new ErrorResponse(`Only students of lab batch ${groups.join('/')} can be marked in this hour`, 400));
    }
    expected = expected.filter((r) => groups.includes(r.lab_group));
  }
  // Only a draft may leave students unmarked
  const listed = new Set(studentIds);
  const unmarked = expected.filter((r) => !listed.has(r.id)).length;
  if (req.body.approvalStatus !== 'draft' && unmarked) {
    return next(new ErrorResponse(`${unmarked} student(s) are not marked yet`, 400));
  }

  // The second lab hour comes from the timetable, never from the request alone
  const targetPeriodSlotIds = [periodSlotId];
  if (!wholeDay && isLabSession && req.body.markPairedLabHours !== false) {
    const labSlot = await TimetableMasterSlots.findOne({
      where: { subject_id: subjectId, period_slot_id: periodSlotId, day: dayName, lab_pair_slot_id: { [Op.ne]: null } },
      include: [{ model: TimetableMaster, as: 'master', where: { class_id: classId, status: 'active' }, required: true, attributes: ['id'] }],
      attributes: ['id', 'lab_pair_slot_id'],
    });
    const pairedRow = labSlot
      ? await TimetableMasterSlots.findByPk(labSlot.lab_pair_slot_id, { attributes: ['period_slot_id'] })
      : null;
    const requestedPair = parseInt(req.body.pairedPeriodSlotId, 10) || null;
    if (requestedPair && requestedPair !== pairedRow?.period_slot_id) {
      return next(new ErrorResponse('That period is not the paired lab hour in the timetable', 400));
    }
    if (pairedRow && pairedRow.period_slot_id !== periodSlotId) {
      targetPeriodSlotIds.push(pairedRow.period_slot_id);
    }
  }

  function sessionKey() {
    return { class_id: classId, subject_id: subjectId, attendance_date: attendanceDateStr };
  }

  // An HOD may mark any class in their own department; elsewhere they count as faculty
  let mustBeAllotted = isFacultyUser;
  if (String(userRole).toLowerCase() === 'department-admin') {
    mustBeAllotted = !isSameDepartment(req.user, classRow.department_id);
    if (mustBeAllotted) facultyId = markedBy;
  }

  // During internal exams any staff member may mark a class, following that day's timetable
  const examDuty = mustBeAllotted && await inExamPeriod(classId, attendanceDateStr);
  if (examDuty) {
    facultyId = markedBy;
    for (const targetPeriodId of targetPeriodSlotIds) {
      const [hour] = await hoursOf(attendanceDateStr, 'c.id = :classId AND s.id = :subjectId AND tms.period_slot_id = :periodId',
        { classId, subjectId, periodId: targetPeriodId });
      if (!hour) return next(new ErrorResponse("That subject is not in the day's timetable for this hour", 403));
    }
    const others = await StudentAttendance.findOne({
      where: { ...sessionKey(), period_slot_id: { [Op.in]: targetPeriodSlotIds }, marked_by: { [Op.ne]: markedBy }, approval_status: { [Op.ne]: 'draft' } },
      attributes: ['id'],
    });
    if (others) return next(new ErrorResponse('Another staff member has already entered this hour', 409));
  }

  if (mustBeAllotted && !examDuty) {
    for (const targetPeriodId of targetPeriodSlotIds) {
      // Check if an active overlay assigns this slot to this faculty or away from this faculty
      const overlay = await TimetableOverlay.findOne({
        where: {
          [Op.and]: [
            TimetableOverlay.sequelize.where(
              TimetableOverlay.sequelize.fn('DATE', TimetableOverlay.sequelize.col('TimetableOverlay.overlay_date')),
              attendanceDateStr
            ),
          ],
          period_slot_id: targetPeriodId,
          class_id: classId,
          status: 'active',
        },
        raw: true,
      });

      let authorizedForHour = false;
      if (overlay) {
        authorizedForHour =
          Number(overlay.substitute_faculty_id) === Number(facultyId) &&
          Number(overlay.substitute_subject_id || overlay.original_subject_id) === Number(subjectId);
      } else {
        const timetableSlot = await TimetableMasterSlots.findOne({
          where: {
            faculty_id: facultyId,
            subject_id: subjectId,
            period_slot_id: targetPeriodId,
            day: dayName,
          },
          include: [{
            model: TimetableMaster,
            as: 'master',
            where: { class_id: classId, status: 'active' },
            required: true,
            attributes: ['id'],
          }],
          attributes: ['id'],
        });
        authorizedForHour = Boolean(timetableSlot);
      }

      if (!authorizedForHour) {
        return next(new ErrorResponse('Faculty is not allotted to this subject, class, and hour in the timetable', 403));
      }
    }
  }

  // Every hour has a deadline for faculty (the HOD of the class's department is not bound by it)
  if (mustBeAllotted) {
    for (const targetPeriodId of targetPeriodSlotIds) {
      const blocked = await markingBlock({ date: attendanceDateStr, classId, subjectId, periodSlotId: targetPeriodId, facultyId });
      if (blocked) return next(new ErrorResponse(blocked, 403));
    }
  }

  // 8th semester: the one entry is written to every period of the day, each under that period's own subject and staff
  let periods = new Map();
  if (wholeDay) {
    periods = dayPeriods(await hoursOf(attendanceDateStr, 'c.id = :classId', { classId }), new Set([...breakPeriodIds].map(Number)));
    targetPeriodSlotIds.push(...[...periods.keys()].filter((p) => p !== periodSlotId));
    const others = mustBeAllotted && await StudentAttendance.findOne({
      where: { class_id: classId, attendance_date: attendanceDateStr, marked_by: { [Op.ne]: markedBy }, approval_status: { [Op.ne]: 'draft' } },
      attributes: ['id'],
    });
    if (others) return next(new ErrorResponse("Today's attendance for this class has already been taken. Ask the HOD to correct it.", 409));
  }

  // A lab hour is shared between batches, so only the submitted students' rows are touched
  const sessionRows = wholeDay ? { class_id: classId, attendance_date: attendanceDateStr } : {
    class_id: classId,
    subject_id: subjectId,
    attendance_date: attendanceDateStr,
    ...(isLabSession && labGroup ? { student_id: { [Op.in]: studentIds } } : {}),
  };

  if (isFacultyUser) {
    // Prevent overwriting already HOD-approved attendance directly
    const alreadyApproved = await StudentAttendance.findOne({
      where: { ...sessionRows, period_slot_id: { [Op.in]: targetPeriodSlotIds }, approval_status: 'approved' },
      attributes: ['id'],
    });
    if (alreadyApproved) {
      return next(new ErrorResponse('Attendance for this hour is already approved by HOD. Submit a correction request instead.', 403));
    }
  }

  const requestedApprovalStatus = ['draft', 'submitted'].includes(req.body.approvalStatus)
    ? req.body.approvalStatus
    : (isFacultyUser ? 'submitted' : 'approved');

  // Extract coverage tracking fields
  const coverageStatus = req.body.coverageStatus || null; // 'completed' or 'deviation'
  const periodsCovered = req.body.periodsCovered ? parseInt(req.body.periodsCovered, 10) : 0;
  const deviationReason = req.body.deviationReason || null;
  const additionalNotes = req.body.additionalNotes || null;

  // If lesson_plan_id is provided, update coverage and period_topic_log
  if (lessonPlanId) {
    try {
      // Fetch current lesson plan to calculate periods
      const currentLesson = await CourseLessonPlan.findByPk(lessonPlanId, {
        attributes: ['id', 'periods_taken', 'periods_required', 'unit_number', 'topic']
      });

      if (currentLesson && coverageStatus) {
        // Saving the same hour again must not count its periods a second time
        const db = PeriodTopicLog.sequelize;
        const logKey = {
          // the column holds a datetime, so compare the calendar day
          [Op.and]: [db.where(db.fn('DATE', db.col('attendance_date')), attendanceDateStr)],
          period_slot_id: periodSlotId,
          faculty_id: facultyId,
          class_id: classId,
          subject_id: subjectId,
        };
        const earlier = await PeriodTopicLog.findOne({ where: logKey });
        const counted = Boolean(earlier) && !earlier.is_deviation;
        const sameLessonCounted = counted && earlier.lesson_plan_id === lessonPlanId;

        // The hour moved to another topic (or became a deviation): give the periods back
        if (counted && earlier.lesson_plan_id && (!sameLessonCounted || coverageStatus === 'deviation')) {
          const previous = await CourseLessonPlan.findByPk(earlier.lesson_plan_id, { attributes: ['id', 'periods_taken', 'periods_required'] });
          if (previous) {
            const taken = Math.max(0, previous.periods_taken - (periodsCovered || 1));
            await CourseLessonPlan.update(
              { periods_taken: taken, is_completed: taken >= previous.periods_required },
              { where: { id: previous.id } }
            );
            if (previous.id === lessonPlanId) currentLesson.periods_taken = taken;
          }
        }
        const updateData = {
          coverage_status: coverageStatus,
          coverage_date: new Date(),
          additional_notes: additionalNotes,
        };

        if (coverageStatus === 'completed' && !sameLessonCounted) {
          // Mark as completed: increment periods_taken, set is_completed if full
          const newPeriodsTaken = currentLesson.periods_taken + periodsCovered;
          updateData.periods_taken = newPeriodsTaken;
          updateData.completed_date = new Date();

          // Set is_completed if total periods >= periods_required
          if (newPeriodsTaken >= currentLesson.periods_required) {
            updateData.is_completed = true;
          }
        } else if (coverageStatus === 'deviation') {
          // Deviation: don't update periods_taken, just store the reason
          updateData.deviation_reason = deviationReason;
        }

        await CourseLessonPlan.update(
          updateData,
          { where: { id: lessonPlanId } }
        );

        // Create period_topic_log entry with lesson details
        const isDeviation = coverageStatus === 'deviation' ? 1 : 0;
        await PeriodTopicLog.upsert({
          attendance_date: attendanceDateStr,
          period_slot_id: periodSlotId,
          faculty_id: facultyId,
          class_id: classId,
          subject_id: subjectId,
          lesson_plan_id: lessonPlanId,
          unit_number: currentLesson.unit_number,
          topic_summary: currentLesson.topic,
          periods_covered: periodsCovered > 0 ? periodsCovered : 1,
          is_deviation: isDeviation,
          deviation_note: deviationReason,
          master_slot_id: masterSlotId,
        });
      }
    } catch (err) {
      console.error('Coverage tracking error:', err);
      // Don't fail the entire request if coverage tracking fails
    }
  }

  const results = [];
  for (const targetPeriodId of targetPeriodSlotIds) {
    const targetPeriodNum = periodById.get(targetPeriodId)?.period_number || targetPeriodId;
    const other = targetPeriodId === periodSlotId ? null : periods.get(targetPeriodId);

    // 1. Clean up any existing attendance for this specific session first
    await StudentAttendance.destroy({
      where: { ...sessionRows, period_slot_id: targetPeriodId }
    });

    // 2. Upsert each student's attendance record
    for (const student of students) {
      const studentId = parseInt(student.studentId ?? student.student ?? student.id, 10);
      if (!studentId) {
        console.error('[markAttendance] Skipping invalid student id', { student });
        continue;
      }

      const status = normalizeAttendanceStatus(student.status);

      const payload = {
        student_id: studentId,
        class_id: classId,
        subject_id: other?.subjectId ?? subjectId,
        faculty_id: other?.facultyId ?? facultyId,
        master_slot_id: other ? other.masterSlotId : masterSlotId,
        attendance_date: attendanceDateStr,
        period_slot_id: targetPeriodId,
        period_number: targetPeriodNum,
        academic_year: academicYear,
        semester,
        status,
        is_lab_session: other ? 0 : isLabSession,
        lab_group: labGroup,
        session_type: sessionType,
        marked_by: markedBy,
        marked_at: new Date(),
        remarks: student.remarks || null,
        lesson_plan_id: lessonPlanId,
        approval_status: requestedApprovalStatus,
        approved_by: requestedApprovalStatus === 'approved' ? markedBy : null,
        approved_at: requestedApprovalStatus === 'approved' ? new Date() : null,
      };

      try {
        await StudentAttendance.upsert(payload);
        if (targetPeriodId === periodSlotId) {
          results.push({ studentId, status, created: true });
        }
      } catch (err) {
        console.error('[markAttendance] Failed to upsert student attendance', {
          studentId,
          classId,
          subjectId,
          periodSlotId: targetPeriodId,
          attendanceDate: attendanceDateStr,
          payload,
          error: err.message || err,
        });
        return next(new ErrorResponse('Failed to save attendance for student records', 500));
      }
    }
  }

  res.status(201).json({
    success: true,
    message: wholeDay
      ? `Attendance saved for the whole day (${targetPeriodSlotIds.length} periods)`
      : targetPeriodSlotIds.length > 1
      ? `Attendance saved for consecutive lab periods (${targetPeriodSlotIds.length} hours)`
      : 'Attendance saved',
    data: {
      attendanceDate: attendanceDateStr,
      classId,
      subjectId,
      period: periodSlotId,
      pairedPeriods: targetPeriodSlotIds,
      approvalStatus: requestedApprovalStatus,
      records: results
    }
  });
});






// @desc      Mark faculty attendance
// @route     POST /api/v1/attendance/faculty
// @access    Private/Admin
export const markFacultyAttendance = asyncHandler(async (req, res, next) => {
  const staffId = Number(req.body.faculty ?? req.body.facultyId);
  const workDate = parseDateOnly(req.body.date);
  const statuses = ['Present', 'Absent', 'Late', 'Half-Day', 'On-Leave', 'On-Duty'];
  const status = statuses.find((s) => s.toLowerCase() === String(req.body.status ?? '').toLowerCase());

  if (!Number.isInteger(staffId) || !workDate || !status) {
    return next(new ErrorResponse(`faculty, a valid date and a status (${statuses.join(', ')}) are required`, 400));
  }
  if (workDate > todayLocal()) {
    return next(new ErrorResponse('Attendance cannot be marked for a future date', 400));
  }
  const staff = await Faculty.findByPk(staffId, { attributes: ['faculty_id', 'department_id'] });
  if (!staff) return next(new ErrorResponse('Faculty not found', 404));

  const payload = {
    staff_id: staffId,
    department_id: staff.department_id,
    work_date: workDate,
    attendance_status: status,
    check_in_time: req.body.checkIn || null,
    check_out_time: req.body.checkOut || null,
  };
  const existing = await FacultyAttendance.findOne({ where: { staff_id: staffId, work_date: workDate } });
  const attendance = existing ? await existing.update(payload) : await FacultyAttendance.create(payload);

  res.status(existing ? 200 : 201).json({ success: true, data: attendance });
});

// @desc      Get faculty attendance
// @route     GET /api/v1/attendance/faculty/:facultyId
// @access    Private
export const getFacultyAttendance = asyncHandler(async (req, res, next) => {
  const staffId = Number(req.params.facultyId);
  if (!Number.isInteger(staffId)) return next(new ErrorResponse('Invalid faculty id', 400));
  if (req.user.role === 'faculty' && staffId !== req.user.faculty_id) {
    return next(new ErrorResponse('You can only view your own attendance', 403));
  }

  const where = { staff_id: staffId };
  const from = parseDateOnly(req.query.startDate);
  const to = parseDateOnly(req.query.endDate);
  if (from && to) where.work_date = { [Op.between]: [from, to] };

  const attendance = await FacultyAttendance.findAll({ where, order: [['work_date', 'DESC']] });

  const count = (value) => attendance.filter((a) => a.attendance_status === value).length;
  const totalDays = attendance.length;
  const present = count('Present');

  res.status(200).json({
    success: true,
    data: {
      attendance,
      summary: {
        totalDays,
        present,
        absent: count('Absent'),
        halfDay: count('Half-Day'),
        onLeave: count('On-Leave'),
        percentage: totalDays > 0 ? ((present / totalDays) * 100).toFixed(2) : 0
      }
    }
  });
});


/**
 * Get Faculty's Timetable Slots for a given date
 * Returns subjects and periods from timetable_master and timetable_master_slots
 */
export const getFacultyTimetableSlots = asyncHandler(async (req, res, next) => {
  const { date } = req.params;
  const facultyId = req.user.faculty_id || req.user.facultyId || req.user.id;

  if (!date) {
    return res.status(400).json({ success: false, error: 'Date parameter is required' });
  }

  try {
    const dateStr = new Date(date).toISOString().slice(0, 10);
    const dateObj = new Date(`${dateStr}T00:00:00`);
    const dayOfWeek = dateObj.getDay();
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayName = dayNames[dayOfWeek];

    // Fetch regular timetable slots + active overlays on this date in parallel
    const [timetableSlots, activeOverlays] = await Promise.all([
      TimetableMasterSlots.findAll({
        where: { faculty_id: facultyId, day: dayName },
        include: [
          {
            model: TimetableMaster,
            as: 'master',
            where: { status: 'active', effective_from: { [Op.lte]: dateStr } },
            required: true,
            include: [
              { model: ClassModel, as: 'class', attributes: ['id', 'name', 'section'] }
            ]
          },
          { model: Subject, as: 'subject', attributes: ['id', 'subject_code', 'subject_name', 'is_laboratory'] },
          {
            model: PeriodSlot,
            as: 'period',
            attributes: ['id', 'period_label', 'start_time', 'end_time', 'slot_type'],
            required: false
          },
        ],
        attributes: ['id', 'day', 'subject_id', 'period_slot_id', 'faculty_id', 'start_time', 'end_time', 'master_id', 'session_type', 'is_lab_session', 'lab_group', 'lab_pair_slot_id'],
        raw: false,
      }),
      TimetableOverlay.findAll({
        where: {
          [Op.and]: [
            TimetableOverlay.sequelize.where(
              TimetableOverlay.sequelize.fn('DATE', TimetableOverlay.sequelize.col('TimetableOverlay.overlay_date')),
              dateStr
            ),
          ],
          status: 'active',
        },
        include: [
          {
            model: TimetableMaster,
            as: 'master',
            where: { status: 'active' },
            required: true,
            include: [{ model: ClassModel, as: 'class', attributes: ['id', 'name', 'section'] }]
          },
          { model: Subject, as: 'substitute_subject', attributes: ['id', 'subject_code', 'subject_name', 'is_laboratory'], required: false },
          { model: Subject, as: 'original_subject', attributes: ['id', 'subject_code', 'subject_name', 'is_laboratory'], required: false },
        ],
        raw: false,
      })
    ]);

    // Slots taken over from this faculty by another substitute on this date
    const replacedKeys = new Set(
      activeOverlays
        .filter(ov => Number(ov.original_faculty_id) === Number(facultyId) && Number(ov.substitute_faculty_id) !== Number(facultyId))
        .map(ov => `${ov.master_id}_${ov.period_slot_id}`)
    );

    // Fetch dynamic slot timing overrides across active masters
    const activeMasterIds = [...new Set([
      ...timetableSlots.map(s => s.master_id),
      ...activeOverlays.map(ov => ov.master_id)
    ].filter(Boolean))];
    const masterPeriodTimingMap = new Map();
    if (activeMasterIds.length > 0) {
      const timingOverrides = await TimetableMasterSlots.findAll({
        where: {
          master_id: { [Op.in]: activeMasterIds },
          start_time: { [Op.ne]: null },
          end_time: { [Op.ne]: null }
        },
        attributes: ['master_id', 'period_slot_id', 'start_time', 'end_time'],
        raw: true
      });
      timingOverrides.forEach(to => {
        const key = `${to.master_id}_${to.period_slot_id}`;
        if (!masterPeriodTimingMap.has(key)) {
          masterPeriodTimingMap.set(key, { start_time: to.start_time, end_time: to.end_time });
        }
      });
    }

    // Lookup paired lab slot periods
    const pairSlotIds = [...new Set(timetableSlots.map(s => s.lab_pair_slot_id).filter(Boolean))];
    const pairSlotMap = new Map();
    if (pairSlotIds.length > 0) {
      const pairedRows = await TimetableMasterSlots.findAll({
        where: { id: { [Op.in]: pairSlotIds } },
        include: [{ model: PeriodSlot, as: 'period', attributes: ['id', 'period_label'] }],
        attributes: ['id', 'period_slot_id'],
        raw: false
      });
      pairedRows.forEach(pr => pairSlotMap.set(pr.id, { periodId: pr.period_slot_id, periodLabel: pr.period?.period_label || '' }));
    }

    const hours = await hourNames();
    const periodMetaMap = new Map(
      (await PeriodSlot.findAll({ attributes: ['id', 'period_label', 'start_time', 'end_time'], raw: true })).map(p => [p.id, p])
    );

    const uniqueSlots = {};
    const classStudents = {};

    timetableSlots.forEach(slot => {
      const hasSubject = !!slot.subject?.id;
      const isPureBreak = slot.session_type === 'break' && !hasSubject;
      if (!hasSubject || isPureBreak) return;
      if (replacedKeys.has(`${slot.master_id}_${slot.period_slot_id}`)) return;

      const key = `master_${slot.id}`;
      if (!uniqueSlots[key] && slot.master && slot.master.class && slot.period) {
        const classId = slot.master.class_id;
        const timingOverride = masterPeriodTimingMap.get(`${slot.master_id}_${slot.period_slot_id}`);
        const startTime = periodStart(slot.master.semester, slot.period_slot_id, slot.period?.start_time);
        const endTime = periodEnd(slot.master.semester, slot.period_slot_id, slot.period?.end_time);
        const pairInfo = slot.lab_pair_slot_id ? pairSlotMap.get(slot.lab_pair_slot_id) : null;

        uniqueSlots[key] = {
          slotId: slot.id,
          masterSlotId: slot.id,
          classSectionId: classId,
          className: slot.master.class?.name || '',
          classSection: slot.master.class?.section || '',
          academicYear: slot.master.academic_year,
          semester: slot.master.semester,
          batch: slot.master.batch,
          facultyId: facultyId,
          subjectId: slot.subject?.id,
          subjectCode: slot.subject?.subject_code,
          subjectName: slot.subject?.subject_name,
          sessionType: slot.session_type,
          isLabSession: Boolean(slot.is_lab_session || slot.subject?.is_laboratory),
          labGroup: isWholeDay(slot.master.semester) ? null : slot.lab_group || null,
          labPairSlotId: slot.lab_pair_slot_id || null,
          pairedPeriodId: pairInfo?.periodId || null,
          pairedPeriodLabel: pairInfo ? hours.ofMaster(slot.master_id, pairInfo.periodId) : null,
          periodId: slot.period?.id,
          periodLabel: hours.ofMaster(slot.master_id, slot.period_slot_id),
          startTime,
          endTime,
          dayOfWeek: slot.day,
          isAlteration: false,
        };

        if (!classStudents[classId]) classStudents[classId] = null;
      }
    });

    // Include approved TimetableOverlay slots assigned TO this faculty as substitute
    for (const ov of activeOverlays) {
      if (Number(ov.substitute_faculty_id) !== Number(facultyId)) continue;
      const sub = ov.substitute_subject || ov.original_subject;
      const periodMeta = periodMetaMap.get(ov.period_slot_id);
      if (!sub || !ov.master?.class || !periodMeta) continue;
      const classId = ov.master.class_id;
      const key = `overlay_${ov.id}`;
      const timingOverride = masterPeriodTimingMap.get(`${ov.master_id}_${ov.period_slot_id}`);

      uniqueSlots[key] = {
        slotId: `ov_${ov.id}`,
        masterSlotId: null,
        overlayId: ov.id,
        classSectionId: classId,
        className: ov.master.class?.name || '',
        classSection: ov.master.class?.section || '',
        academicYear: ov.master.academic_year,
        semester: ov.master.semester,
        batch: ov.master.batch,
        facultyId: facultyId,
        subjectId: sub.id,
        subjectCode: sub.subject_code,
        subjectName: sub.subject_name,
        sessionType: sub.is_laboratory ? 'lab' : 'theory',
        isLabSession: Boolean(sub.is_laboratory),
        labGroup: null,
        periodId: periodMeta.id,
        periodLabel: hours.ofMaster(ov.master_id, ov.period_slot_id),
        startTime: periodStart(ov.master.semester, ov.period_slot_id, periodMeta.start_time),
        endTime: periodEnd(ov.master.semester, ov.period_slot_id, periodMeta.end_time),
        dayOfWeek: dayName,
        isAlteration: true,
        alterationReason: ov.reason,
      };
      if (!classStudents[classId]) classStudents[classId] = null;
    }

    // Fetch students (including lab_group) for each unique class section
    for (const classStrId of Object.keys(classStudents)) {
      const classId = parseInt(classStrId);
      if (isNaN(classId)) {
        classStudents[classStrId] = [];
        continue;
      }

      const students = await Student.findAll({
        where: { classId: classId, status: 'active' },
        attributes: ['id', 'studentId', 'firstName', 'lastName', 'rollNumber', 'photo', 'lab_group'],
        order: [['rollNumber', 'ASC']],
        raw: true,
      });
      classStudents[classStrId] = students;
    }

    res.status(200).json({
      success: true,
      date: dateStr,
      dayOfWeek: dayName,
      data: {
        slots: Object.values(uniqueSlots),
        studentsByClass: classStudents,
      }
    });
  } catch (error) {
    console.error('[getFacultyTimetableSlots] Error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch timetable slots' });
  }
});

/**
 * Get Department Admin's Classes/Slots for a given date
 * Fetches all classes with subjects and periods from timetable
 */
export const getDepartmentAdminClassSlots = asyncHandler(async (req, res, next) => {
  const { date } = req.params;
  const departmentId = req.user.departmentId || req.user.department_id || (typeof req.user.department === 'object' ? req.user.department?.id : null);

  if (!date) {
    return res.status(400).json({ success: false, error: 'Date parameter is required' });
  }

  if (!departmentId) {
    return res.status(400).json({ success: false, error: 'Department ID not found in token' });
  }

  const { TimetableMaster, TimetableMasterSlots, PeriodSlot, Subject, Class: ClassModel, Student } = models;

  try {
    // Get day of week name from date
    const dateObj = new Date(date);
    const dayOfWeek = dateObj.getDay();
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayName = dayNames[dayOfWeek];

    // Fetch all active timetable assignments for department's classes on this day
    const timetableMasters = await TimetableMaster.findAll({
      where: { department_id: departmentId, status: 'active', effective_from: { [Op.lte]: new Date(date).toISOString().slice(0, 10) } },
      include: [
        {
          model: TimetableMasterSlots,
          as: 'slots',
          where: { day: dayName },
          required: true,
          include: [
            { model: Subject, as: 'subject', attributes: ['id', 'subject_code', 'subject_name'] },
            {
              model: PeriodSlot,
              as: 'period',
              attributes: ['id', 'period_label', 'start_time', 'end_time', 'slot_type'],
              required: false
            },
          ],
          attributes: ['id', 'day', 'subject_id', 'period_slot_id', 'faculty_id', 'start_time', 'end_time', 'master_id', 'session_type'],
        },
        { model: ClassModel, as: 'class', attributes: ['id', 'name', 'section'] },
      ],
      attributes: ['id', 'class_id', 'academic_year'],
      raw: false,
    });

    // Fetch dynamic slot timing overrides across active masters
    const activeMasterIds = timetableMasters.map(m => m.id);
    const masterPeriodTimingMap = new Map();
    if (activeMasterIds.length > 0) {
      const timingOverrides = await TimetableMasterSlots.findAll({
        where: {
          master_id: { [Op.in]: activeMasterIds },
          start_time: { [Op.ne]: null },
          end_time: { [Op.ne]: null }
        },
        attributes: ['master_id', 'period_slot_id', 'start_time', 'end_time'],
        raw: true
      });
      timingOverrides.forEach(to => {
        const key = `${to.master_id}_${to.period_slot_id}`;
        if (!masterPeriodTimingMap.has(key)) {
          masterPeriodTimingMap.set(key, { start_time: to.start_time, end_time: to.end_time });
        }
      });
    }

    // Format response ensuring class-specific period slot keys are preserved
    const hours = await hourNames();
    const uniqueSlots = {};
    timetableMasters.forEach(master => {
      master.slots.forEach(slot => {
        // Include any slot that has a subject assigned to it (not an unassigned break)
        const hasSubject = !!slot.subject?.id;
        const isPureBreak = slot.session_type === 'break' && !hasSubject;

        if (!hasSubject || isPureBreak) return;

        const key = `${master.class_id}_${slot.period_slot_id}_${slot.id}`;
        if (!uniqueSlots[key]) {
          const timingOverride = masterPeriodTimingMap.get(`${master.id}_${slot.period_slot_id}`);
          const startTime = periodStart(master.semester, slot.period_slot_id, slot.period?.start_time);
          const endTime = periodEnd(master.semester, slot.period_slot_id, slot.period?.end_time);

          uniqueSlots[key] = {
            slotId: slot.id,
            masterSlotId: slot.id,
            classSectionId: master.class_id,
            className: master.class?.name || '',
            classSection: master.class?.section || '',
            academicYear: master.academic_year,
            facultyId: slot.faculty_id,
            subjectId: slot.subject?.id,
            subjectCode: slot.subject?.subject_code,
            subjectName: slot.subject?.subject_name,
            periodId: slot.period?.id,
            periodLabel: hours.ofMaster(master.id, slot.period_slot_id),
            startTime,
            endTime,
            dayOfWeek: slot.day,
          };
        }
      });
    });

    // Fetch all department classes using correct column department_id
    const deptClasses = await ClassModel.findAll({
      where: { department_id: departmentId },
      attributes: ['id', 'name', 'section'],
      order: [['name', 'ASC'], ['section', 'ASC']],
      raw: true
    });

    const classStudents = {};
    const allClassIds = [...new Set([
      ...deptClasses.map(c => c.id),
      ...Object.values(uniqueSlots).map(s => s.classSectionId)
    ])];

    for (const classId of allClassIds) {
      if (!classId || isNaN(parseInt(classId))) {
        classStudents[classId] = [];
        continue;
      }

      const students = await Student.findAll({
        where: { classId: parseInt(classId, 10) },
        attributes: ['id', 'studentId', 'firstName', 'lastName', 'rollNumber', 'photo'],
        order: [['rollNumber', 'ASC']],
        raw: true,
      });
      classStudents[classId] = students;
    }

    const classList = deptClasses.map(c => ({
      id: c.id,
      name: c.name,
      section: c.section
    }));

    res.status(200).json({
      success: true,
      date,
      dayOfWeek: dayName,
      data: {
        slots: Object.values(uniqueSlots),
        classList: classList,
        studentsByClass: classStudents,
      }
    });
  } catch (error) {
    console.error('[getDepartmentAdminClassSlots] Error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch class slots' });
  }
});
