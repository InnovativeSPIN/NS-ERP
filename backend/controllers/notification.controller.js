import { hourNames } from '../utils/hourLabels.js';
import { parseDateOnly, todayLocal, weekdayOf } from '../utils/dates.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { models, sequelize } from '../models/index.js';
import { Op } from 'sequelize';
import { PushSubscription, DeviceToken, endpointHash, isPushEndpoint, publicKey, sameStaff } from '../utils/webPush.js';
import { sessionOfRequest } from '../utils/sessions.js';
const { StudentNotification } = models;

/**
 * ==============================================================
 * NOTIFICATION MANAGEMENT SYSTEM
 * ==============================================================
 * Handles creation and management of notifications for:
 * - Student leave approvals
 * - Faculty leave approvals
 * - Administrative alerts
 */

export const getNotifications = asyncHandler(async (req, res, next) => {
    const userId = req.user.id;
    const limit = req.query.limit ? parseInt(req.query.limit) : 20;
    const offset = req.query.offset ? parseInt(req.query.offset) : 0;

    const notifications = await StudentNotification.findAndCountAll({
        where: { studentId: userId },
        order: [['createdAt', 'DESC']],
        limit,
        offset
    });

    res.status(200).json({
        success: true,
        total: notifications.count,
        count: notifications.rows.length,
        data: notifications.rows
    });
});

export const getUnreadCount = asyncHandler(async (req, res, next) => {
    const userId = req.user.id;

    const count = await StudentNotification.count({
        where: { studentId: userId, isRead: false }
    });

    res.status(200).json({
        success: true,
        unreadCount: count
    });
});

// @desc   Mark notification as read
// @route  PATCH /api/v1/notifications/:id/read
// @access Private
export const markAsRead = asyncHandler(async (req, res, next) => {
    const notificationId = req.params.id;
    const userId = req.user.id;

    const notification = await StudentNotification.findByPk(notificationId);
    if (!notification) {
        return next(new ErrorResponse('Notification not found', 404));
    }

    if (notification.studentId !== userId) {
        return next(new ErrorResponse('Unauthorized', 403));
    }

    notification.isRead = true;
    notification.readAt = new Date();
    await notification.save();

    res.status(200).json({
        success: true,
        message: 'Notification marked as read',
        data: notification
    });
});

// @desc   Delete notification
// @route  DELETE /api/v1/notifications/:id
// @access Private
export const deleteNotification = asyncHandler(async (req, res, next) => {
    const notificationId = req.params.id;
    const userId = req.user.id;

    const notification = await StudentNotification.findByPk(notificationId);
    if (!notification) {
        return next(new ErrorResponse('Notification not found', 404));
    }

    if (notification.studentId !== userId) {
        return next(new ErrorResponse('Unauthorized', 403));
    }

    await notification.destroy();

    res.status(200).json({
        success: true,
        message: 'Notification deleted'
    });
});

// @desc   Mark all notifications as read
// @route  PATCH /api/v1/notifications/mark-all/read
// @access Private
export const markAllAsRead = asyncHandler(async (req, res, next) => {
    const userId = req.user.id;

    await StudentNotification.update(
        { isRead: true, readAt: new Date() },
        { where: { studentId: userId, isRead: false } }
    );

    res.status(200).json({
        success: true,
        message: 'All notifications marked as read'
    });
});

/**
 * INTERNAL HELPER METHODS (Called from other controllers)
 * These should NOT be exposed as routes
 */

// Create notification for student leave event
export const notifyStudentLeaveEvent = async (event, data) => {
    try {
        const { userId, entityId, relatedData } = data;

        let title = '';
        let message = '';

        switch (event) {
            case 'leave_submitted':
                title = 'Leave Application Submitted';
                message = `Your ${relatedData.leaveType} leave application for ${relatedData.totalDays} days has been submitted.`;
                break;
            case 'leave_pending_approval':
                title = 'Leave Awaiting Approval';
                message = `Your ${relatedData.leaveType} leave is awaiting class incharge approval.`;
                break;
            case 'leave_approved_by_ci':
                title = 'Class Incharge Approved';
                message = `Your leave has been approved by ${relatedData.approverName}. Awaiting department admin approval.`;
                break;
            case 'leave_approved':
                title = 'Leave Approved';
                message = `Your ${relatedData.leaveType} leave has been approved by all required authorities.`;
                break;
            case 'leave_rejected':
                title = 'Leave Rejected';
                message = `Your ${relatedData.leaveType} leave has been rejected. Reason: ${relatedData.remarks || 'Not specified'}`;
                break;
            case 'leave_cancelled':
                title = 'Leave Application Cancelled';
                message = `Your ${relatedData.leaveType} leave application has been cancelled.`;
                break;
            default:
                return;
        }

        await StudentNotification.create({
            studentId: userId,
            title,
            message,
            type: 'leave',
            referenceId: entityId,
            referenceType: 'StudentLeave',
            isRead: false
        });
    } catch (error) {
        console.error('Error creating student notification:', error);
    }
};

