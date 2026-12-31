import { splitBatches } from '../../utils/batchSplit.js';
import { startedSql } from '../../utils/attendanceStart.js';
import { sqlTime } from '../../utils/periodTimes.js';
import { hourNames } from '../../utils/hourLabels.js';
import { todayLocal, parseDateOnly, weekdayOf } from '../../utils/dates.js';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models, sequelize } from '../../models/index.js';
import { Op } from 'sequelize';
import { canAccessClass, isSameDepartment } from '../../utils/attendanceAccess.js';
import { seesPast, currentSql, limit, correctionSql } from '../../utils/pastRecords.js';
import { assertSessionUnlocked } from '../../utils/recordLock.js';
import { InternalExamCycle, periodOf } from '../../utils/internalExams.js';
import { ATTENDED as PRESENT_STATUSES, medicalStudents, minimumFor, eligibilityOf } from '../../utils/attendanceRules.js';

const {
  Student,
  StudentAttendance,
  Class: ClassModel,
  Subject,
  Faculty,
  FacultySubjectAssignment,
  ClassIncharge,
  TimetableMaster,
  TimetableMasterSlots,
  TimetableOverlay,
  PeriodSlot,
  AttendanceCorrectionRequest,
  PushNotification,
} = models;


// ==================== 1. LAB BATCH ALLOCATION ====================

const inchargeOf = async (user, classId) => Boolean(user.faculty_id
  && await models.TimetableMaster.count({ where: { class_id: classId, timetable_incharge_id: user.faculty_id } }));

export const getClassLabBatches = asyncHandler(async (req, res, next) => {
  const classId = parseInt(req.params.classId, 10);
  if (!classId) return next(new ErrorResponse('Valid classId is required', 400));

  const classRow = await ClassModel.findByPk(classId, { attributes: ['id', 'department_id'], raw: true });
  if (!classRow) return next(new ErrorResponse('Class not found', 404));
  if (!(await canAccessClass(req.user, classRow)) && !(await inchargeOf(req.user, classRow.id))) {
    return next(new ErrorResponse('You do not have access to this class', 403));
  }

  const students = await Student.findAll({
    where: { classId, status: 'active' },
    attributes: ['id', 'studentId', 'rollNumber', 'firstName', 'lastName', 'lab_group'],
    order: [['rollNumber', 'ASC']],
    raw: true,
  });

  res.status(200).json({ success: true, count: students.length, data: students });
});

export const updateClassLabBatches = asyncHandler(async (req, res, next) => {
  const { classId, allocations, autoSplit } = req.body;
  const parsedClassId = parseInt(classId, 10);
  if (!parsedClassId) return next(new ErrorResponse('classId is required', 400));

  const classRow = await ClassModel.findByPk(parsedClassId, { attributes: ['id', 'department_id'], raw: true });
  if (!classRow) return next(new ErrorResponse('Class not found', 404));
  if (!(await canAccessClass(req.user, classRow)) && !(await inchargeOf(req.user, classRow.id))) {
    return next(new ErrorResponse('You do not have access to this class', 403));
  }

  if (autoSplit) {
    const students = await Student.findAll({
      where: { classId: parsedClassId, status: 'active' },
      attributes: ['id'],
      order: [['rollNumber', 'ASC']],
      raw: true,
    });
    const half = Math.ceil(students.length / 2);
    for (let i = 0; i < students.length; i++) {
      await Student.update({ lab_group: i < half ? 'A' : 'B' }, { where: { id: students[i].id } });
    }
    const updated = await Student.findAll({
      where: { classId: parsedClassId, status: 'active' },
      attributes: ['id', 'studentId', 'rollNumber', 'firstName', 'lastName', 'lab_group'],
      order: [['rollNumber', 'ASC']],
      raw: true,
    });
    return res.status(200).json({ success: true, message: 'Students auto-split into Batch A & B', data: updated });
  }

  if (req.body.batchA !== undefined || req.body.batchB !== undefined) {
    const students = await Student.findAll({ where: { classId: parsedClassId, status: 'active' }, attributes: ['id', 'studentId', 'rollNumber'], raw: true });
    const split = splitBatches(req.body.batchA, req.body.batchB, students);
    if (split.error) return next(new ErrorResponse(split.error, 400));
    await sequelize.transaction(async (transaction) => {
      await Student.update({ lab_group: 'A' }, { where: { id: split.a }, transaction });
      await Student.update({ lab_group: 'B' }, { where: { id: split.b }, transaction });
    });
    return res.status(200).json({ success: true, message: `Saved. Batch 1: ${split.a.length} students, Batch 2: ${split.b.length} students.` });
  }

  if (!Array.isArray(allocations) || allocations.length === 0) {
    return next(new ErrorResponse('allocations array or autoSplit=true is required', 400));
  }

  for (const item of allocations) {
    const sid = parseInt(item.studentId ?? item.id, 10);
    if (!sid) continue;
    const grp = ['A', 'B', 'C', 'D'].includes(String(item.lab_group || '').toUpperCase())
      ? String(item.lab_group).toUpperCase()
      : null;
    await Student.update({ lab_group: grp }, { where: { id: sid, classId: parsedClassId } });
  }

  const updated = await Student.findAll({
    where: { classId: parsedClassId, status: 'active' },
    attributes: ['id', 'studentId', 'rollNumber', 'firstName', 'lastName', 'lab_group'],
    order: [['rollNumber', 'ASC']],
    raw: true,
  });

  res.status(200).json({ success: true, message: 'Lab batch allocations saved', data: updated });
});

