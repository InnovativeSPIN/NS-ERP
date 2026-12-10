import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { models } from '../../models/index.js';
import { Op } from 'sequelize';

const {
  Leave,
  Faculty,
  FacultySubstitutes,
  LeaveNotification,
  TimetableMaster,
  FacultySubjectAssignment,
  Subject,
  TimetableMasterSlots,
  SubjectClassMapping,
} = models;

/**
 * @desc    Substitute faculty accepts an alteration request
 * @route   PATCH /api/v1/faculty/alteration/:leaveId/accept
 * @access  Private (Faculty - Substitute)
 */
export const acceptAlteration = asyncHandler(async (req, res, next) => {
  const { leaveId } = req.params;
  const facultyId = req.user.faculty_id;
  const departmentId = req.user.department_id;
  const isDeptAdmin = req.user.role === 'department-admin';

  try {
    const leave = await Leave.findByPk(leaveId);

    if (!leave) {
      return next(new ErrorResponse('Leave request not found', 404));
    }

    // Allow either: the designated substitute faculty OR the department HOD/admin
    const isSubstitute = leave.substitute_faculty_id === facultyId;
    if (!isSubstitute && !isDeptAdmin) {
      return next(new ErrorResponse('Not authorized to accept this request', 403));
    }

    // If dept-admin, verify the leave belongs to their department
    if (isDeptAdmin && leave.departmentId && Number(leave.departmentId) !== Number(departmentId)) {
      return next(new ErrorResponse('Not authorized to manage leave from another department', 403));
    }

    // Verify request is still awaiting substitute response
    const isAlreadyActioned =
      (leave.substitute_approval_status === 'approved' || leave.substitute_approval_status === 'rejected') ||
      ['substitute_approved', 'substitute_rejected', 'hod_approved', 'approved', 'rejected'].includes(leave.overall_status);
    if (isAlreadyActioned) {
      return next(new ErrorResponse('This request is no longer pending', 400));
    }

    // The actor who approves — for HOD acceptance, record the substitute's id in the substitutes table
    const substituteId = leave.substitute_faculty_id;

    // STEP 1: Update Leave status — substitute accepted, now awaiting HOD leave approval
    leave.overall_status = 'substitute_approved';
    leave.substitute_approval_status = 'approved';
    leave.substitute_approval_date = new Date();
    await leave.save();

    // Update FacultySubstitutes — use substituteId (not acting user) so HOD acceptance also records correctly
    const [updatedRows] = await FacultySubstitutes.update(
      {
        status: 'approved',
        approved_by: isDeptAdmin ? facultyId : substituteId,
        approval_date: new Date(),
      },
      {
        where: {
          leave_id: leaveId,
          substitute_faculty_id: substituteId,
        },
      }
    );

    // If no existing record (e.g. leave was submitted via old flow without pre-creating the substitutes row), create one
    if (updatedRows === 0) {
      await FacultySubstitutes.create({
        faculty_id: leave.applicantId,
        substitute_faculty_id: substituteId,
        start_date: leave.startDate,
        end_date: leave.endDate,
        reason: leave.reason,
        leave_id: parseInt(leaveId),
        status: 'approved',
        approved_by: isDeptAdmin ? facultyId : substituteId,
        approval_date: new Date(),
        requested_by: leave.applicantId,
      });
    }

    // STEP 2: Notify Timetable Incharge and original faculty
    const leaveDeptId = leave.departmentId || departmentId;

    const timetableMaster = await TimetableMaster.findOne({
      where: {
        department_id: leaveDeptId,
        status: 'active',
      },
      attributes: ['id', 'timetable_incharge_id', 'class_id'],
    });

    const substituteFacultyInfo = await Faculty.findByPk(substituteId, {
      attributes: ['Name'],
    });

    const applicantFaculty = await Faculty.findByPk(leave.applicantId, {
      attributes: ['Name'],
    });

    const startStr = new Date(leave.startDate).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
    });

    const endStr = new Date(leave.endDate).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
    });

    const substituteName = substituteFacultyInfo?.Name || 'Substitute Faculty';
    const acceptorLabel = isDeptAdmin ? `HOD (on behalf of ${substituteName})` : substituteName;

    const notificationData = {
      recipientType: 'faculty',
      departmentId: leaveDeptId,
      senderId: facultyId,
      senderName: substituteName,
      leaveId: leaveId,
      facultyName: substituteName,
      type: 'alteration_accepted',
      title: `Substitution Accepted — HOD Approval Required`,
      message: `${acceptorLabel} has accepted the substitution for ${applicantFaculty?.Name || 'faculty'}'s ${leave.leaveType} leave (${startStr} to ${endStr}). The leave request is now pending HOD approval.`,
      isRead: false,
    };

    // Notify original (absent) faculty that substitute accepted
    await LeaveNotification.create({
      ...notificationData,
      recipientId: leave.applicantId,
      type: 'alteration_accepted',
      title: `Substitution Confirmed — Awaiting HOD Approval`,
      message: `${substituteName} has confirmed as your substitute for your ${leave.leaveType} leave (${startStr} to ${endStr}). Your leave request has been forwarded to the HOD for approval.`,
    });

    // Notify Timetable Incharge (informational)
    if (timetableMaster && timetableMaster.timetable_incharge_id) {
      await LeaveNotification.create({
        ...notificationData,
        recipientId: timetableMaster.timetable_incharge_id,
        message: notificationData.message + ' Once HOD approves, please apply the timetable alteration.',
      });
    }

    // STEP 3: Notify Department Admin(s) that substitution is confirmed and leave awaits their approval
    const deptAdmins = await Faculty.findAll({
      where: {
        department_id: leaveDeptId,
        role_id: 7, // Dept Admin / HOD
        status: 'active',
      },
      attributes: ['faculty_id'],
    });

    for (const admin of deptAdmins) {
      await LeaveNotification.create({
        ...notificationData,
        recipientId: admin.faculty_id,
        type: 'hod_approval_required',
        title: `Leave Approval Required — Substitute Confirmed`,
        message: `${substituteName} has confirmed as substitute for ${applicantFaculty?.Name || 'a faculty'}'s ${leave.leaveType} leave (${startStr} to ${endStr}). Please review and approve or reject the leave application.`,
      });
    }

    res.status(200).json({
      success: true,
      message: 'Substitution accepted. HOD has been notified for leave approval.',
      data: {
        leaveId: leave.id,
        status: leave.overall_status,
      },
    });
  } catch (error) {
    console.error('[acceptAlteration] Error:', error.message);
    return next(new ErrorResponse(`Error accepting request: ${error.message}`, 500));
  }
});

