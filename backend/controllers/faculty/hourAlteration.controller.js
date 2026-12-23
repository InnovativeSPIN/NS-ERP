import { periodStart, periodEnd } from '../../utils/periodTimes.js';
import { hourName, hourNames } from '../../utils/hourLabels.js';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models } from '../../models/index.js';
import { Op } from 'sequelize';
import { limit, alterationSql } from '../../utils/pastRecords.js';
import { parseDateOnly, todayLocal, weekdayOf } from '../../utils/dates.js';
import { substituteAnswered } from './staffLeaveForm.controller.js';
import { handlersOf, staffFor } from '../../utils/leaveSubstitutes.js';

const {
  HourAlteration,
  TimetableMaster,
  TimetableMasterSlots,
  TimetableOverlay,
  Faculty,
  Class: ClassModel,
  Subject,
  PeriodSlot,
  PushNotification,
} = models;

// Get faculty's scheduled slots on a date + eligible department substitute faculty
export const getMyAlterationSlots = asyncHandler(async (req, res, next) => {
  const { date } = req.params;
  const facultyId = req.user.faculty_id || req.user.facultyId || req.user.id;

  const dateStr = parseDateOnly(date);
  if (!dateStr) return next(new ErrorResponse('A valid date (YYYY-MM-DD) is required', 400));
  const dayName = weekdayOf(dateStr);

  const slots = await (
    TimetableMasterSlots.findAll({
      where: { faculty_id: facultyId, day: dayName },
      include: [
        {
          model: TimetableMaster,
          as: 'master',
          where: { status: 'active' },
          required: true,
          include: [{ model: ClassModel, as: 'class', attributes: ['id', 'name', 'section'] }],
        },
        { model: Subject, as: 'subject', attributes: ['id', 'subject_code', 'subject_name'] },
        { model: PeriodSlot, as: 'period', attributes: ['id', 'period_label', 'start_time', 'end_time'] },
      ],
      order: [['period_slot_id', 'ASC']],
    })
  );
  // own department, and other departments' staff who teach one of the classes of the day
  const substitutes = (await staffFor(facultyId, slots.map((s) => ({ key: String(s.id), date: dateStr, day: dayName, periodSlotId: s.period_slot_id, classId: s.master.class_id }))))
    .map((s) => ({ faculty_id: s.id, Name: s.name, own: s.own, classes: s.classes }));

  res.status(200).json({
    success: true,
    data: {
      date: dateStr,
      dayName,
      slots: slots
        .filter(s => s.subject && s.period)
        .map(s => ({
          slotId: s.id,
          masterId: s.master_id,
          classId: s.master.class_id,
          className: s.master.class?.name || '',
          subjectId: s.subject_id,
          subjectCode: s.subject.subject_code,
          subjectName: s.subject.subject_name,
          periodSlotId: s.period_slot_id,
          periodLabel: hourName(s.master.break_period_ids, s.period_slot_id),
          startTime: periodStart(s.master.semester, s.period_slot_id, s.period.start_time),
          endTime: periodEnd(s.master.semester, s.period_slot_id, s.period.end_time),
        })),
      substitutes,
    },
  });
});