// ==================== 2. CORRECTION & APPROVAL WORKFLOWS ====================

export const submitCorrectionRequest = asyncHandler(async (req, res, next) => {
  const facultyId = req.user.faculty_id || req.user.facultyId || req.user.id;
  const { classId, subjectId, attendanceDate, periodSlotId, reason, proposedChanges } = req.body;

  if (!classId || !subjectId || !attendanceDate || !periodSlotId || !reason?.trim() || !Array.isArray(proposedChanges) || !proposedChanges.length) {
    return next(new ErrorResponse('classId, subjectId, attendanceDate, periodSlotId, reason, and proposedChanges are required', 400));
  }

  const classRow = await ClassModel.findByPk(classId, { attributes: ['id', 'department_id', 'name'], raw: true });
  if (!classRow) return next(new ErrorResponse('Class not found', 404));

  const dateStr = new Date(attendanceDate).toISOString().slice(0, 10);

  const session = {
    class_id: parseInt(classId, 10),
    subject_id: parseInt(subjectId, 10),
    attendance_date: dateStr,
    period_slot_id: parseInt(periodSlotId, 10),
  };
  const isHod = req.user.role === 'department-admin' && isSameDepartment(req.user, classRow.department_id);
  const ownRecord = isHod ? null : await StudentAttendance.findOne({
    where: { ...session, [Op.or]: [{ faculty_id: facultyId }, { marked_by: facultyId }] },
    attributes: ['id'],
  });
  if (!isHod && !ownRecord) {
    return next(new ErrorResponse('You can only request corrections for attendance you marked', 403));
  }

  await assertSessionUnlocked({
    class_id: parseInt(classId, 10), subject_id: parseInt(subjectId, 10),
    attendance_date: dateStr, period_slot_id: parseInt(periodSlotId, 10),
  });

  const request = await AttendanceCorrectionRequest.create({
    department_id: classRow.department_id || req.user.department_id || 1,
    class_id: parseInt(classId, 10),
    subject_id: parseInt(subjectId, 10),
    faculty_id: facultyId,
    attendance_date: dateStr,
    period_slot_id: parseInt(periodSlotId, 10),
    reason: reason.trim(),
    proposed_changes: proposedChanges,
    status: 'pending',
  });

  await StudentAttendance.update(
    { approval_status: 'correction_requested' },
    {
      where: {
        class_id: parseInt(classId, 10),
        subject_id: parseInt(subjectId, 10),
        attendance_date: dateStr,
        period_slot_id: parseInt(periodSlotId, 10),
      },
    }
  );

  // Notify department HOD
  const hod = await Faculty.findOne({
    where: { department_id: classRow.department_id, role_id: 7, status: 'active' },
    attributes: ['faculty_id'],
    raw: true,
  });
  await PushNotification.create({
    recipient_type: 'department-admin',
    recipient_id: hod?.faculty_id || null,
    department_id: classRow.department_id,
    category: 'attendance_correction',
    title: 'Attendance Correction Request',
    message: `${req.user.Name || req.user.name || 'Faculty'} requested an attendance correction for ${classRow.name} (${dateStr}, Period ${(await hourNames()).ofClass(classRow.id, periodSlotId)}): ${reason.trim()}`,
    action_url: '/admin/department-admin/attendance',
    reference_id: request.id,
  });

  res.status(201).json({ success: true, message: 'Correction request submitted to HOD', data: request });
});