// Create notification for faculty approver
export const notifyFacultyApprovalPending = async (data) => {
    try {
        const { facultyId, studentName, leaveType, totalDays, entityId } = data;

        const title = 'New Leave Application to Review';
        const message = `${studentName} has submitted a ${leaveType} leave request for ${totalDays} days requiring your approval.`;

        const { LeaveNotification } = models;
        await LeaveNotification.create({
            leaveId: entityId,
            recipientType: 'faculty',
            recipientId: facultyId,
            type: 'submitted',
            title,
            message,
            isRead: false
        });
    } catch (error) {
        console.error('Error creating faculty notification:', error);
    }
};

// Create notification for department admin approver
export const notifyDeptAdminApprovalPending = async (data) => {
    try {
        const { facultyId, studentName, leaveType, classInchargeName, entityId } = data;

        const title = 'Leave Application Ready for Final Approval';
        const message = `${studentName}'s ${leaveType} leave has been approved by ${classInchargeName} and awaits your final approval.`;

        const { LeaveNotification } = models;
        await LeaveNotification.create({
            leaveId: entityId,
            recipientType: 'department-admin',
            recipientId: facultyId,
            type: 'submitted',
            title,
            message,
            isRead: false
        });
    } catch (error) {
        console.error('Error creating department admin notification:', error);
    }
};

// ==================== UNIFIED PUSH NOTIFICATIONS (ALL ROLES) ====================

const pushIdentity = (req) => {
    const rawRole = typeof req.user.role === 'object' ? req.user.role.role_name : req.user.role;
    const role = String(rawRole || '').toLowerCase();
    const normalizedRole = role === 'super-admin' ? 'superadmin' : role;
    const userId = req.user.faculty_id || req.user.id;
    const deptId = req.user.department_id || req.user.departmentId || null;
    return { normalizedRole, userId, deptId };
};

// Which push notifications belong to this person
const visibleTo = (req) => {
    const { normalizedRole, userId, deptId } = pushIdentity(req);
    const orConditions = [
        { recipient_type: 'all' },
        { recipient_type: sameStaff(normalizedRole), recipient_id: userId },
        // notices for a whole kind of login: this department's, or the college's (no department)
        { recipient_type: normalizedRole, recipient_id: null, ...(deptId ? { department_id: { [Op.or]: [deptId, null] } } : {}) },
    ];

    return orConditions;
};

export const getPushNotifications = asyncHandler(async (req, res, next) => {
    const { PushNotification } = models;
    const notifications = await PushNotification.findAll({
        where: { [Op.or]: visibleTo(req) },
        order: [['createdAt', 'DESC']],
        limit: 40,
    });

    const unreadCount = notifications.filter(n => !n.is_read).length;

    res.status(200).json({
        success: true,
        unreadCount,
        data: notifications,
    });
});

export const markPushNotificationRead = asyncHandler(async (req, res, next) => {
    const { PushNotification } = models;
    const notif = await PushNotification.findOne({ where: { id: req.params.id, [Op.or]: visibleTo(req) } });
    if (!notif) return next(new ErrorResponse('Notification not found', 404));
    await notif.update({ is_read: true, read_at: new Date() });
    res.status(200).json({ success: true, data: notif });
});