/**
 * @desc    Substitute faculty rejects an alteration request
 * @route   PATCH /api/v1/faculty/alteration/:leaveId/reject
 * @access  Private (Faculty - Substitute)
 */
export const rejectAlteration = asyncHandler(async (req, res, next) => {
  const { leaveId } = req.params;
  const { rejection_reason } = req.body;
  const facultyId = req.user.faculty_id;
  const departmentId = req.user.department_id;
  const isDeptAdmin = req.user.role === 'department-admin';

  try {
    const leave = await Leave.findByPk(leaveId);

    if (!leave) {
      return next(new ErrorResponse('Leave request not found', 404));
    }

    // Allow either: the designated substitute faculty OR the department HOD/admin
    const isSubstitute = leave.substitute_faculty_id === facultyId;
    if (!isSubstitute && !isDeptAdmin) {
      return next(new ErrorResponse('Not authorized to reject this request', 403));
    }

    // If dept-admin, verify the leave belongs to their department
    if (isDeptAdmin && leave.departmentId && Number(leave.departmentId) !== Number(departmentId)) {
      return next(new ErrorResponse('Not authorized to manage leave from another department', 403));
    }

    // Verify request is still awaiting substitute response
    const isAlreadyActioned =
      (leave.substitute_approval_status === 'approved' || leave.substitute_approval_status === 'rejected') ||
      ['substitute_approved', 'substitute_rejected', 'hod_approved', 'approved', 'rejected'].includes(leave.overall_status);
    if (isAlreadyActioned) {
      return next(new ErrorResponse('This request is no longer pending', 400));
    }

    const substituteId = leave.substitute_faculty_id;

    // STEP 1: Update Leave status
    leave.overall_status = 'substitute_rejected';
    leave.substitute_approval_status = 'rejected';
    leave.substitute_approval_date = new Date();
    leave.substitute_rejection_reason = rejection_reason || null;
    await leave.save();

    // Update FacultySubstitutes — use substituteId so the record is correctly identified
    const [updatedRows] = await FacultySubstitutes.update(
      {
        status: 'rejected',
        approval_date: new Date(),
      },
      {
        where: {
          leave_id: leaveId,
          substitute_faculty_id: substituteId,
        },
      }
    );

    // If no existing record, create one with rejected status
    if (updatedRows === 0) {
      await FacultySubstitutes.create({
        faculty_id: leave.applicantId,
        substitute_faculty_id: substituteId,
        start_date: leave.startDate,
        end_date: leave.endDate,
        reason: leave.reason,
        leave_id: parseInt(leaveId),
        status: 'rejected',
        approval_date: new Date(),
        requested_by: leave.applicantId,
      });
    }

    // STEP 2: Notify Original Faculty
    const leaveDeptId = leave.departmentId || departmentId;
    const substituteFacultyInfo = await Faculty.findByPk(substituteId, {
      attributes: ['Name'],
    });

    const applicantFaculty = await Faculty.findByPk(leave.applicantId, {
      attributes: ['Name'],
    });

    const substituteName = substituteFacultyInfo?.Name || 'Substitute Faculty';
    const reasonText = rejection_reason ? ` Reason: ${rejection_reason}` : '';
    const rejectorLabel = isDeptAdmin ? `HOD (on behalf of ${substituteName})` : substituteName;

    await LeaveNotification.create({
      recipientId: leave.applicantId,
      recipientType: 'faculty',
      departmentId: leaveDeptId,
      senderId: facultyId,
      senderName: substituteName,
      leaveId: leaveId,
      facultyName: applicantFaculty?.Name || 'Faculty',
      type: 'alteration_rejected',
      title: `Substitution Request Rejected`,
      message: `${rejectorLabel} has rejected the substitution request for your ${leave.leaveType} leave.${reasonText} Please select another faculty to substitute.`,
      isRead: false,
    });

    res.status(200).json({
      success: true,
      message: 'Substitution request rejected. Original faculty has been notified.',
      data: {
        leaveId: leave.id,
        status: leave.overall_status,
      },
    });
  } catch (error) {
    console.error('[rejectAlteration] Error:', error.message);
    return next(new ErrorResponse(`Error rejecting request: ${error.message}`, 500));
  }
});