export const getCorrectionRequests = asyncHandler(async (req, res, next) => {
  const userRole = String(typeof req.user.role === 'object' ? req.user.role.role_name : req.user.role).toLowerCase();
  const facultyId = req.user.faculty_id || req.user.facultyId || req.user.id;
  const where = {};

  if (req.query.status && req.query.status !== 'all') {
    where.status = req.query.status;
  }

  if (userRole === 'department-admin') {
    where.department_id = req.user.department_id || req.user.departmentId;
  } else {
    where.faculty_id = facultyId;
  }

  const rows = await AttendanceCorrectionRequest.findAll({
    where: limit(req.user, where, correctionSql(`\`${AttendanceCorrectionRequest.name}\``)),
    include: [
      { model: ClassModel, as: 'class', attributes: ['id', 'name', 'section'] },
      { model: Subject, as: 'subject', attributes: ['id', 'subject_code', 'subject_name'] },
      { model: Faculty, as: 'faculty', attributes: ['faculty_id', 'Name', 'faculty_college_code'] },
    ],
    order: [['createdAt', 'DESC']],
  });

  const hours = await hourNames();
  const data = rows.map((r) => ({ ...r.toJSON(), periodLabel: hours.ofClass(r.class_id, r.period_slot_id) }));
  res.status(200).json({ success: true, count: data.length, data });
});

export const reviewCorrectionRequest = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { action, remarks } = req.body;
  const hodId = req.user.faculty_id || req.user.id;

  if (!['approve', 'reject'].includes(action)) {
    return next(new ErrorResponse("action must be 'approve' or 'reject'", 400));
  }

  const request = await AttendanceCorrectionRequest.findByPk(id);
  if (!request) return next(new ErrorResponse('Correction request not found', 404));
  if (!isSameDepartment(req.user, request.department_id)) {
    return next(new ErrorResponse('This correction request belongs to another department', 403));
  }
  if (request.status !== 'pending') {
    return next(new ErrorResponse('Correction request has already been reviewed', 400));
  }

  await assertSessionUnlocked({
    class_id: request.class_id, subject_id: request.subject_id,
    attendance_date: request.attendance_date, period_slot_id: request.period_slot_id,
  });

  const now = new Date();
  if (action === 'approve') {
    const changes = Array.isArray(request.proposed_changes) ? request.proposed_changes : [];
    for (const ch of changes) {
      const sid = parseInt(ch.studentId ?? ch.student_id, 10);
      const nextStatus = ch.toStatus ?? ch.to_status;
      if (!sid || !nextStatus) continue;
      await StudentAttendance.update(
        {
          status: nextStatus,
          is_modified: 1,
          modified_by: hodId,
          modified_at: now,
          approval_status: 'approved',
          approved_by: hodId,
          approved_at: now,
          remarks: `HOD Correction Approved: ${remarks || request.reason}`,
        },
        {
          where: {
            student_id: sid,
            class_id: request.class_id,
            subject_id: request.subject_id,
            attendance_date: request.attendance_date,
            period_slot_id: request.period_slot_id,
          },
        }
      );
    }
    // Mark remaining rows in session as approved too
    await StudentAttendance.update(
      { approval_status: 'approved', approved_by: hodId, approved_at: now },
      {
        where: {
          class_id: request.class_id,
          subject_id: request.subject_id,
          attendance_date: request.attendance_date,
          period_slot_id: request.period_slot_id,
        },
      }
    );
  } else {
    await StudentAttendance.update(
      { approval_status: 'submitted' },
      {
        where: {
          class_id: request.class_id,
          subject_id: request.subject_id,
          attendance_date: request.attendance_date,
          period_slot_id: request.period_slot_id,
          approval_status: 'correction_requested',
        },
      }
    );
  }

  await request.update({
    status: action === 'approve' ? 'approved' : 'rejected',
    reviewed_by: hodId,
    reviewed_at: now,
    review_remarks: remarks || null,
  });

  await PushNotification.create({
    recipient_type: 'faculty',
    recipient_id: request.faculty_id,
    department_id: request.department_id,
    category: 'attendance_approval',
    title: `Attendance Correction ${action === 'approve' ? 'Approved' : 'Rejected'}`,
    message: `Your correction request for ${request.attendance_date} (Period ${(await hourNames()).ofClass(request.class_id, request.period_slot_id)}) was ${action}d by HOD.${remarks ? ` Remarks: ${remarks}` : ''}`,
    action_url: '/faculty/attendance',
    reference_id: request.id,
  });

  res.status(200).json({ success: true, message: `Correction request ${action}d`, data: request });
});