// Submit standalone hour alteration request
export const createHourAlteration = asyncHandler(async (req, res, next) => {
  const facultyId = req.user.faculty_id || req.user.facultyId || req.user.id;
  const { classId, masterId, subjectId, periodSlotId, alterationDate, substituteFacultyId, substituteSubjectId, reason, reasonType } = req.body;

  if (!classId || !masterId || !subjectId || !periodSlotId || !alterationDate || !substituteFacultyId || !reason?.trim()) {
    return next(new ErrorResponse('All alteration fields and reason are required', 400));
  }

  if (Number(substituteFacultyId) === Number(facultyId)) {
    return next(new ErrorResponse('Cannot assign yourself as substitute', 400));
  }

  const classRow = await ClassModel.findByPk(classId, { attributes: ['id', 'department_id', 'name'], raw: true });
  if (!classRow) return next(new ErrorResponse('Class not found', 404));

  const dateStr = parseDateOnly(alterationDate);
  if (!dateStr) return next(new ErrorResponse('A valid date (YYYY-MM-DD) is required', 400));
  if (dateStr < todayLocal()) return next(new ErrorResponse('An alteration cannot be requested for a past date', 400));

  // Only the faculty member timetabled for that hour may ask for it to be covered
  const ownSlot = await TimetableMasterSlots.findOne({
    where: { faculty_id: facultyId, subject_id: subjectId, period_slot_id: periodSlotId, day: weekdayOf(dateStr) },
    include: [{ model: TimetableMaster, as: 'master', required: true, attributes: ['id'], where: { id: masterId, class_id: classId, status: 'active' } }],
    attributes: ['id'],
  });
  if (!ownSlot) return next(new ErrorResponse('You can only alter an hour that is allotted to you', 403));

  const substitute = await Faculty.findOne({
    where: { faculty_id: substituteFacultyId, status: 'active' },
    attributes: ['faculty_id', 'department_id'],
  });
  const allowed = substitute && ([classRow.department_id, req.user.department_id].includes(substitute.department_id)
    || (await handlersOf([classRow.id])).has(substitute.faculty_id));
  if (!allowed) return next(new ErrorResponse('The substitute must be from your department or teach this class', 400));

  const open = await HourAlteration.findOne({
    where: { master_id: masterId, period_slot_id: periodSlotId, alteration_date: dateStr, substitute_status: { [Op.ne]: 'rejected' }, hod_status: { [Op.ne]: 'rejected' } },
    attributes: ['id'],
  });
  if (open) return next(new ErrorResponse('There is already a request for this hour', 409));

  const alteration = await HourAlteration.create({
    department_id: classRow.department_id,
    class_id: parseInt(classId, 10),
    master_id: parseInt(masterId, 10),
    subject_id: parseInt(subjectId, 10),
    period_slot_id: parseInt(periodSlotId, 10),
    alteration_date: dateStr,
    requesting_faculty_id: facultyId,
    substitute_faculty_id: parseInt(substituteFacultyId, 10),
    substitute_subject_id: substituteSubjectId ? parseInt(substituteSubjectId, 10) : parseInt(subjectId, 10),
    // kept at the start of the reason, so the workload report can show Leave, On Duty or Other
    reason: ['Leave', 'On Duty', 'Work'].includes(reasonType) ? `${reasonType}: ${reason.trim()}` : reason.trim(),
    substitute_status: 'pending',
    hod_status: 'pending',
  });

  await PushNotification.create({
    recipient_type: 'faculty',
    recipient_id: parseInt(substituteFacultyId, 10),
    department_id: alteration.department_id,
    category: 'hour_alteration',
    title: 'New Hour Alteration Request',
    message: `${req.user.Name || 'A colleague'} requested you to cover ${classRow.name} on ${dateStr} (Period ${(await hourNames()).ofMaster(masterId, periodSlotId)}).`,
    action_url: '/faculty/timetable/alterations',
    reference_id: alteration.id,
  });

  res.status(201).json({ success: true, message: 'Hour alteration request submitted', data: alteration });
});

// List hour alterations (faculty sees own/incoming; HOD/incharge sees all department)
export const listHourAlterations = asyncHandler(async (req, res, next) => {
  const role = String(typeof req.user.role === 'object' ? req.user.role.role_name : req.user.role).toLowerCase();
  const facultyId = req.user.faculty_id || req.user.facultyId || req.user.id;
  const departmentId = req.user.department_id || req.user.departmentId;

  const where = {};
  if (role === 'department-admin' || req.user.is_timetable_incharge) {
    where.department_id = departmentId;
  } else {
    where[Op.or] = [
      { requesting_faculty_id: facultyId },
      { substitute_faculty_id: facultyId },
    ];
  }

  const rows = await HourAlteration.findAll({
    where: limit(req.user, where, alterationSql(`\`${HourAlteration.name}\``)),
    include: [
      { model: ClassModel, as: 'class', attributes: ['id', 'name', 'section', 'semester'] },
      { model: Subject, as: 'subject', attributes: ['id', 'subject_code', 'subject_name'] },
      { model: Faculty, as: 'requestingFaculty', attributes: ['faculty_id', 'Name', 'faculty_college_code'] },
      { model: Faculty, as: 'substituteFaculty', attributes: ['faculty_id', 'Name', 'faculty_college_code'] },
      { model: PeriodSlot, as: 'period', attributes: ['id', 'period_label', 'start_time', 'end_time'] },
    ],
    order: [['createdAt', 'DESC']],
  });

  const hours = await hourNames();
  rows.forEach((row) => {
    row.period?.setDataValue('period_label', hours.ofMaster(row.master_id, row.period_slot_id));
    row.period?.setDataValue('start_time', periodStart(row.class?.semester, row.period_slot_id, row.period.start_time));
    row.period?.setDataValue('end_time', periodEnd(row.class?.semester, row.period_slot_id, row.period.end_time));
  });
  res.status(200).json({ success: true, count: rows.length, data: rows });
});

const staffName = async (id) => (await Faculty.findByPk(id, { attributes: ['Name'], raw: true }))?.Name || 'A staff member';

