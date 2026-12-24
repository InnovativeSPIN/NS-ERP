import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { models } from '../../models/index.js';
import { Op } from 'sequelize';
import path from 'path';

import {
    notifyStudentLeaveEvent,
    notifyFacultyApprovalPending,
    notifyDeptAdminApprovalPending,
    tellStaff
} from '../notification.controller.js';
import { limit, leaveSql, leaveVisible, roleKey } from '../../utils/pastRecords.js';
import { todayIST } from '../../utils/expireLeaves.js';
import { Signature } from '../../models/StaffLeaveForm.model.js';
// Models destructured inside functions to avoid circularity

/**
 * ==============================================================
 * STUDENT LEAVE - MULTI-LEVEL APPROVAL WORKFLOW
 * ==============================================================
 * Flow: Student → Mentor → Class Incharge → HOD → Approved
 * An approved leave is cancelled only when the HOD agrees.
 */

// @desc   Student submits leave application
// @route  POST /api/v1/student-leaves/approvals/submit
// @access Private/Student
export const submitLeaveApplication = asyncHandler(async (req, res, next) => {
    const { Student, StudentLeave } = models;
    const studentId = req.user.id;

    try {
        if (process.env.NODE_ENV === 'development') {
            console.log('\n[SUBMIT LEAVE APP] START'.blue.bold);
            console.log('[SUBMIT-APP] headers:', req.header('content-type'));
            console.log('[SUBMIT-APP] body:', JSON.stringify(req.body, null, 2));
            console.log('[SUBMIT-APP] file (multer):', req.file ? `id: ${req.file.fieldname}, name: ${req.file.filename}` : 'NONE');
            console.log('[SUBMIT-APP] files (fileupload):', req.files ? Object.keys(req.files) : 'NONE');
        }

        // Fetch student details to get classId
        const student = await Student.findByPk(studentId);
        if (!student) {
            console.error('[SUBMIT LEAVE APP] Student not found ID:', studentId);
            return next(new ErrorResponse('Student not found in database', 404));
        }

        const { leaveType, leaveSubType, startDate, endDate, totalDays, reason, recipient } = req.body;

        // Basic Validation
        if (!startDate || !endDate || !reason) {
            console.error('[SUBMIT-APP] VALIDATION FAILED: Missing dates or reason');
            return next(new ErrorResponse('Please provide all required fields: startDate, endDate, and reason.', 400));
        }
        if (String(endDate).slice(0, 10) < todayIST()) return next(new ErrorResponse('That leave date is already over. Choose today or a later day.', 400));

        const classId = student.classId;
        if (!classId && process.env.NODE_ENV === 'development') {
            console.warn('[SUBMIT-APP] WARNING: Student class not assigned in profile'.yellow);
        }

        // Determine IDs based on recipient selection and system assignments
        // Approvers lookup helper is used here
        const approvers = await getTimetableApprovers(classId || 0, student.departmentId);
        console.log('[SUBMIT-APP] Timetable Approvers:', JSON.stringify(approvers, null, 2));

        // Map "Personal Leave" etc to clean ENUMs if needed for the database
        let finalLeaveType = 'Casual';
        const allowedTypes = ['Medical', 'Casual', 'On-Duty', 'Special', 'Personal', 'Earned', 'Other'];
        
        const incomingType = (leaveType || 'Casual').toString().trim();
        const incomingSub = (leaveSubType || '').toString().trim();

        // 1. Try to find match in main leaveType
        let found = allowedTypes.find(t => incomingType.includes(t));
        if (!found && incomingSub) {
            // 2. Try to find match in subType
            found = allowedTypes.find(t => incomingSub.includes(t));
        }
        
        finalLeaveType = found || 'Casual';

        let assignedClassInchargeId = null;
        let assignedDeptAdminId = approvers.hod_id;

        if (recipient === 'Faculty Advisor') {
            assignedClassInchargeId = approvers.asst_coordinator_id || approvers.class_coordinator_id;
        } else {
            assignedClassInchargeId = approvers.class_coordinator_id;
        }

        // Attachment path extraction - store the full relative web URL for unambiguous access
        let imageFilename = null;
        if (req.file) {
            // Store as full relative web path so it can be served directly without guessing
            imageFilename = `/uploads/students/${req.file.filename}`;
        } else if (req.files && req.files.attachment) {
            const legacyName = `legacy_upload_${Date.now()}_${req.files.attachment.name}`;
            // Move it if express-fileupload actually caught it
            const uploadPath = path.join(process.cwd(), 'public', 'uploads', 'students', legacyName);
            await req.files.attachment.mv(uploadPath);
            imageFilename = `/uploads/students/${legacyName}`;
        } else {
            imageFilename = req.body.attachment || null;
        }

        console.log('[SUBMIT-APP] Creating database record with leaveType:', finalLeaveType);
        const leave = await StudentLeave.create({
            studentId,
            classId: classId || null,
            leaveType: finalLeaveType,
            leaveSubType: incomingSub || null,
            startDate,
            endDate,
            totalDays: parseFloat(totalDays) || 1,
            reason,
            attachment: imageFilename,
            submitted_to: recipient === 'Faculty Advisor' ? recipient : 'Class Incharge',
            overall_status: 'pending',
            class_incharge_approval_status: 'pending',
            department_admin_approval_status: 'pending',
            class_incharge_id: assignedClassInchargeId,
            department_admin_id: assignedDeptAdminId
        });
        console.log('[SUBMIT-APP] SUCCESS. Application ID:', leave.id);

        // Notify student of submission
        try {
            await notifyStudentLeaveEvent('leave_submitted', {
                userId: studentId,
                entityId: leave.id,
                relatedData: { leaveType: leave.leaveType, leaveSubType, totalDays }
            });
        } catch (nErr) { console.error('[SUBMIT-APP-NOTIFICATION] Student Error:', nErr.message); }

        // Notify the primary recipient (CI or HOD)
        try {
            const primaryId = leave.mentor_approval_status === 'pending' ? leave.mentor_id : assignedClassInchargeId;
            if (primaryId) {
                await notifyFacultyApprovalPending({
                    facultyId: primaryId,
                    studentName: `${student.firstName} ${student.lastName}`,
                    leaveType: leave.leaveType,
                    totalDays,
                    entityId: leave.id
                });
            }
        } catch (nErr) { console.error('[SUBMIT-APP-NOTIFICATION] Approver Error:', nErr.message); }

        res.status(201).json({
            success: true,
            message: 'Leave application submitted successfully',
            data: leave
        });
    } catch (error) {
        console.error('[SUBMIT-APP] FATAL ERROR:'.red.bold, error.message);
        console.error(error.stack);
        return next(new ErrorResponse(error.message, 500));
    }
});