/**
 * @desc    Check if a faculty can be contacted as substitute
 * @route   GET /api/v1/faculty/alteration/check-faculty/:facultyId
 * @access  Private (Faculty)
 */
export const checkFacultyAvailability = asyncHandler(async (req, res, next) => {
  const { facultyId: targetFacultyId } = req.params;

  try {
    const faculty = await Faculty.findByPk(targetFacultyId, {
      attributes: ['faculty_id', 'Name', 'email', 'status', 'department_id'],
    });

    if (!faculty) {
      return next(new ErrorResponse('Faculty not found', 404));
    }

    // Check if faculty is active
    const isAvailable = faculty.status === 'active';

    res.status(200).json({
      success: true,
      available: isAvailable,
      data: {
        faculty_id: faculty.faculty_id,
        name: faculty.Name,
        email: faculty.email,
        status: faculty.status,
      },
    });
  } catch (error) {
    console.error('[checkFacultyAvailability] Error:', error.message);
    return next(new ErrorResponse(`Error checking faculty: ${error.message}`, 500));
  }
});

/**
 * @desc    Get list of colleagues in the same department for substitute selection
 * @route   GET /api/v1/faculty/alteration/department-colleagues
 * @access  Private (Faculty)
 */
export const getDepartmentColleagues = asyncHandler(async (req, res, next) => {
  const departmentId = req.user.department_id;
  const facultyId = req.user.faculty_id;

  try {
    const colleagues = await Faculty.findAll({
      where: {
        department_id: departmentId,
        faculty_id: { [Op.ne]: facultyId }, // Exclude self
        status: 'active',
        role_id: 5, // Faculty role
      },
      attributes: ['faculty_id', 'Name', 'email', 'phone_number'],
      order: [['Name', 'ASC']],
    });

    res.status(200).json({
      success: true,
      count: colleagues.length,
      data: colleagues,
    });
  } catch (error) {
    console.error('[getDepartmentColleagues] Error:', error.message);
    return next(new ErrorResponse(`Error fetching colleagues: ${error.message}`, 500));
  }
});

/**
 * @desc    Get substitute faculty who teach same classes as current faculty or a specific class/subject
 * @route   GET /api/v1/faculty/leave-management/class-teachers
 * @access  Private (Faculty)
 */