export const approveAttendanceSession = asyncHandler(async (req, res, next) => {
  const hodId = req.user.faculty_id || req.user.id;
  const { classId, subjectId, attendanceDate, periodSlotId } = req.body;
  if (!classId || !subjectId || !attendanceDate || !periodSlotId) {
    return next(new ErrorResponse('classId, subjectId, attendanceDate, and periodSlotId are required', 400));
  }

  const classRow = await ClassModel.findByPk(classId, { attributes: ['id', 'department_id'], raw: true });
  if (!classRow) return next(new ErrorResponse('Class not found', 404));
  if (!isSameDepartment(req.user, classRow.department_id)) {
    return next(new ErrorResponse('You can only approve attendance for your own department', 403));
  }

  const dateStr = new Date(attendanceDate).toISOString().slice(0, 10);
  const [updatedCount] = await StudentAttendance.update(
    { approval_status: 'approved', approved_by: hodId, approved_at: new Date() },
    {
      where: {
        class_id: parseInt(classId, 10),
        subject_id: parseInt(subjectId, 10),
        attendance_date: dateStr,
        period_slot_id: parseInt(periodSlotId, 10),
      },
    }
  );

  if (!updatedCount) return next(new ErrorResponse('No attendance records found for this session', 404));

  res.status(200).json({ success: true, message: `Approved ${updatedCount} attendance record(s)` });
});

// ==================== 3. HOD DAILY ATTENDANCE & PENDING MONITOR ====================