// @desc   Get approvers for a class via timetable_master
const getTimetableApprovers = async (classId, departmentId) => {
    const { TimetableMaster } = models;
    try {
        const timetable = await TimetableMaster.findOne({
            where: { class_id: classId, status: { [Op.in]: ['draft', 'active'] } },
            attributes: ['class_coordinator_id', 'asst_coordinator_id', 'hod_id']
        });

        // The department's current HOD; the one saved on the timetable only if none is assigned
        const hod_id = await getDepartmentAdminId(departmentId) || timetable?.hod_id || null;

        return {
            class_coordinator_id: timetable?.class_coordinator_id || null,
            asst_coordinator_id: timetable?.asst_coordinator_id || null,
            hod_id: hod_id
        };
    } catch (error) {
        return { class_coordinator_id: null, asst_coordinator_id: null, hod_id: null };
    }
};

const PERSON = ['id', 'firstName', 'lastName', 'rollNumber', 'studentId'];
const nameOf = (person) => `${person?.firstName || ''} ${person?.lastName || ''}`.trim() || 'A student';
const seatedAt = (leave, facultyId) => [leave.mentor_id, leave.class_incharge_id, leave.department_admin_id].includes(facultyId);
const isHodOf = async (facultyId, leave) => leave.department_admin_id === facultyId || (leave.class ? checkIfDepartmentAdmin(facultyId, leave.class.department_id) : false);
const withPeople = () => [{ model: models.Student, as: 'student', attributes: PERSON }, { model: models.Class, as: 'class' }];

