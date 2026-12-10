import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import { models } from '../models/index.js';
import {
    getNotifications,
    getUnreadCount,
    markAsRead,
    deleteNotification,
    markAllAsRead,
    checkAndNotifyPendingAttendance,
    getPushNotifications,
    markPushNotificationRead,
    getPushPublicKey,
    savePushSubscription,
    saveDeviceToken,
    deleteDeviceToken,
    deletePushSubscription
} from '../controllers/notification.controller.js';

const router = express.Router();

// All routes require authentication
router.use(protect);

// Unified push notifications across all roles (pending attendance, corrections, alterations, approvals)
router.get('/push', getPushNotifications);
router.get('/push/public-key', getPushPublicKey);
router.post('/push/subscribe', savePushSubscription);
router.delete('/push/subscribe', deletePushSubscription);
router.post('/push/device', saveDeviceToken);
router.delete('/push/device', deleteDeviceToken);
router.patch('/push/:id/read', markPushNotificationRead);
router.post('/check-pending-attendance', authorize('department-admin', 'superadmin', 'executiveadmin', 'academicadmin'), checkAndNotifyPendingAttendance);

// When the notification lists were last emptied: the bell shows only what came after
router.get('/cleared-at', asyncHandler(async (req, res) => {
    const setting = await models.SystemSetting.findByPk('notifications_cleared_at');
    const value = typeof setting?.value === 'string' ? JSON.parse(setting.value) : setting?.value;
    res.json({ success: true, data: value?.at || null });
}));

// Get notifications
router.get('/', getNotifications);

// Get unread count
router.get('/unread/count', getUnreadCount);

// Mark all as read
router.patch('/mark-all/read', markAllAsRead);

// Mark single notification as read
router.patch('/:id/read', markAsRead);

// Delete notification
router.delete('/:id', deleteNotification);

export default router;