export const getHodDailyAttendanceMonitor = asyncHandler(async (req, res, next) => {
  const departmentId = req.user.department_id || req.user.departmentId;
  if (!departmentId) return next(new ErrorResponse('Department ID not found', 400));

  const dateStr = req.query.date ? parseDateOnly(req.query.date) : todayLocal();
  if (!dateStr) return next(new ErrorResponse('A valid date (YYYY-MM-DD) is required', 400));
  const dayName = weekdayOf(dateStr);

  const scheduledRows = await sequelize.query(
    `SELECT
       tm.id AS masterId,
       c.id AS classId,
       c.name AS className,
       c.section,
       c.semester,
       tms.id AS masterSlotId,
       tms.period_slot_id AS periodSlotId,
       ps.period_label AS periodLabel,
       ps.period_number AS periodNumber,
       ${sqlTime('c.semester', 'tms.period_slot_id', 'start')} AS startTime,
       ${sqlTime('c.semester', 'tms.period_slot_id', 'end')} AS endTime,
       COALESCE(tov.substitute_subject_id, tms.subject_id) AS subjectId,
       sub.subject_code AS subjectCode,
       sub.subject_name AS subjectName,
       sub.is_laboratory AS subjectIsLab,
       tms.is_lab_session AS isLabSession,
       tms.lab_group AS labGroup,
       tms.session_type AS sessionType,
       COALESCE(tov.substitute_faculty_id, tms.faculty_id) AS facultyId,
       f.Name AS facultyName,
       CASE WHEN tov.id IS NOT NULL THEN 1 ELSE 0 END AS isAltered
     FROM timetable_master tm
     JOIN classes c ON c.id = tm.class_id AND c.status = 'active'
     JOIN timetable_master_slots tms ON tms.master_id = tm.id AND tms.day = :dayName
     JOIN period_slots ps ON ps.id = tms.period_slot_id AND ps.slot_type = 'teaching'
     LEFT JOIN timetable_overlay tov
       ON tov.master_id = tm.id AND DATE(tov.overlay_date) = :dateStr AND tov.period_slot_id = tms.period_slot_id AND tov.status = 'active'
     LEFT JOIN subjects sub ON sub.id = COALESCE(tov.substitute_subject_id, tms.subject_id)
     LEFT JOIN faculty_profiles f ON f.faculty_id = COALESCE(tov.substitute_faculty_id, tms.faculty_id)
     WHERE tm.department_id = :departmentId
       AND tm.status = 'active'
       AND ${startedSql('c.id', ':dateStr')}
       AND COALESCE(tov.substitute_subject_id, tms.subject_id) IS NOT NULL
     ORDER BY c.semester, c.name, ps.slot_order`,
    { replacements: { departmentId, dayName, dateStr }, type: sequelize.QueryTypes.SELECT }
  );

  const hours = await hourNames();
  scheduledRows.forEach((r) => { r.periodLabel = hours.ofMaster(r.masterId, r.periodSlotId); });

  // Get class strengths and today's marked attendance stats
  const classIds = [...new Set(scheduledRows.map(r => r.classId))];
  const strengthRows = classIds.length
    ? await sequelize.query(
        "SELECT classId, lab_group, COUNT(*) AS cnt FROM student_profile WHERE classId IN (:classIds) AND status = 'active' GROUP BY classId, lab_group",
        { replacements: { classIds }, type: sequelize.QueryTypes.SELECT }
      )
    : [];

  const attRows = classIds.length
    ? await sequelize.query(
        `SELECT class_id, subject_id, period_slot_id,
                COUNT(*) AS markedCount,
                SUM(status IN ('present','late','od','duty_leave')) AS presentCount,
                SUM(status = 'absent') AS absentCount,
                MAX(approval_status) AS approvalStatus
         FROM student_attendance
         WHERE attendance_date = :dateStr AND class_id IN (:classIds) AND approval_status <> 'draft'
           AND ${currentSql('student_attendance')}
         GROUP BY class_id, subject_id, period_slot_id`,
        { replacements: { dateStr, classIds }, type: sequelize.QueryTypes.SELECT }
      )
    : [];

  const attMap = new Map(attRows.map(a => [`${a.class_id}_${a.subject_id}_${a.period_slot_id}`, a]));

  const slots = scheduledRows.map(r => {
    const att = attMap.get(`${r.classId}_${r.subjectId}_${r.periodSlotId}`);
    const totalStudents = strengthRows
      .filter(s => s.classId === r.classId && (!r.labGroup || !strengthRows.some(x => x.classId === r.classId && x.lab_group) || s.lab_group === r.labGroup))
      .reduce((acc, s) => acc + Number(s.cnt), 0);

    return {
      ...r,
      isLabSession: Boolean(r.isLabSession || r.subjectIsLab),
      isAltered: Boolean(r.isAltered),
      totalStudents,
      markedCount: att ? Number(att.markedCount) : 0,
      presentCount: att ? Number(att.presentCount) : 0,
      absentCount: att ? Number(att.absentCount) : 0,
      status: att ? (att.approvalStatus || 'submitted') : 'pending',
    };
  });

  const pendingSlots = slots.filter(s => s.status === 'pending').length;
  const approvedSlots = slots.filter(s => s.status === 'approved').length;
  const markedSlots = slots.length - pendingSlots;
  const firstHourSlots = slots.filter(s => Number(s.periodNumber) === 1);
  const firstHourMarked = firstHourSlots.filter(s => s.status !== 'pending').length;

  res.status(200).json({
    success: true,
    data: {
      date: dateStr,
      dayName,
      summary: {
        totalScheduled: slots.length,
        marked: markedSlots,
        pending: pendingSlots,
        approved: approvedSlots,
        firstHourTotal: firstHourSlots.length,
        firstHourMarked,
        firstHourPending: firstHourSlots.length - firstHourMarked,
      },
      slots,
    },
  });
});