// Each step: its columns, who may answer, the step that must be done first, and who comes next
const STAGES = {
    mentor: { column: 'mentor', word: 'mentor', may: (id, leave) => leave.mentor_id === id },
    'class-incharge': { column: 'class_incharge', word: 'class incharge', after: 'mentor', may: async (id, leave) => leave.class_incharge_id === id || checkIfClassIncharge(id, leave.classId) },
    'dept-admin': { column: 'department_admin', word: 'HOD', after: 'class_incharge', may: isHodOf },
};

/** One step's answer. Every route that approves or rejects a student leave comes here. */
export const decideStage = (stageOf) => asyncHandler(async (req, res, next) => {
    const { stage, action, remarks } = stageOf(req);
    const step = STAGES[stage];
    if (!step || !['approved', 'rejected'].includes(action)) return next(new ErrorResponse('Invalid action', 400));
    const facultyId = req.user.faculty_id;
    const leave = await models.StudentLeave.findByPk(req.params.id, { include: withPeople() });
    if (!leave) return next(new ErrorResponse('Leave request not found', 404));
    if (!facultyId || !await step.may(facultyId, leave)) return next(new ErrorResponse('You are not authorized to approve this leave', 403));
    if (leave.overall_status === 'cancelled') return next(new ErrorResponse('This leave is cancelled, so it cannot be approved', 400));
    if (leave.overall_status !== 'pending' || leave[`${step.column}_approval_status`] !== 'pending') return next(new ErrorResponse('This leave has already been decided', 400));
    if (step.after && leave[`${step.after}_approval_status`] !== 'approved') {
        return next(new ErrorResponse(`The ${step.after === 'mentor' ? 'mentor' : 'class incharge'} has not approved this leave yet`, 400));
    }

    const hodId = stage === 'class-incharge' && await getDepartmentAdminId(leave.class?.department_id || 0);
    // a leave applied for before the incharge was saved with it
    const incharge = stage === 'mentor' && !leave.class_incharge_id
        && await models.ClassIncharge.findOne({ where: { class_id: leave.classId || 0, status: 'active' }, order: [['id', 'DESC']] });
    await leave.update({
        ...(incharge ? { class_incharge_id: incharge.faculty_id } : {}),
        [`${step.column}_approval_status`]: action,
        [`${step.column}_id`]: facultyId,
        [`${step.column}_remarks`]: String(remarks || '').trim().slice(0, 500) || null,
        [`${step.column}_approval_date`]: new Date(),
        ...(hodId ? { department_admin_id: hodId } : {}),
        ...(action === 'rejected' ? { overall_status: 'rejected' } : stage === 'dept-admin' ? { overall_status: 'approved' } : {}),
    });

    const approverName = req.user.Name || req.user.name;
    const event = action === 'rejected' ? 'leave_rejected' : { mentor: 'leave_approved_by_mentor', 'class-incharge': 'leave_approved_by_ci', 'dept-admin': 'leave_approved' }[stage];
    await notifyStudentLeaveEvent(event, { userId: leave.studentId, entityId: leave.id, relatedData: { leaveType: leave.leaveType, approverName, remarks } });
    if (action === 'approved' && stage === 'mentor' && leave.class_incharge_id) {
        await notifyFacultyApprovalPending({ facultyId: leave.class_incharge_id, studentName: nameOf(leave.student), leaveType: leave.leaveType, totalDays: leave.totalDays, entityId: leave.id });
    }
    if (action === 'approved' && stage === 'class-incharge' && leave.department_admin_id) {
        await notifyDeptAdminApprovalPending({ facultyId: leave.department_admin_id, studentName: nameOf(leave.student), leaveType: leave.leaveType, classInchargeName: approverName || 'the class incharge', entityId: leave.id });
    }
    res.status(200).json({ success: true, message: `Leave ${action} by ${step.word}`, data: leave });
});

