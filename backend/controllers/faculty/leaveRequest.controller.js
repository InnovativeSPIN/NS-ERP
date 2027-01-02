import { busyCheck } from '../../utils/substituteBusy.js';
import { hourName } from '../../utils/hourLabels.js';
import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { models } from '../../models/index.js';
import { Op } from 'sequelize';

const {
  Leave,
  Faculty,
  FacultySubstitutes,
  LeaveNotification,
  FacultyLeaveSchedule,
  TimetableMaster,
  Class: ClassModel,
  TimetableMasterSlots,
  Subject,
  PeriodSlot,
  FacultySubjectAssignment,
} = models;

/**
 * @desc    Faculty submits a leave request with timetable alteration
 * @route   POST /api/v1/faculty/leave-request/submit
 * @access  Private (Faculty)
 */
export const submitLeaveRequest = asyncHandler(async (req, res, next) => {
  const {
    leaveType,
    startDate,
    endDate,
    reason,
    classId,
    affected_periods, // Array of {date, period_slot_id, subject_id, class_id, master_id, requested_substitute_faculty_id}
    substitute_faculty_id,
  } = req.body;

  const facultyId = req.user.faculty_id;
  const departmentId = req.user.department_id;

  // Validation
  if (!leaveType || !startDate || !endDate || !reason) {
    return next(new ErrorResponse('Please provide all required fields', 400));
  }

  if (!substitute_faculty_id) {
    return next(new ErrorResponse('Please select a substitute faculty', 400));
  }

  if (!affected_periods || !Array.isArray(affected_periods) || affected_periods.length === 0) {
    return next(new ErrorResponse('Please specify affected periods', 400));
  }

  // Calculate total days
  const start = new Date(startDate);
  const end = new Date(endDate);
  const diffTime = Math.abs(end - start);
  const totalDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

  try {
    // STEP 1: Create Leave Request
    const leave = await Leave.create({
      applicantId: facultyId,
      departmentId,
      leaveType,
      startDate,
      endDate,
      totalDays,
      reason,
      applicantType: 'faculty',
      affected_periods: affected_periods, // Store JSON array
      substitute_faculty_id,
      overall_status: 'substitute_pending',
      substitute_approval_status: 'pending',
    });

    // STEP 2: Create FacultySubstitutes record (for tracking)
    await FacultySubstitutes.create({
      faculty_id: facultyId,
      substitute_faculty_id,
      start_date: startDate,
      end_date: endDate,
      reason,
      leave_id: leave.id,
      status: 'pending',
      requested_by: facultyId,
    });

    // STEP 3: Notify Substitute Faculty
    const applicantFaculty = await Faculty.findByPk(facultyId, {
      attributes: ['Name', 'email'],
    });

    const startStr = new Date(startDate).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const endStr = new Date(endDate).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    await LeaveNotification.create({
      recipientId: substitute_faculty_id,
      recipientType: 'faculty',
      departmentId,
      senderId: facultyId,
      senderName: applicantFaculty.Name,
      leaveId: leave.id,
      facultyName: applicantFaculty.Name,
      leaveType,
      startDate,
      endDate,
      type: 'alteration_requested',
      title: `Timetable Alteration Request from ${applicantFaculty.Name}`,
      message: `${applicantFaculty.Name} has requested you to substitute for their classes from ${startStr} to ${endStr} (${leaveType} leave). Please review and accept or reject the request.`,
      isRead: false,
    });

    res.status(201).json({
      success: true,
      message: 'Leave request submitted. Waiting for substitute faculty approval.',
      data: {
        leaveId: leave.id,
        status: leave.overall_status,
        totalDays,
        substitute_faculty_id,
      },
    });
  } catch (error) {
    console.error('[submitLeaveRequest] Error:', error.message);
    return next(new ErrorResponse(`Error submitting leave: ${error.message}`, 500));
  }
});

/**
 * @desc    Get all leave requests for the logged-in faculty
 * @route   GET /api/v1/faculty/leave-request/my-applications
 * @access  Private (Faculty)
 */