// Puts the agreed substitute into the timetable for that one day
export const applyToTimetable = async (alt, createdBy, transaction) => {
  const change = {
    original_faculty_id: alt.requesting_faculty_id,
    substitute_faculty_id: alt.substitute_faculty_id,
    original_subject_id: alt.subject_id,
    substitute_subject_id: alt.substitute_subject_id || alt.subject_id,
    reason: alt.reason,
    status: 'active',
  };
  const where = { master_id: alt.master_id, overlay_date: alt.alteration_date, period_slot_id: alt.period_slot_id };
  // overlay_date is a DATETIME: compare by day, or the hour's existing change is missed and the insert collides
  const { fn, col, where: onDay } = TimetableOverlay.sequelize;
  const found = await TimetableOverlay.findOne({
    where: { master_id: alt.master_id, period_slot_id: alt.period_slot_id, [Op.and]: onDay(fn('DATE', col('overlay_date')), String(alt.alteration_date)) },
    transaction,
  });
  if (found) await found.update(change, { transaction });
  return (found || await TimetableOverlay.create({ ...where, ...change, class_id: alt.class_id, department_id: alt.department_id, created_by: createdBy }, { transaction })).id;
};

// The other staff member accepts or rejects. Their agreement is all that is needed: no HOD approval.
// (hod_status is kept as the "settled" mark of a request: 'approved' once applied.)
export const respondToAlteration = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { action } = req.body;
  const facultyId = req.user.faculty_id || req.user.facultyId || req.user.id;

  if (!['accept', 'reject'].includes(action)) {
    return next(new ErrorResponse("action must be 'accept' or 'reject'", 400));
  }

  const alt = await HourAlteration.findByPk(id);
  if (!alt) return next(new ErrorResponse('Alteration request not found', 404));
  if (Number(alt.substitute_faculty_id) !== Number(facultyId)) {
    return next(new ErrorResponse('Only the designated substitute faculty can respond', 403));
  }
  if (alt.hod_status !== 'pending' || alt.substitute_status !== 'pending') {
    return next(new ErrorResponse('This request has already been answered', 400));
  }
  if (action === 'accept' && String(alt.alteration_date) < todayLocal()) {
    return next(new ErrorResponse('The date of this hour has passed', 400));
  }

  // a class handed over by a leave form reaches the timetable only when the form is approved
  if (alt.form_id) {
    await alt.update({ substitute_status: action === 'accept' ? 'accepted' : 'rejected' });
    await substituteAnswered(alt, action === 'accept', req.user.Name || 'A colleague');
    return res.status(200).json({ success: true, message: `Alteration ${action}ed`, data: alt });
  }

  await HourAlteration.sequelize.transaction(async (transaction) => {
    if (action === 'reject') {
      await alt.update({ substitute_status: 'rejected' }, { transaction });
      return;
    }
    const overlayId = await applyToTimetable(alt, facultyId, transaction);
    await alt.update({ substitute_status: 'accepted', hod_status: 'approved', reviewed_at: new Date(), overlay_id: overlayId }, { transaction });
  });

  const when = `${alt.alteration_date} (Period ${(await hourNames()).ofMaster(alt.master_id, alt.period_slot_id)})`;
  const by = req.user.Name || 'The substitute';
  const notify = (values) => PushNotification.create({ department_id: alt.department_id, category: 'hour_alteration', reference_id: alt.id, ...values });
  await notify({
    recipient_type: 'faculty',
    recipient_id: alt.requesting_faculty_id,
    title: `Hour Alteration ${action === 'accept' ? 'Accepted' : 'Rejected'}`,
    message: action === 'accept'
      ? `${by} accepted your hour on ${when}. The timetable is updated.`
      : `${by} rejected your hour on ${when}. Ask another colleague.`,
    action_url: '/faculty/hour-alteration',
  });
  // The HOD is only told, for information
  if (action === 'accept') {
    const hod = await Faculty.findOne({ where: { department_id: alt.department_id, role_id: 7, status: 'active' }, attributes: ['faculty_id'], raw: true });
    if (hod) {
      await notify({
        recipient_type: 'department-admin',
        recipient_id: hod.faculty_id,
        title: 'Hour Alteration Applied',
        message: `${await staffName(alt.substitute_faculty_id)} will take ${await staffName(alt.requesting_faculty_id)}'s hour on ${when}. No action is needed.`,
        action_url: '/admin/department-admin/attendance',
      });
      // the app's notification list reads this table
      await models.LeaveNotification.create({
        recipientId: hod.faculty_id, recipientType: 'faculty', departmentId: alt.department_id, senderId: facultyId,
        leaveId: null, type: 'submitted', title: 'Hour Alteration Accepted',
        message: `${await staffName(alt.substitute_faculty_id)} will take ${await staffName(alt.requesting_faculty_id)}'s hour on ${when}. No action is needed.`,
      }).catch((err) => console.warn('HOD app notification failed:', err.message));
    }
  }

  res.status(200).json({ success: true, message: `Alteration ${action}ed`, data: alt });
});