const span = (leave) => (leave.startDate === leave.endDate ? leave.startDate : `${leave.startDate} to ${leave.endDate}`);

// @desc   Student asks the HOD to cancel an approved leave
// @route  POST /api/v1/student-leaves/approvals/:id/cancel-request
export const requestCancellation = asyncHandler(async (req, res, next) => {
    const leave = await models.StudentLeave.findOne({ where: { id: req.params.id, studentId: req.user.id }, include: withPeople() });
    if (!leave) return next(new ErrorResponse('Leave application not found', 404));
    if (leave.overall_status !== 'approved') return next(new ErrorResponse('Only an approved leave needs the HOD to cancel it', 400));
    if (leave.endDate < todayIST()) return next(new ErrorResponse('This leave is already over', 400));
    if (leave.cancel_status === 'requested') return next(new ErrorResponse('The HOD already has your cancellation request', 400));
    const reason = String(req.body?.reason || '').trim().slice(0, 500);
    if (!reason) return next(new ErrorResponse('Write why you want to cancel this approved leave', 400));
    // the HOD of today, who may not be the one who approved it
    const hodId = await getDepartmentAdminId(leave.class?.department_id || 0) || leave.department_admin_id;
    await leave.update({ cancel_status: 'requested', cancel_reason: reason, cancel_remarks: null, cancel_requested_at: new Date(), cancel_decided_at: null });
    if (hodId) await tellStaff(hodId, 'Leave cancellation request', `${nameOf(leave.student)} asks to cancel the approved leave of ${span(leave)}. Reason: ${reason}`, leave.id);
    res.status(200).json({ success: true, message: 'The HOD has your cancellation request', data: leave });
});

// @desc   Approved leaves whose students want them cancelled, for the HOD
// @route  GET /api/v1/student-leaves/approvals/pending/cancellations
export const getCancellationRequests = asyncHandler(async (req, res) => {
    const data = await models.StudentLeave.findAll({
        where: {
            cancel_status: 'requested', overall_status: 'approved',
            [Op.or]: [{ department_admin_id: req.user.faculty_id || 0 }, { '$class.department_id$': req.user.department_id || 0 }],
        },
        include: withPeople(),
        order: [['cancel_requested_at', 'ASC']]
    });
    res.status(200).json({ success: true, count: data.length, data });
});

// @desc   Every student leave of the HOD's department, with the step that waits for this HOD
// @route  GET /api/v1/student-leaves/approvals/department
export const getDepartmentLeaves = asyncHandler(async (req, res) => {
    const me = req.user.faculty_id || 0;
    const person = { attributes: ['Name'] };
    const rows = await models.StudentLeave.findAll({
        where: { [Op.or]: [{ '$class.department_id$': req.user.department_id || 0 }, { mentor_id: me }, { class_incharge_id: me }, { department_admin_id: me }] },
        include: [
            ...withPeople(),
            { model: models.Faculty, as: 'mentorApprover', ...person },
            { model: models.Faculty, as: 'classInchargeApprover', ...person },
            { model: models.Faculty, as: 'deptAdminApprover', ...person },
        ],
        order: [['createdAt', 'DESC']],
        limit: 1000 // ponytail: the newest 1000, pages when a department has more
    });
    const mine = new Set((await models.ClassIncharge.findAll({ where: { faculty_id: me, status: 'active' }, attributes: ['class_id'] })).map((c) => c.class_id));
    const waitingAs = (l) => {
        const hod = l.department_admin_id === me || l.class?.department_id === req.user.department_id;
        if (l.overall_status === 'approved') return l.cancel_status === 'requested' && hod ? 'cancellations' : null;
        if (l.overall_status !== 'pending') return null;
        if (l.mentor_approval_status === 'pending') return l.mentor_id === me ? 'mentor' : null;
        if (l.class_incharge_approval_status === 'pending') return l.class_incharge_id === me || mine.has(l.classId) ? 'class-incharge' : null;
        return l.department_admin_approval_status === 'pending' && hod ? 'dept-admin' : null;
    };
    res.set('Cache-Control', 'no-store');
    res.status(200).json({ success: true, data: rows.map((l) => ({ ...l.get({ plain: true }), waitingAs: waitingAs(l) })) });
});