export const getMyLeaveApplications = asyncHandler(async (req, res, next) => {
  const facultyId = req.user.faculty_id;

  try {
    const leaves = await Leave.findAll({
      where: {
        applicantId: facultyId,
        applicantType: 'faculty',
      },
      include: [
        {
          model: Faculty,
          as: 'substituteFaculty',
          attributes: ['faculty_id', 'Name', 'email'],
        },
        {
          model: Faculty,
          as: 'timetableIncharge',
          attributes: ['faculty_id', 'Name', 'email'],
        },
        {
          model: Faculty,
          as: 'executiveAdmin',
          attributes: ['faculty_id', 'Name', 'email'],
        },
      ],
      order: [['createdAt', 'DESC']],
    });

    res.status(200).json({
      success: true,
      count: leaves.length,
      data: leaves,
    });
  } catch (error) {
    console.error('[getMyLeaveApplications] Error:', error.message);
    return next(new ErrorResponse(`Error fetching applications: ${error.message}`, 500));
  }
});

/**
 * @desc    Get details of a specific leave request
 * @route   GET /api/v1/faculty/leave-request/:id
 * @access  Private (Faculty / Admin)
 */
export const getLeaveRequestDetails = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const facultyId = req.user.faculty_id;

  try {
    const leave = await Leave.findByPk(id, {
      include: [
        {
          model: Faculty,
          as: 'applicant',
          attributes: ['faculty_id', 'Name', 'email', 'department_id'],
        },
        {
          model: Faculty,
          as: 'substituteFaculty',
          attributes: ['faculty_id', 'Name', 'email'],
        },
        {
          model: Faculty,
          as: 'timetableIncharge',
          attributes: ['faculty_id', 'Name', 'email'],
        },
        {
          model: Faculty,
          as: 'executiveAdmin',
          attributes: ['faculty_id', 'Name', 'email'],
        },
        {
          model: models.FacultySubstitutes,
          as: 'substitutes',
          include: [
            {
              model: Faculty,
              as: 'absent_faculty',
              attributes: ['faculty_id', 'Name'],
            },
            {
              model: Faculty,
              as: 'substitute_faculty',
              attributes: ['faculty_id', 'Name'],
            },
          ],
        },
      ],
    });

    if (!leave) {
      return next(new ErrorResponse('Leave request not found', 404));
    }

    // Authorization check - can view if requestor, substitute, or admin
    if (
      leave.applicantId !== facultyId &&
      leave.substitute_faculty_id !== facultyId &&
      !['superadmin', 'executiveadmin', 'department-admin'].includes(req.user.role)
    ) {
      return next(new ErrorResponse('Not authorized to view this leave request', 403));
    }

    res.status(200).json({
      success: true,
      data: leave,
    });
  } catch (error) {
    console.error('[getLeaveRequestDetails] Error:', error.message);
    return next(new ErrorResponse(`Error fetching leave details: ${error.message}`, 500));
  }
});

/**
 * @desc    Withdraw a leave request (only if pending)
 * @route   DELETE /api/v1/faculty/leave-request/:id/withdraw
 * @access  Private (Faculty)
 */
export const withdrawLeaveRequest = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const facultyId = req.user.faculty_id;

  try {
    const leave = await Leave.findByPk(id);

    if (!leave) {
      return next(new ErrorResponse('Leave request not found', 404));
    }

    // Only the requestor can withdraw
    if (leave.applicantId !== facultyId) {
      return next(new ErrorResponse('Not authorized to withdraw this request', 403));
    }

    // Can only withdraw if still pending
    if (leave.overall_status !== 'pending' && leave.overall_status !== 'substitute_pending') {
      return next(new ErrorResponse('Can only withdraw pending leave requests', 400));
    }

    // Update status
    leave.overall_status = 'cancelled';
    await leave.save();

    // Notify substitute faculty
    if (leave.substitute_faculty_id) {
      const applicantFaculty = await Faculty.findByPk(facultyId, {
        attributes: ['Name'],
      });

      await LeaveNotification.create({
        recipientId: leave.substitute_faculty_id,
        recipientType: 'faculty',
        departmentId: leave.departmentId,
        senderId: facultyId,
        senderName: applicantFaculty.Name,
        leaveId: leave.id,
        facultyName: applicantFaculty.Name,
        type: 'alteration_cancelled',
        title: `Alteration Request Cancelled`,
        message: `${applicantFaculty.Name} has cancelled their leave request (${leave.leaveType} leave).`,
        isRead: false,
      });
    }

    res.status(200).json({
      success: true,
      message: 'Leave request withdrawn successfully',
    });
  } catch (error) {
    console.error('[withdrawLeaveRequest] Error:', error.message);
    return next(new ErrorResponse(`Error withdrawing request: ${error.message}`, 500));
  }
});