// ==================== 4. COMPREHENSIVE ATTENDANCE REPORTS (PRIORITY 4) ====================

export const getComprehensiveAttendanceReports = asyncHandler(async (req, res, next) => {
  const role = String(typeof req.user.role === 'object' ? req.user.role.role_name : req.user.role).toLowerCase().replace(/-/g, '');
  const facultyId = req.user.faculty_id || req.user.facultyId || req.user.id;
  const userDeptId = req.user.department_id || req.user.departmentId;

  const { classId, subjectId, startDate, endDate, sessionType } = req.query;

  const conditions = ['1=1'];
  const replacements = {};

  if (role === 'faculty') {
    conditions.push(`(sa.faculty_id = :facultyId OR sa.class_id IN (SELECT class_id FROM class_incharges WHERE faculty_id = :facultyId AND status = 'active'))`);
    replacements.facultyId = facultyId;
  } else if (role === 'departmentadmin' && userDeptId) {
    conditions.push('c.department_id = :userDeptId');
    replacements.userDeptId = userDeptId;
  } else if (req.query.departmentId && req.query.departmentId !== 'all') {
    conditions.push('c.department_id = :filterDeptId');
    replacements.filterDeptId = parseInt(req.query.departmentId, 10);
  }

  if (classId && classId !== 'all') {
    conditions.push('sa.class_id = :classId');
    replacements.classId = parseInt(classId, 10);
  }
  if (subjectId && subjectId !== 'all') {
    conditions.push('sa.subject_id = :subjectId');
    replacements.subjectId = parseInt(subjectId, 10);
  }
  if (startDate) {
    conditions.push('sa.attendance_date >= :startDate');
    replacements.startDate = startDate;
  }
  if (endDate) {
    conditions.push('sa.attendance_date <= :endDate');
    replacements.endDate = endDate;
  }
  if (sessionType && sessionType !== 'all') {
    if (sessionType === 'lab') conditions.push('(sa.is_lab_session = 1 OR sub.is_laboratory = 1)');
    else conditions.push('sa.is_lab_session = 0 AND sub.is_laboratory = 0');
  }

  if (!seesPast(req.user)) conditions.push(currentSql('sa'));
  const whereSql = conditions.join(' AND ');
  const presentExpr = `sa.status IN (${PRESENT_STATUSES.map(s => `'${s}'`).join(',')})`;

  const [subjectWise, studentWise, classWise] = await Promise.all([
    sequelize.query(
      `SELECT sub.id AS subjectId, sub.subject_code AS subjectCode, sub.subject_name AS subjectName,
              (sub.is_laboratory = 1 OR MAX(sa.is_lab_session) = 1) AS isLaboratory,
              c.id AS classId, c.name AS className,
              COALESCE(sa.lab_group, 'All') AS labGroup,
              COUNT(DISTINCT CONCAT(sa.attendance_date, '_', sa.period_slot_id)) AS sessionsConducted,
              COUNT(*) AS totalMarked,
              SUM(${presentExpr}) AS presentCount,
              SUM(sa.status = 'absent') AS absentCount,
              SUM(sa.status = 'od') AS odCount,
              SUM(sa.status = 'late') AS lateCount,
              ROUND(100 * SUM(${presentExpr}) / NULLIF(COUNT(*), 0), 1) AS percentage
       FROM student_attendance sa
       JOIN subjects sub ON sub.id = sa.subject_id
       JOIN classes c ON c.id = sa.class_id
       WHERE ${whereSql}
       GROUP BY sub.id, sub.subject_code, sub.subject_name, sub.is_laboratory, c.id, c.name, COALESCE(sa.lab_group, 'All')
       ORDER BY c.name, sub.subject_code`,
      { replacements, type: sequelize.QueryTypes.SELECT }
    ),
    sequelize.query(
      `SELECT st.id AS studentId, st.rollNumber, CONCAT(st.firstName, ' ', st.lastName) AS name,
              st.lab_group AS labGroup, c.id AS classId, c.name AS className,
              COUNT(*) AS totalClasses,
              SUM(${presentExpr}) AS presentCount,
              SUM(sa.status = 'absent') AS absentCount,
              SUM(sa.status = 'od') AS odCount,
              SUM(sa.status = 'late') AS lateCount,
              ROUND(100 * SUM(${presentExpr}) / NULLIF(COUNT(*), 0), 1) AS percentage
       FROM student_attendance sa
       JOIN student_profile st ON st.id = sa.student_id
       JOIN classes c ON c.id = sa.class_id
       WHERE ${whereSql}
       GROUP BY st.id, st.rollNumber, st.firstName, st.lastName, st.lab_group, c.id, c.name
       ORDER BY c.name, st.rollNumber`,
      { replacements, type: sequelize.QueryTypes.SELECT }
    ),
    sequelize.query(
      `SELECT c.id AS classId, c.name AS className, c.section, c.semester,
              COUNT(DISTINCT sa.student_id) AS totalStudents,
              COUNT(DISTINCT CONCAT(sa.attendance_date, '_', sa.period_slot_id, '_', sa.subject_id)) AS sessionsConducted,
              COUNT(*) AS totalMarked,
              SUM(${presentExpr}) AS presentCount,
              SUM(sa.status = 'absent') AS absentCount,
              ROUND(100 * SUM(${presentExpr}) / NULLIF(COUNT(*), 0), 1) AS percentage
       FROM student_attendance sa
       JOIN subjects sub ON sub.id = sa.subject_id
       JOIN classes c ON c.id = sa.class_id
       WHERE ${whereSql}
       GROUP BY c.id, c.name, c.section, c.semester
       ORDER BY c.semester, c.name`,
      { replacements, type: sequelize.QueryTypes.SELECT }
    ),
  ]);

  const medical = await medicalStudents(studentWise.map(s => s.studentId));

  // Internal 1 and 2 of each student, split by the exam dates
  const cycles = await InternalExamCycle.findAll({ raw: true });
  const parts = new Map();
  if (cycles.length && studentWise.length) {
    const days = await sequelize.query(
      `SELECT sa.student_id AS studentId, sa.attendance_date AS date, sa.semester, c.department_id AS departmentId,
              COUNT(*) AS total, SUM(${presentExpr}) AS attended
         FROM student_attendance sa
         JOIN classes c ON c.id = sa.class_id
         JOIN subjects sub ON sub.id = sa.subject_id
        WHERE ${whereSql}
        GROUP BY sa.student_id, sa.attendance_date, sa.semester, c.department_id`,
      { replacements, type: sequelize.QueryTypes.SELECT });
    for (const day of days) {
      const part = periodOf(cycles, day.departmentId, Number(day.semester), day.date);
      if (!part) continue;
      const key = `${day.studentId}|${part}`;
      const sum = parts.get(key) || { attended: 0, total: 0 };
      sum.attended += Number(day.attended);
      sum.total += Number(day.total);
      parts.set(key, sum);
    }
  }
  const partPct = (studentId, part) => {
    const sum = parts.get(`${studentId}|${part}`);
    return sum ? Math.round((1000 * sum.attended) / sum.total) / 10 : null;
  };
  const formattedStudents = studentWise.map(s => {
    const pct = Number(s.percentage) || 0;
    return {
      ...s,
      totalClasses: Number(s.totalClasses),
      presentCount: Number(s.presentCount),
      absentCount: Number(s.absentCount),
      odCount: Number(s.odCount),
      lateCount: Number(s.lateCount),
      percentage: pct,
      minimum: minimumFor(medical, s.studentId),
      internal1: partPct(s.studentId, 1),
      internal2: partPct(s.studentId, 2),
      eligibility: eligibilityOf(pct, minimumFor(medical, s.studentId)),
    };
  });

  res.status(200).json({
    success: true,
    data: {
      subjectWise: subjectWise.map(r => ({
        ...r,
        isLaboratory: Boolean(r.isLaboratory),
        sessionsConducted: Number(r.sessionsConducted),
        totalMarked: Number(r.totalMarked),
        presentCount: Number(r.presentCount),
        absentCount: Number(r.absentCount),
        odCount: Number(r.odCount),
        lateCount: Number(r.lateCount),
        percentage: Number(r.percentage) || 0,
      })),
      studentWise: formattedStudents,
      classWise: classWise.map(r => ({
        ...r,
        totalStudents: Number(r.totalStudents),
        sessionsConducted: Number(r.sessionsConducted),
        totalMarked: Number(r.totalMarked),
        presentCount: Number(r.presentCount),
        absentCount: Number(r.absentCount),
        percentage: Number(r.percentage) || 0,
      })),
    },
  });
});