// @desc   HOD agrees to or refuses a cancellation
// @route  PATCH /api/v1/student-leaves/approvals/:id/cancellation/:action
export const decideCancellation = asyncHandler(async (req, res, next) => {
    const { id, action } = req.params;
    if (!['approved', 'rejected'].includes(action)) return next(new ErrorResponse('Invalid action', 400));
    const leave = await models.StudentLeave.findByPk(id, { include: withPeople() });
    if (!leave) return next(new ErrorResponse('Leave request not found', 404));
    if (!await isHodOf(req.user.faculty_id, leave)) return next(new ErrorResponse('Only the HOD can answer this request', 403));
    if (leave.cancel_status !== 'requested' || leave.overall_status !== 'approved') return next(new ErrorResponse('No cancellation is waiting for this leave', 400));
    const agreed = action === 'approved';
    const remarks = String(req.body?.remarks || '').trim().slice(0, 500);
    if (!agreed && !remarks) return next(new ErrorResponse('Write why you are refusing the cancellation', 400));
    await leave.update({ cancel_status: agreed ? 'approved' : 'refused', cancel_remarks: remarks || null, cancel_decided_at: new Date(), ...(agreed ? { overall_status: 'cancelled' } : {}) });
    await notifyStudentLeaveEvent(agreed ? 'leave_cancelled' : 'leave_cancel_refused', { userId: leave.studentId, entityId: leave.id, relatedData: { leaveType: leave.leaveType, remarks, byHod: true } });
    // the others who approved it are told, once each
    if (agreed) {
        for (const person of new Set([leave.mentor_id, leave.class_incharge_id, leave.department_admin_id])) {
            if (person && person !== req.user.faculty_id) {
                await tellStaff(person, 'Student leave cancelled', `${nameOf(leave.student)} cancelled the leave of ${span(leave)} that you approved. Reason: ${leave.cancel_reason}`, leave.id);
            }
        }
    }
    res.status(200).json({ success: true, message: agreed ? 'Leave cancelled' : 'Cancellation refused', data: leave });
});

// @desc   Get pending leaves for class incharge to approve
// @route  GET /api/v1/student-leaves/pending/class-incharge
// @access Private/Faculty (Class Incharge)
export const getPendingLeavesForClassIncharge = asyncHandler(async (req, res, next) => {
    const facultyId = req.user.faculty_id;

    const { StudentLeave, Student, ClassIncharge, TimetableMaster } = models;

    // Strategy: find ALL class IDs where this faculty is a class incharge
    // Method 1: ClassIncharge table (direct assignment)
    const ciRecords = await ClassIncharge.findAll({
        where: { faculty_id: facultyId, status: 'active' },
        attributes: ['class_id']
    }).catch(() => []);

    // Method 2: TimetableMaster as class_coordinator or asst_coordinator
    const tmRecords = await TimetableMaster.findAll({
        where: {
            [Op.or]: [
                { class_coordinator_id: facultyId },
                { asst_coordinator_id: facultyId }
            ]
        },
        attributes: ['class_id']
    }).catch(() => []);

    const managedClassIds = [
        ...ciRecords.map(r => r.class_id),
        ...tmRecords.map(r => r.class_id)
    ].filter(Boolean);

    // Build OR condition: leaves directly assigned to this faculty OR leaves for any of their managed classes
    const whereCondition = {
        class_incharge_approval_status: 'pending',
        mentor_approval_status: 'approved',
        overall_status: 'pending',
        [Op.or]: [
            { class_incharge_id: facultyId },
            ...(managedClassIds.length > 0 ? [{ classId: managedClassIds }] : [])
        ]
    };

    const leaves = await StudentLeave.findAll({
        where: whereCondition,
        include: [{ model: Student, as: 'student', attributes: PERSON }, { model: models.Faculty, as: 'mentorApprover', attributes: ['Name'] }],
        order: [['createdAt', 'DESC']]
    });

    res.status(200).json({
        success: true,
        count: leaves.length,
        data: leaves
    });
});