/**
 * @desc    Permanently delete a leave application record
 * @route   DELETE /api/v1/faculty/leave-request/:id
 * @access  Private (Faculty)
 */
export const deleteLeaveApplication = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const facultyId = req.user.faculty_id;

  try {
    const leave = await Leave.findByPk(id);

    if (!leave) {
      return next(new ErrorResponse('Leave request not found', 404));
    }

    // Only the requestor can delete their own application
    if (leave.applicantId !== facultyId && !['superadmin'].includes(req.user.role)) {
      return next(new ErrorResponse('Not authorized to delete this record', 403));
    }

    // Delete associated substitution records first
    await FacultySubstitutes.destroy({
      where: { leave_id: id }
    });

    // Delete the leave record
    await leave.destroy();

    res.status(200).json({
      success: true,
      message: 'Leave record permanently deleted',
    });
  } catch (error) {
    console.error('[deleteLeaveApplication] Error:', error.message);
    return next(new ErrorResponse(`Error deleting leave record: ${error.message}`, 500));
  }
});

/**
 * @desc    Get pending leave requests waiting for substitute approval
 * @route   GET /api/v1/faculty/alteration/pending/:facultyId
 * @access  Private (Faculty)
 */
export const getPendingAlterationRequests = asyncHandler(async (req, res, next) => {
  const { facultyId } = req.params;
  const loggedInFacultyId = req.user.faculty_id;

  // Only the substitute faculty can view their pending requests
  if (parseInt(facultyId) !== loggedInFacultyId) {
    return next(new ErrorResponse('Not authorized to view these requests', 403));
  }

  try {
    const pendingRequests = await Leave.findAll({
      where: {
        substitute_faculty_id: loggedInFacultyId,
        overall_status: 'substitute_pending',
        substitute_approval_status: 'pending',
      },
      include: [
        {
          model: Faculty,
          as: 'applicant',
          attributes: ['faculty_id', 'Name', 'email'],
        },
      ],
      order: [['createdAt', 'DESC']],
    });

    res.status(200).json({
      success: true,
      count: pendingRequests.length,
      data: pendingRequests,
    });
  } catch (error) {
    console.error('[getPendingAlterationRequests] Error:', error.message);
    return next(new ErrorResponse(`Error fetching pending requests: ${error.message}`, 500));
  }
});

/**
 * @desc    Get leave requests for timetable incharge to apply alterations
 * @route   GET /api/v1/faculty/alteration/incharge/:facultyId
 * @access  Private (Timetable Incharge)
 */
export const getPendingAlterationsForIncharge = asyncHandler(async (req, res, next) => {
  const { facultyId } = req.params;
  const loggedInFacultyId = req.user.faculty_id;

  try {
    // Verify user is authorized (must be the timetable incharge or admin)
    const faculty = await Faculty.findByPk(loggedInFacultyId);
    if (!faculty.is_timetable_incharge && !['superadmin', 'executiveadmin', 'department-admin'].includes(req.user.role)) {
      return next(new ErrorResponse('Not authorized as timetable incharge', 403));
    }

    // Get leaves that are approved by substitute but pending timetable application
    const pendingAlterations = await Leave.findAll({
      where: {
        overall_status: 'substitute_approved',
        timetable_incharge_approval_status: {
          [Op.in]: [null, 'pending'],
        },
      },
      include: [
        {
          model: Faculty,
          as: 'applicant',
          attributes: ['faculty_id', 'Name', 'email'],
        },
        {
          model: Faculty,
          as: 'substituteFaculty',
          attributes: ['faculty_id', 'Name', 'email'],
        },
      ],
      order: [['createdAt', 'DESC']],
    });

    res.status(200).json({
      success: true,
      count: pendingAlterations.length,
      data: pendingAlterations,
    });
  } catch (error) {
    console.error('[getPendingAlterationsForIncharge] Error:', error.message);
    return next(new ErrorResponse(`Error fetching pending alterations: ${error.message}`, 500));
  }
});

