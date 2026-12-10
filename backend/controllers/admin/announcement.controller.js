import path from 'path';
import fs from 'fs';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models } from '../../models/index.js';
import { canSee } from '../../utils/webPush.js';

const MAX_FILE = 10 * 1024 * 1024;
const FIELDS = ['title', 'message', 'type', 'priority', 'targetRole', 'department', 'semester', 'year', 'term'];

// Logins come from three tables, so an id alone does not say who someone is
const loginKey = (user) => `${user.role === 'student' ? 'student' : user.userType === 'faculty' ? 'faculty' : 'user'}:${user.id}`;
const isSuper = (user) => ['superadmin', 'super-admin'].includes(user.role);
const mayOpen = (user, row) => row.creatorKey === loginKey(user)
    || (row.isActive && canSee(row, user.role, user.departmentCode));

const present = (user, row) => {
    const { creatorKey, ...data } = row.toJSON();
    return {
        ...data,
        attachments: tryParse(data.attachments, []),
        targetRole: tryParse(data.targetRole, []),
        createdBy: data.creatorName ? { name: data.creatorName } : null,
        canDelete: user.role !== 'student' && (isSuper(user) || creatorKey === loginKey(user)),
    };
};

// ponytail: filtered in JS over the whole table; add SQL filtering and paging past a few thousand circulars
const listFor = async (user) => (await models.Announcement.findAll({ order: [['createdAt', 'DESC']] }))
    .filter((row) => mayOpen(user, row))
    .map((row) => present(user, row));

// GET /api/v1/announcements: what this login is meant to see
export const getAnnouncements = asyncHandler(async (req, res) => {
    const data = await listFor(req.user);
    return res.status(200).json({ success: true, count: data.length, data });
});

// GET /api/v1/announcements/admin: the managing roles, who see every circular
export const getAdminAnnouncements = getAnnouncements;

export const getAnnouncement = asyncHandler(async (req, res, next) => {
    const row = await models.Announcement.findByPk(req.params.id);
    if (!row || !mayOpen(req.user, row)) {
        return next(new ErrorResponse(`Circular not found with id of ${req.params.id}`, 404));
    }
    return res.status(200).json({ success: true, data: present(req.user, row) });
});

// POST /api/v1/announcements
export const createAnnouncement = asyncHandler(async (req, res, next) => {
    const body = Object.fromEntries(FIELDS.filter((f) => req.body[f]).map((f) => [f, req.body[f]]));
    body.title = String(body.title || '').trim();
    body.message = String(body.message || '').trim();

    const incoming = req.files?.files ? [req.files.files].flat() : [];
    if (!body.title) return next(new ErrorResponse('A title is required', 400));
    if (!body.message && !incoming.length) return next(new ErrorResponse('Write the instructions or attach a file', 400));
    if (incoming.some((f) => f.size > MAX_FILE)) return next(new ErrorResponse('Each file must be 10 MB or smaller', 400));

    body.createdById = req.user.id;
    body.creatorRole = req.user.role;
    body.creatorName = req.user.Name || req.user.name || null;
    body.creatorKey = loginKey(req.user);

    // Auto-assign department
    if (['department-admin', 'faculty'].includes(req.user.role) && req.user.departmentCode) {
        body.department = req.user.departmentCode;
    }

    // Handle file uploads
    let attachments = [];
    if (req.files && req.files.files) {
        let files = req.files.files;
        if (!Array.isArray(files)) files = [files];

        // Resolve upload directory relative to backend root
        const backendRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.slice(process.platform === 'win32' ? 1 : 0)), '../..');
        const uploadDir   = path.join(backendRoot, 'public', 'uploads', 'announcements');

        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

        for (const file of files) {
            const ext      = path.extname(file.name);
            const fileName = `announcement_${Date.now()}_${Math.round(Math.random() * 1e9)}${ext}`;
            await file.mv(path.join(uploadDir, fileName));
            attachments.push({ name: file.name, url: `/uploads/announcements/${fileName}`, type: file.mimetype });
        }
    }

    body.attachments = attachments;

    // Parse targetRole (may arrive as JSON string from FormData)
    if (typeof body.targetRole === 'string') {
        try   { body.targetRole = JSON.parse(body.targetRole); }
        catch { body.targetRole = body.targetRole.split(',').map(r => r.trim()); }
    }
    if (!body.targetRole?.length) body.targetRole = ['all'];

    const announcement = await models.Announcement.create(body);
    return res.status(201).json({ success: true, data: present(req.user, announcement) });
});

// DELETE /api/v1/announcements/:id: whoever posted it, or the Super Admin
export const deleteAnnouncement = asyncHandler(async (req, res, next) => {
    const announcement = await models.Announcement.findByPk(req.params.id);

    if (!announcement) {
        return next(new ErrorResponse(`Circular not found with id of ${req.params.id}`, 404));
    }
    if (!present(req.user, announcement).canDelete) {
        return next(new ErrorResponse('Not authorized to delete this circular', 403));
    }

    // Clean up physical attachment files
    const attachments = tryParse(announcement.attachments, []);
    const backendRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.slice(process.platform === 'win32' ? 1 : 0)), '../..');
    for (const file of attachments) {
        try {
            const p = path.join(backendRoot, 'public', file.url.replace(/^\//, ''));
            if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch { /* ignore */ }
    }

    await announcement.destroy();
    return res.status(200).json({ success: true, data: {} });
});

// ─── Utilities ────────────────────────────────────────────────────────────────
function tryParse(val, fallback) {
    if (!val) return fallback;
    if (typeof val !== 'string') return val;
    try { return JSON.parse(val); } catch { return fallback; }
}