export const getSubstitutesByClasses = asyncHandler(async (req, res, next) => {
  const facultyId = req.user.faculty_id;
  const academicYear = req.query.academic_year;
  const semester = req.query.semester ? parseInt(req.query.semester, 10) : null;
  const classId = req.query.class_id ? parseInt(req.query.class_id, 10) : null;
  const subjectId = req.query.subject_id ? parseInt(req.query.subject_id, 10) : null;

  try {
    let targetSubjectIds = [];
    let targetClassIds = [];

    // If explicit class+subject are supplied, validate mapping and use that
    if (classId && subjectId) {
      const mapping = await SubjectClassMapping.findOne({
        where: {
          class_id: classId,
          subject_id: subjectId,
          status: 'active',
          ...(academicYear ? { academic_year: academicYear } : {}),
          ...(semester ? { semester } : {}),
        },
      });

      if (!mapping) {
        // mapping not found does not mean no substitute; still attempt by assignment as fallback
        console.log('[getSubstitutesByClasses] No subject-class mapping found, still searching by assignment for class+subject.');
      }

      targetSubjectIds = [subjectId];
      targetClassIds = [classId];

    } else if (classId) {
      // If classId is provided, use subjects mapped to that class
      const mappings = await SubjectClassMapping.findAll({
        where: {
          class_id: classId,
          status: 'active',
          ...(academicYear ? { academic_year: academicYear } : {}),
        },
        attributes: ['subject_id'],
        raw: true,
      });

      targetSubjectIds = [...new Set(mappings.map((m) => m.subject_id).filter(Boolean))];
      targetClassIds = [classId];

    } else if (subjectId) {
      // If only subjectId is provided, the class context may vary; still use this subject
      targetSubjectIds = [subjectId];

      const mappings = await SubjectClassMapping.findAll({
        where: {
          subject_id: subjectId,
          status: 'active',
          ...(academicYear ? { academic_year: academicYear } : {}),
        },
        attributes: ['class_id'],
        raw: true,
      });
      targetClassIds = [...new Set(mappings.map((m) => m.class_id).filter(Boolean))];
    }

    // If no explicit class/subject input, derive from current faculty assignments
    if (targetSubjectIds.length === 0) {
      const assignmentWhere = {
        faculty_id: facultyId,
        status: 'active',
        ...(academicYear ? { academic_year: academicYear } : {}),
      };

      const myAssignments = await FacultySubjectAssignment.findAll({
        where: assignmentWhere,
        attributes: ['subject_id', 'class_id'],
        raw: true,
      });

      targetSubjectIds = [...new Set(myAssignments.map((a) => a.subject_id).filter(Boolean))];
      targetClassIds = [...new Set(myAssignments.map((a) => a.class_id).filter(Boolean))];

      // fallback using timetable slots if no assignments
      if (targetSubjectIds.length === 0) {
        try {
          const slotAssignments = await TimetableMasterSlots.findAll({
            where: {
              faculty_id: facultyId,
            },
            include: [
              {
                model: TimetableMaster,
                as: 'master',
                where: {
                  status: 'active',
                  ...(academicYear ? { academic_year: academicYear } : {}),
                },
                required: true,
                attributes: ['class_id'],
              },
            ],
            attributes: ['subject_id'],
            raw: false,
          });

          targetSubjectIds = [...new Set(slotAssignments.map((a) => a.subject_id).filter(Boolean))];
          targetClassIds = [...new Set(slotAssignments.map((a) => a.master?.class_id).filter(Boolean))];
        } catch (slotErr) {
          console.warn('[getSubstitutesByClasses] slot lookup failed:', slotErr.message);
        }
      }
    }

    if (targetSubjectIds.length === 0) {
      // Fallback: return department faculty so leave reassign dropdown is populated
      const deptId = req.user.department_id || req.user.departmentId;
      const deptColleagues = await Faculty.findAll({
        where: {
          ...(deptId ? { department_id: deptId } : {}),
          faculty_id: { [Op.ne]: facultyId },
          status: 'active',
        },
        attributes: ['faculty_id', 'Name', 'email', 'phone_number', 'designation'],
      });
      return res.status(200).json({ success: true, count: deptColleagues.length, data: deptColleagues });
    }

    // CORE: strict filter by class+subject (if provided), fallback to derived targets only
    const assignmentFilter = {
      status: 'active',
      faculty_id: { [Op.ne]: facultyId },
    };

    if (classId && subjectId) {
      assignmentFilter.class_id = classId;
      assignmentFilter.subject_id = subjectId;
    } else if (classId) {
      assignmentFilter.class_id = classId;
      if (targetSubjectIds.length > 0) assignmentFilter.subject_id = { [Op.in]: targetSubjectIds };
    } else if (subjectId) {
      assignmentFilter.subject_id = subjectId;
      if (targetClassIds.length > 0) assignmentFilter.class_id = { [Op.in]: targetClassIds };
    } else {
      if (targetClassIds.length > 0) assignmentFilter.class_id = { [Op.in]: targetClassIds };
      if (targetSubjectIds.length > 0) assignmentFilter.subject_id = { [Op.in]: targetSubjectIds };
    }

    // restrict by academic year/semester if given
    if (academicYear) {
      assignmentFilter.academic_year = academicYear;
    }
    if (semester) {
      assignmentFilter.semester = semester;
    }

    console.log('[getSubstitutesByClasses] assignmentFilter', assignmentFilter);

    let colleagues = await FacultySubjectAssignment.findAll({
      where: assignmentFilter,
      include: [
        {
          model: Faculty,
          as: 'faculty',
          attributes: ['faculty_id', 'Name', 'email', 'phone_number', 'designation'],
          required: true,
        },
        {
          model: Subject,
          as: 'subject',
          attributes: ['id', 'subject_name', 'subject_code'],
          required: false,
        },
      ],
      raw: false,
      subQuery: false,
    });

    // If no explicit substitutes exist, do not broaden to full department (strict behavior required)
    if (colleagues.length === 0) {
      console.log('[getSubstitutesByClasses] no assignment match found; returning empty list for class/subject criteria');
    }

    // fallback 2: if still empty and class-specific mapping exists, use class-only (all subjects) to find any assigned faculty for that class
    if (colleagues.length === 0 && classId) {
      const fallbackFilter = {
        class_id: classId,
        status: 'active',
        faculty_id: { [Op.ne]: facultyId },
      };
      if (academicYear) fallbackFilter.academic_year = academicYear;
      if (semester) fallbackFilter.semester = semester;
      colleagues = await FacultySubjectAssignment.findAll({
        where: fallbackFilter,
        include: [
          {
            model: Faculty,
            as: 'faculty',
            attributes: ['faculty_id', 'Name', 'email', 'phone_number', 'designation'],
            required: true,
          },
          {
            model: Subject,
            as: 'subject',
            attributes: ['id', 'subject_name', 'subject_code'],
            required: false,
          },
        ],
        raw: false,
        subQuery: false,
      });
    }

    console.log('[getSubstitutesByClasses] final raw colleagues count before dedup', colleagues.length);

    // If still no substitutes found from matching class/subject, fall back to department are all active faculty except self
    if (colleagues.length === 0) {
      console.log('[getSubstitutesByClasses] no matches; falling back to all department faculty except self');
      const deptColleagues = await Faculty.findAll({
        where: {
          department_id: req.user.department_id,
          faculty_id: { [Op.ne]: facultyId },
          status: 'active',
          role_id: 5,
        },
        attributes: ['faculty_id', 'Name', 'email', 'phone_number', 'designation'],
      });
      colleagues = deptColleagues.map((f) => ({
        faculty: f,
        subject: null,
      }));
    }

    // De-duplicate by faculty_id and aggregate subjects
    const uniqueFaculty = {};
    const facultySubjects = {};
    colleagues.forEach((assignment) => {
      const f = assignment.faculty;
      if (!f) return;

      const facultyIdKey = f.faculty_id;
      if (!uniqueFaculty[facultyIdKey]) {
        uniqueFaculty[facultyIdKey] = {
          faculty_id: f.faculty_id,
          Name: f.Name,
          email: f.email,
          phone_number: f.phone_number,
          designation: f.designation,
        };
        facultySubjects[facultyIdKey] = [];
      }

      if (assignment.subject) {
        const subjectData = {
          subject_id: assignment.subject.id,
          subject_name: assignment.subject.subject_name,
          subject_code: assignment.subject.subject_code,
        };
        if (!facultySubjects[facultyIdKey].find((s) => s.subject_id === subjectData.subject_id)) {
          facultySubjects[facultyIdKey].push(subjectData);
        }
      }
    });

    const result = Object.values(uniqueFaculty).map((faculty) => ({
      ...faculty,
      matching_subjects: facultySubjects[faculty.faculty_id]?.length || 0,
      subjects: facultySubjects[faculty.faculty_id] || [],
    }));

    const responsePayload = {
      success: true,
      count: result.length,
      data: result,
    };

    if (req.query.debug === 'true') {
      responsePayload.debug = {
        classId,
        subjectId,
        academicYear,
        targetSubjectIds,
        targetClassIds,
        colleagueCount: result.length,
      };
    }

    res.status(200).json(responsePayload);
  } catch (error) {
    console.error('[getSubstitutesByClasses] Error:', error.message);
    try {
      const deptId = req.user?.department_id || req.user?.departmentId;
      const deptColleagues = await Faculty.findAll({
        where: {
          ...(deptId ? { department_id: deptId } : {}),
          faculty_id: { [Op.ne]: req.user?.faculty_id || req.user?.id },
          status: 'active',
        },
        attributes: ['faculty_id', 'Name', 'email', 'phone_number', 'designation'],
      });
      return res.status(200).json({ success: true, count: deptColleagues.length, data: deptColleagues });
    } catch {
      return res.status(200).json({ success: true, count: 0, data: [] });
    }
  }
});