// ==================== HOD ATTENDANCE REPORT (date range) ====================

/** Without classId: the department's classes. With classId, from and to: its students and every hour marked in that range. */
export const getHodAttendanceReport = asyncHandler(async (req, res, next) => {
  const departmentId = req.user.department_id || req.user.departmentId;
  if (!departmentId) return next(new ErrorResponse('Department ID not found', 400));
  const select = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });

  if (!req.query.classId) {
    const classes = await select(
      `SELECT c.id, c.name, c.section, c.semester, c.academic_year AS academicYear, COALESCE(d.full_name, d.short_name) AS department
       FROM classes c LEFT JOIN departments d ON d.id = c.department_id
       WHERE c.department_id = :departmentId AND c.status = 'active' ORDER BY c.semester, c.name, c.section`,
      { departmentId },
    );
    return res.status(200).json({ success: true, data: { classes } });
  }

  const classId = parseInt(req.query.classId, 10);
  const from = parseDateOnly(req.query.from);
  const to = parseDateOnly(req.query.to);
  if (!from || !to || from > to) return next(new ErrorResponse('Choose a valid From and To date', 400));
  const klass = await ClassModel.findByPk(classId, { attributes: ['id', 'department_id'] });
  if (!klass || Number(klass.department_id) !== Number(departmentId)) return next(new ErrorResponse('That class is not in your department', 403));

  const [students, records, subjects] = await Promise.all([
    select(
      `SELECT id, studentId AS regNo, TRIM(CONCAT(firstName, ' ', COALESCE(lastName, ''))) AS name
       FROM student_profile WHERE classId = :classId AND status <> 'inactive' ORDER BY studentId`,
      { classId },
    ),
    select(
      `SELECT sa.student_id AS studentId, DATE_FORMAT(sa.attendance_date, '%Y-%m-%d') AS date, sa.status,
              sa.subject_id AS subjectId, sub.subject_code AS subjectCode, sub.subject_name AS subjectName
       FROM student_attendance sa LEFT JOIN subjects sub ON sub.id = sa.subject_id
       WHERE sa.class_id = :classId AND sa.attendance_date BETWEEN :from AND :to
         AND sa.approval_status <> 'draft' AND ${currentSql('sa')}
       ORDER BY sa.attendance_date, sa.period_number`,
      { classId, from, to },
    ),
    // every subject of the activated timetable, marked or not
    select(
      `SELECT DISTINCT sub.id, sub.subject_code AS code, sub.subject_name AS name
       FROM timetable_master tm
       JOIN timetable_master_slots s ON s.master_id = tm.id
       JOIN subjects sub ON sub.id = s.subject_id
       WHERE tm.class_id = :classId AND tm.status = 'active' ORDER BY sub.subject_code`,
      { classId },
    ),
  ]);
  res.status(200).json({ success: true, data: { students, records, subjects } });
});