/**
 * @desc    Get all periods for faculty between two dates (for new leave flow)
 * @route   GET /api/v1/faculty/leave-request/periods-for-dates
 * @access  Private (Faculty)
 */
export const getPeriodsForDateRange = asyncHandler(async (req, res, next) => {
  const { startDate, endDate } = req.query;
  const facultyId = req.user.faculty_id;
  const departmentId = req.user.department_id;

  if (!startDate || !endDate) {
    return next(new ErrorResponse('Please provide startDate and endDate', 400));
  }

  try {
    const start = new Date(startDate);
    const end = new Date(endDate);

    // Generate all dates in range
    const dates = [];
    const current = new Date(start);
    while (current <= end) {
      const dayOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][current.getDay()];
      dates.push({
        date: new Date(current),
        dateString: current.toISOString().split('T')[0],
        dayOfWeek,
      });
      current.setDate(current.getDate() + 1);
    }

    const daysInRange = [...new Set(dates.map(d => d.dayOfWeek))];

    // Find all active timetables for this department
    const activeTimetables = await TimetableMaster.findAll({
      where: {
        department_id: departmentId,
        status: 'active',
      },
      include: [
        { model: ClassModel, as: 'class', attributes: ['id', 'name', 'semester'] },
      ],
      attributes: ['id', 'class_id', 'academic_year', 'semester'],
    });

    if (activeTimetables.length === 0) {
      return res.status(200).json({
        success: true,
        data: [],
        message: 'No active timetable found for your department',
      });
    }

    // Query all TimetableMasterSlots for this faculty in any active timetable
    const masterIds = activeTimetables.map(t => t.id);

    const slots = await TimetableMasterSlots.findAll({
      where: {
        faculty_id: facultyId,
        day: { [Op.in]: daysInRange },
        master_id: { [Op.in]: masterIds },
        session_type: { [Op.notIn]: ['break', 'free'] },
      },
      include: [
        {
          model: Subject,
          as: 'subject',
          attributes: ['id', 'subject_code', 'subject_name'],
        },
        {
          model: PeriodSlot,
          as: 'period',
          attributes: ['id', 'period_label', 'start_time', 'end_time', 'period_number'],
        },
        {
          model: TimetableMaster,
          as: 'master',
          attributes: ['id', 'class_id', 'academic_year', 'semester', 'room_no', 'break_period_ids'],
          include: [
            { model: ClassModel, as: 'class', attributes: ['id', 'name', 'semester'] },
          ],
        },
      ],
      attributes: ['id', 'master_id', 'day', 'period_slot_id', 'subject_id', 'faculty_id', 'session_type', 'room', 'start_time', 'end_time', 'notes'],
    });

    // Fetch all active subjects for this department and semester
    const subjects = await Subject.findAll({
      where: {
        department_id: departmentId,
        status: 'active',
        ...(activeTimetables[0] ? { semester: activeTimetables[0].semester } : {}),
      },
      attributes: ['id', 'subject_code', 'subject_name'],
    });

    // Fetch all active faculty in the department
    const departmentColleagues = await Faculty.findAll({
      where: {
        department_id: departmentId,
        status: 'active',
        faculty_id: { [Op.ne]: facultyId }, // Exclude current faculty
      },
      attributes: ['faculty_id', 'Name', 'designation'],
    });

    // Expand each slot to every matching date in the range
    const enrichedPeriods = [];
    for (const slot of slots) {
      const matchingDates = dates.filter(d => d.dayOfWeek === slot.day);
      const master = slot.master;

      for (const dateInfo of matchingDates) {
        enrichedPeriods.push({
          id: slot.id,
          master_id: slot.master_id,
          date: dateInfo.dateString,
          day: slot.day,
          period_number: slot.period?.period_number || slot.period_slot_id,
          period_label: hourName(master?.break_period_ids, slot.period_slot_id),
          period_slot_id: slot.period_slot_id,
          start_time: slot.start_time || slot.period?.start_time,
          end_time: slot.end_time || slot.period?.end_time,
          type: slot.session_type,
          room: slot.room || master?.room_no || null,
          notes: slot.notes || null,
          subject: slot.subject ? {
            id: slot.subject.id,
            code: slot.subject.subject_code,
            name: slot.subject.subject_name,
          } : null,
          subject_id: slot.subject_id,
          class: master?.class ? {
            id: master.class.id,
            name: master.class.name,
            semester: master.class.semester,
          } : null,
          class_id: master?.class_id || null,
          academic_year: master?.academic_year || null,
          semester: master?.semester || master?.class?.semester || null,
        });
      }
    }

    // Sort by date then period
    enrichedPeriods.sort((a, b) => {
      const dateCompare = a.date.localeCompare(b.date);
      if (dateCompare !== 0) return dateCompare;
      return (a.period_slot_id || 0) - (b.period_slot_id || 0);
    });

    res.status(200).json({
      success: true,
      count: enrichedPeriods.length,
      data: {
        periods: enrichedPeriods,
        availableSubjects: subjects,
        departmentColleagues: departmentColleagues,
      },
    });
  } catch (error) {
    console.error('[getPeriodsForDateRange] Error:', error.message);
    return next(new ErrorResponse(`Error fetching periods: ${error.message}`, 500));
  }
});