// Reminds whoever has not marked attendance for a day's classes (button and timed job)
export const notifyPendingAttendance = async (dateStr, departmentId = null) => {
    const { PushNotification } = models;
    const dayName = weekdayOf(dateStr);

    const pendingSlots = await sequelize.query(
        `SELECT tm.department_id AS departmentId, c.id AS classId, c.name AS className,
                tms.period_slot_id AS periodSlotId, ps.period_label AS periodLabel,
                COALESCE(tov.substitute_subject_id, tms.subject_id) AS subjectId,
                sub.subject_code AS subjectCode, sub.subject_name AS subjectName,
                COALESCE(tov.substitute_faculty_id, tms.faculty_id) AS facultyId,
                f.Name AS facultyName
         FROM timetable_master tm
         JOIN classes c ON c.id = tm.class_id AND c.status = 'active'
         JOIN timetable_master_slots tms ON tms.master_id = tm.id AND tms.day = :dayName
         JOIN period_slots ps ON ps.id = tms.period_slot_id AND ps.slot_type = 'teaching'
         LEFT JOIN timetable_overlay tov
           ON tov.master_id = tm.id AND DATE(tov.overlay_date) = :dateStr AND tov.period_slot_id = tms.period_slot_id AND tov.status = 'active'
         LEFT JOIN subjects sub ON sub.id = COALESCE(tov.substitute_subject_id, tms.subject_id)
         LEFT JOIN faculty_profiles f ON f.faculty_id = COALESCE(tov.substitute_faculty_id, tms.faculty_id)
         WHERE tm.status = 'active'
           ${departmentId ? 'AND tm.department_id = :departmentId' : ''}
           AND COALESCE(tov.substitute_subject_id, tms.subject_id) IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM student_attendance sa
             WHERE sa.class_id = tm.class_id
               AND sa.period_slot_id = tms.period_slot_id
               AND sa.attendance_date = :dateStr
           )`,
        { replacements: { dayName, dateStr, departmentId }, type: sequelize.QueryTypes.SELECT }
    );

    let createdCount = 0;
    const hours = await hourNames();
    for (const slot of pendingSlots) {
        if (!slot.facultyId) continue;
        const title = `Pending Attendance: ${slot.className} (Period ${hours.ofClass(slot.classId, slot.periodSlotId)})`;
        const existing = await PushNotification.findOne({
            where: {
                recipient_type: 'faculty',
                recipient_id: slot.facultyId,
                category: 'pending_attendance',
                title,
                createdAt: { [Op.gte]: new Date(`${dateStr}T00:00:00`) },
            },
        });
        if (!existing) {
            await PushNotification.create({
                recipient_type: 'faculty',
                recipient_id: slot.facultyId,
                department_id: slot.departmentId,
                category: 'pending_attendance',
                title,
                message: `Please mark attendance for ${slot.subjectCode} - ${slot.subjectName} (${slot.className}) on ${dateStr}.`,
                action_url: '/faculty/attendance',
                reference_id: slot.classId,
            });
            createdCount++;
        }
    }

    return { pendingCount: pendingSlots.length, notificationsCreated: createdCount };
};

export const checkAndNotifyPendingAttendance = asyncHandler(async (req, res, next) => {
    const dateStr = req.body?.date ? parseDateOnly(req.body.date) : todayLocal();
    if (!dateStr) return next(new ErrorResponse('A valid date (YYYY-MM-DD) is required', 400));
    // An HOD only chases their own department
    const departmentId = req.user.role === 'department-admin' ? req.user.department_id : null;
    res.status(200).json({ success: true, ...(await notifyPendingAttendance(dateStr, departmentId)) });
});

export const getPushPublicKey = asyncHandler(async (req, res) => {
    res.status(200).json({ success: true, publicKey: publicKey() });
});

export const savePushSubscription = asyncHandler(async (req, res, next) => {
    const { endpoint, keys } = req.body || {};
    const validKey = (value, max) => typeof value === 'string' && value.length <= max && /^[A-Za-z0-9_\-+/=]+$/.test(value);
    if (typeof endpoint !== 'string' || endpoint.length > 1000 || !isPushEndpoint(endpoint)
        || !validKey(keys?.p256dh, 200) || !validKey(keys?.auth, 100)) {
        return next(new ErrorResponse('This is not a valid push subscription', 400));
    }
    const { normalizedRole, userId, deptId } = pushIdentity(req);
    await PushSubscription.upsert({
        endpoint_hash: endpointHash(endpoint),
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        ...sessionOfRequest(req),
        recipient_type: normalizedRole,
        recipient_id: userId,
        department_id: deptId,
    });
    res.status(201).json({ success: true });
});

export const deletePushSubscription = asyncHandler(async (req, res) => {
    await PushSubscription.destroy({
        where: { endpoint_hash: endpointHash(req.body?.endpoint || ''), principal: sessionOfRequest(req).principal },
    });
    res.status(200).json({ success: true });
});

// A phone running the NS-ERP app hands over its Firebase token after sign-in
export const saveDeviceToken = asyncHandler(async (req, res, next) => {
    const { token, platform } = req.body || {};
    if (typeof token !== 'string' || token.length < 20 || token.length > 4096 || !/^[A-Za-z0-9_\-:.]+$/.test(token)) {
        return next(new ErrorResponse('This is not a valid device token', 400));
    }
    const { normalizedRole, userId, deptId } = pushIdentity(req);
    await DeviceToken.upsert({
        token_hash: endpointHash(token),
        token,
        platform: platform === 'ios' ? 'ios' : 'android',
        ...sessionOfRequest(req),
        recipient_type: normalizedRole,
        recipient_id: userId,
        department_id: deptId,
    });
    res.status(201).json({ success: true });
});

export const deleteDeviceToken = asyncHandler(async (req, res) => {
    await DeviceToken.destroy({
        where: { token_hash: endpointHash(req.body?.token || ''), principal: sessionOfRequest(req).principal },
    });
    res.status(200).json({ success: true });
});