// @desc   Get pending leaves for department admin to approve
// @route  GET /api/v1/student-leaves/pending/dept-admin
// @access Private/Faculty (Department Admin)
export const getPendingLeavesForDeptAdmin = asyncHandler(async (req, res, next) => {
    const facultyId = req.user.faculty_id;

    const { StudentLeave, Student, Faculty } = models;
    // Get leaves pending department admin approval where this faculty is the assigned admin
    const leaves = await StudentLeave.findAll({
        where: {
            department_admin_id: facultyId,
            class_incharge_approval_status: 'approved',
            department_admin_approval_status: 'pending',
            overall_status: 'pending'
        },
        include: [
            { model: Student, as: 'student', attributes: PERSON },
            { model: Faculty, as: 'mentorApprover', attributes: ['Name'] },
            { model: Faculty, as: 'classInchargeApprover', attributes: ['Name', 'email'] }
        ],
        order: [['createdAt', 'DESC']]
    });

    res.status(200).json({
        success: true,
        count: leaves.length,
        data: leaves
    });
});

// @desc   Get student's leave applications
// @route  GET /api/v1/student-leaves/my-applications
// @access Private/Student
export const getMyLeaveApplications = asyncHandler(async (req, res, next) => {
    const studentId = req.user.id;

    const { StudentLeave, Student, Faculty } = models;
    const leaves = await StudentLeave.findAll({
        where: limit(req.user, { studentId }, leaveSql(`\`${StudentLeave.name}\``)),
        include: [
            { model: Student, as: 'student' },
            { model: Faculty, as: 'mentorApprover', attributes: ['Name'] },
            { model: Faculty, as: 'classInchargeApprover', attributes: ['Name', 'email'] },
            { model: Faculty, as: 'deptAdminApprover', attributes: ['Name', 'email'] }
        ],
        order: [['createdAt', 'DESC']]
    });

    res.status(200).json({
        success: true,
        count: leaves.length,
        data: leaves
    });
});

const signatureOf = async (owner_type, owner_id) => (owner_id ? (await Signature.findOne({ where: { owner_type, owner_id } }))?.image || null : null);

// @desc   One leave with everything its form shows. For the student, those who approve it, and the Leave Admin.
// @route  GET /api/v1/student-leaves/approvals/:id
export const getLeaveDetails = asyncHandler(async (req, res, next) => {
    const { StudentLeave, Student, Class: ClassModel, Department, Faculty } = models;
    const leave = await StudentLeave.findByPk(req.params.id, {
        include: [
            // someone who has left the college since still has their form
            { model: Student.unscoped(), as: 'student', attributes: [...PERSON, 'departmentId'] },
            { model: ClassModel, as: 'class' },
            { model: Faculty, as: 'mentorApprover', attributes: ['Name'] },
            { model: Faculty, as: 'classInchargeApprover', attributes: ['Name'] },
            { model: Faculty, as: 'deptAdminApprover', attributes: ['Name'] }
        ]
    });
    const role = roleKey(req.user);
    const allowed = leave && (role === 'student' ? leave.studentId === req.user.id && await leaveVisible(req.user, leave.id)
        : role === 'leaveadmin' || (req.user.faculty_id && (seatedAt(leave, req.user.faculty_id) || await isHodOf(req.user.faculty_id, leave) || await checkIfClassIncharge(req.user.faculty_id, leave.classId))));
    if (!allowed) return next(new ErrorResponse('Leave application not found', 404));

    const data = leave.get({ plain: true });
    const department = await Department.findByPk(leave.class?.department_id || leave.student?.departmentId || 0);
    data.departmentName = department?.short_name || department?.full_name || '';
    // everyone who approved signs, once the leave is finally approved
    if (data.overall_status === 'approved') {
        data.signatures = {
            applicant: await signatureOf('student', data.studentId),
            mentor: await signatureOf('faculty', data.mentor_id),
            classIncharge: await signatureOf('faculty', data.class_incharge_id),
            hod: await signatureOf('faculty', data.department_admin_id),
        };
    }
    res.set('Cache-Control', 'no-store');
    res.status(200).json({ success: true, data });
});