/**
 * @desc    Get alternative faculty for a set of periods
 * @route   POST /api/v1/faculty/leave-request/alternative-faculty
 * @access  Private (Faculty)
 */
export const getAlternativeFacultyForPeriods = asyncHandler(async (req, res, next) => {
  const { periods } = req.body; // Array of period objects from periods-for-dates
  const facultyId = req.user.faculty_id;
  const departmentId = req.user.department_id;

  if (!periods || !Array.isArray(periods) || periods.length === 0) {
    return next(new ErrorResponse('Please provide periods array', 400));
  }

  try {
    const staffFields = ['faculty_id', 'Name', 'email', 'phone_number', 'designation', 'department_id'];
    const classIds = [...new Set(periods.map((p) => p.class_id).filter(Boolean))];

    // Who teaches what in these classes, and everyone else in the department
    const [assignments, departmentFaculty, activeMasters] = await Promise.all([
      FacultySubjectAssignment.findAll({
        where: { class_id: { [Op.in]: classIds }, status: 'active' },
        include: [
          { model: Faculty, as: 'faculty', attributes: staffFields, where: { status: 'active' } },
          { model: Subject, as: 'subject', attributes: ['id', 'subject_code', 'subject_name'], required: true },
        ],
      }),
      Faculty.findAll({ where: { department_id: departmentId, status: 'active' }, attributes: staffFields }),
      TimetableMaster.findAll({ where: { status: 'active', semester: { [Op.ne]: 8 } }, attributes: ['id'], raw: true }), // 8th semester hours leave staff free
    ]);

    const people = new Map();
    for (const f of [...assignments.map((r) => r.faculty), ...departmentFaculty]) people.set(f.faculty_id, f);
    people.delete(facultyId);
    const ids = [...people.keys()];

    // Busy = teaching that hour, on leave that day, or already covering that hour
    const dates = periods.map((p) => p.date).sort();
    const [slots, leaves, covers] = await Promise.all([
      TimetableMasterSlots.findAll({
        where: {
          faculty_id: { [Op.in]: ids },
          day: { [Op.in]: [...new Set(periods.map((p) => p.day))] },
          master_id: { [Op.in]: activeMasters.map((m) => m.id) },
          session_type: { [Op.notIn]: ['break', 'free'] },
        },
        attributes: ['faculty_id', 'day', 'period_slot_id'],
        raw: true,
      }),
      Leave.findAll({
        where: { applicantType: 'faculty', applicantId: { [Op.in]: ids }, status: ['pending', 'hod_approved', 'approved'] },
        attributes: ['applicantId', 'startDate', 'endDate'],
        raw: true,
      }),
      FacultySubstitutes.findAll({
        where: {
          substitute_faculty_id: { [Op.in]: ids },
          status: ['pending', 'approved'],
          start_date: { [Op.between]: [dates[0], `${dates[dates.length - 1]} 23:59:59`] },
        },
        attributes: ['substitute_faculty_id', 'start_date', 'reason'],
        raw: true,
      }),
    ]);

    const busy = busyCheck({ slots, leaves, covers });

    const periodAltFaculty = periods.filter((p) => p.class_id).map((period) => {
      const inClass = assignments.filter((r) => r.class_id === period.class_id);
      const experts = new Set(inClass.filter((r) => r.subject_id === period.subject_id).map((r) => r.faculty_id));
      const free = ids.filter((id) => !busy(id, period));
      const freeSet = new Set(free);

      // One row per subject of the class, with its own staff member when they are free
      const subjects = new Map();
      for (const r of inClass) {
        const row = subjects.get(r.subject_id) || {
          id: r.subject.id, subject_code: r.subject.subject_code, subject_name: r.subject.subject_name, faculty_id: null,
        };
        if (!row.faculty_id && freeSet.has(r.faculty_id)) row.faculty_id = r.faculty_id;
        subjects.set(r.subject_id, row);
      }

      const list = free.map((id) => {
        const f = people.get(id);
        return {
          faculty_id: id, name: f.Name, email: f.email, phone_number: f.phone_number,
          designation: f.designation, department_id: f.department_id, isExpert: experts.has(id),
        };
      }).sort((x, y) => y.isExpert - x.isExpert || String(x.name).localeCompare(String(y.name)));

      return {
        period: { id: period.id, date: period.date, period_number: period.period_number, class_id: period.class_id, subject_id: period.subject_id },
        alternative_faculty: list,
        class_subjects: [...subjects.values()],
      };
    });

    res.status(200).json({
      success: true,
      count: periodAltFaculty.length,
      data: periodAltFaculty,
    });
  } catch (error) {
    console.error('[getAlternativeFacultyForPeriods] Error:', error.message);
    return next(new ErrorResponse(`Error fetching alternative faculty: ${error.message}`, 500));
  }
});