// @desc   Cancel/withdraw leave application (student only - if pending)
// @route  DELETE /api/v1/student-leaves/:id
// @access Private/Student
export const withdrawLeave = asyncHandler(async (req, res, next) => {
    const leaveId = req.params.id;
    const studentId = req.user.id;

    const { StudentLeave } = models;
    const leave = await StudentLeave.findByPk(leaveId);
    if (!leave) {
        return next(new ErrorResponse('Leave application not found', 404));
    }

    if (leave.studentId !== studentId) {
        return next(new ErrorResponse('Unauthorized', 403));
    }

    if (leave.overall_status !== 'pending') {
        return next(new ErrorResponse('Can only withdraw pending applications', 400));
    }

    leave.overall_status = 'cancelled';
    await leave.save();

    res.status(200).json({
        success: true,
        message: 'Leave application withdrawn',
        data: leave
    });
});

export const checkIfClassIncharge = async (facultyId, classId) => {
    const { TimetableMaster, ClassIncharge } = models;
    const incharge = await ClassIncharge.findOne({
        where: { faculty_id: facultyId, class_id: classId, status: 'active' }
    });
    if (incharge) return true;

    const timetable = await TimetableMaster.findOne({
        where: { class_coordinator_id: facultyId, class_id: classId }
    });
    return !!timetable;
};

export const checkIfDepartmentAdmin = async (facultyId, departmentId) => {
    const { Faculty } = models;
    const admin = await Faculty.findOne({
        where: { faculty_id: facultyId, role_id: 7, department_id: departmentId }
    });
    return !!admin;
};

// Helper: Get department admin ID for a department
export const getDepartmentAdminId = async (departmentId) => {
    const { Faculty } = models;
    const admin = await Faculty.findOne({
        where: { role_id: 7, department_id: departmentId },
        attributes: ['faculty_id']
    });
    return admin?.faculty_id || null;
};

// @desc   Leaves waiting for the signed-in mentor
export const getPendingLeavesForMentor = asyncHandler(async (req, res) => {
    const { StudentLeave, Student } = models;
    const leaves = await StudentLeave.findAll({
        where: { mentor_id: req.user.faculty_id || 0, mentor_approval_status: 'pending', overall_status: 'pending' },
        include: [{ model: Student, as: 'student', attributes: PERSON }],
        order: [['createdAt', 'DESC']]
    });
    res.status(200).json({ success: true, count: leaves.length, data: leaves });
});

// @desc   Student leave this login has approved at the given stage
// @route  GET /api/v1/student-leaves/approvals/done/:stage
export const getApprovedByMe = asyncHandler(async (req, res, next) => {
    const columns = { mentor: ['mentor_id', 'mentor_approval_status'], 'class-incharge': ['class_incharge_id', 'class_incharge_approval_status'], 'dept-admin': ['department_admin_id', 'department_admin_approval_status'] }[req.params.stage];
    if (!columns) return next(new ErrorResponse('Invalid stage', 400));
    const data = await models.StudentLeave.findAll({
        where: { [columns[0]]: req.user.faculty_id || 0, [columns[1]]: 'approved' },
        include: [{ model: models.Student, as: 'student', attributes: PERSON }],
        order: [['createdAt', 'DESC']],
        limit: 100
    });
    res.status(200).json({ success: true, data });
});