/**
 * @desc    Get slot details for a specific date and period
 * @route   GET /api/v1/faculty/leave-request/slot-details
 * @access  Private (Faculty)
 */
export const getSlotDetails = asyncHandler(async (req, res, next) => {
  const { date, period_slot_id } = req.query;
  const facultyId = req.user.faculty_id;
  const departmentId = req.user.department_id;

  if (!date || !period_slot_id) {
    return next(new ErrorResponse('Please provide date and period_slot_id', 400));
  }

  try {
    // Convert date to day of week
    const dateObj = new Date(date);
    const dayOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dateObj.getDay()];

    // Get the active timetable for the faculty's department
    const activeTimetable = await TimetableMaster.findOne({
      where: {
        department_id: departmentId,
        status: 'active',
      },
      attributes: ['id', 'class_id', 'academic_year', 'semester'],
    });

    if (!activeTimetable) {
      return res.status(200).json({
        success: true,
        data: null,
        message: 'No active timetable found',
      });
    }

    // Get the slot details
    const slotDetails = await TimetableSlot.findOne({
      where: {
        timetable_id: activeTimetable.id,
        day: dayOfWeek,
        period_number: parseInt(period_slot_id),
        faculty_id: facultyId,
      },
      include: [
        {
          model: Subject,
          as: 'subject',
          attributes: ['id', 'subject_code', 'subject_name'],
        },
        {
          model: ClassModel,
          as: 'class',
          attributes: ['id', 'class_name', 'semester'],
        },
      ],
      attributes: ['id', 'timetable_id', 'day', 'period_number', 'start_time', 'end_time', 'subject_id', 'faculty_id', 'class_id', 'room', 'type'],
    });

    res.status(200).json({
      success: true,
      data: slotDetails ? {
        id: slotDetails.id,
        day: slotDetails.day,
        period_number: slotDetails.period_number,
        start_time: slotDetails.start_time,
        end_time: slotDetails.end_time,
        type: slotDetails.type,
        room: slotDetails.room,
        subject: slotDetails.subject ? {
          id: slotDetails.subject.id,
          code: slotDetails.subject.subject_code,
          name: slotDetails.subject.subject_name,
        } : null,
        class: slotDetails.class ? {
          id: slotDetails.class.id,
          name: slotDetails.class.class_name,
          semester: slotDetails.class.semester,
        } : null,
        academic_year: activeTimetable.academic_year,
        semester: activeTimetable.semester,
      } : null,
      message: slotDetails ? 'Slot details found' : 'No slot found for this day and period',
    });
  } catch (error) {
    console.error('[getSlotDetails] Error:', error.message);
    return next(new ErrorResponse(`Error fetching slot details: ${error.message}`, 500));
  }
});
