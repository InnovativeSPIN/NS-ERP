import jwt from 'jsonwebtoken';
import asyncHandler from './async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { models } from '../models/index.js';
import { isSessionActive, CHANGE_FIRST } from '../utils/sessions.js';
import { lockedOut } from '../utils/devLock.js';

const { User, Student, Faculty } = models;

// Helper function to wrap queries with timeout
const withTimeout = async (promise, timeoutMs = 20000) => {
  let timeoutId;
  const timeoutPromise = new Promise((_, reject) =>
    timeoutId = setTimeout(() => reject(new Error('Database query timeout')), timeoutMs)
  );

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timeoutId);
  }
};

// People already signed in when the ERP is closed to them are signed out
const refuseLocked = (req, res) => {
  const closed = lockedOut(req.user);
  if (closed) res.set('X-Session-Ended', '1');
  return closed && new ErrorResponse(closed, 401);
};

// Protect routes
export const protect = asyncHandler(async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    // Set token from Bearer token in header
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies.token) {
    // Set token from cookie
    token = req.cookies.token;
  } else if (req.headers.authorization) {
    // Accept Authorization header even if it doesn't use the Bearer scheme
    token = req.headers.authorization;
  } else if (req.headers['x-auth-token']) {
    // Accept a custom header often used by clients
    token = req.headers['x-auth-token'];
  }

  // Make sure token exists
  if (!token) {
    return next(new ErrorResponse('Not authorized to access this route', 401));
  }

  try {
    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Signed out, replaced by a newer sign-in, or issued before sessions existed
    if (!(await isSessionActive(decoded))) {
      res.set('X-Session-Ended', '1');
      return next(new ErrorResponse('Your session has ended. Please sign in again.', 401));
    }

    const url = req.originalUrl.split('?')[0];
    if (decoded.sid.startsWith(CHANGE_FIRST) && !/\/auth\/(updatepassword|update-student-password|update-faculty-password|logout|me)$/.test(url)) {
      return next(new ErrorResponse('Change your password before using the app', 403));
    }

    // Handle student tokens
    if (decoded.type === 'student') {
      req.user = await withTimeout(Student.findByPk(decoded.id, {
        attributes: { exclude: ['userId'] },
        include: [{
          model: models.Department,
          as: 'department',
          attributes: ['short_name', 'full_name']
        }]
      }), 20000);

      if (!req.user) {
        return next(new ErrorResponse('Not authorized to access this route', 401));
      }

      // Add role info for student and extract department code
      req.user.role = 'student';
      req.user.departmentCode = req.user.department?.short_name || null;
      // normalize department id properties for compatibility
      req.user.department_id = req.user.department_id || req.user.departmentId || req.user.department?.id || null;
      req.user.departmentId = req.user.department_id;
      return next(refuseLocked(req, res) || undefined);
    }

    // Handle faculty tokens
    if (decoded.type === 'faculty') {
      // Explicitly list columns to avoid selecting removed legacy fields
      req.user = await withTimeout(Faculty.findByPk(decoded.id, {
        attributes: [
          'faculty_id',
          'faculty_college_code',
          'AICTE_ID',
          'Anna_University_ID',
          'Name',
          'email',
          'phone_number',
          'role_id',
          'department_id',
          'designation',
          'educational_qualification',
          'phd_status',
          'gender',
          'date_of_birth',
          'date_of_joining',
          'profile_image_url',
          'status',
          'blood_group',
          'aadhar_number',
          'pan_number',
          'perm_address',
          'curr_address',
          'linkedin_url',
          'is_class_incharge',
          'is_timetable_incharge',
          'is_placement_coordinator',
          'created_at',
          'updated_at'
        ],
        include: [{
          model: models.Department,
          as: 'department',
          attributes: ['short_name', 'full_name']
        }]
      }), 20000);

      if (!req.user) {
        console.error(`[AUTH ERROR] Faculty record not found for ID: ${decoded.id}`);
        return next(new ErrorResponse('Not authorized to access this route', 401));
      }

      // Debug: Log the structure of the faculty object

      // Add role info for faculty and extract department code.
      // A principal's account is a faculty record (role_id 3 or 4) with executive access.
      // ...except inside "My Teaching", where they are an ordinary member of staff
      req.user.role = decoded.as !== 'faculty' && [3, 4].includes(req.user.role_id) ? 'executiveadmin' : 'faculty';
      req.user.userType = 'faculty';
      req.user.departmentCode = req.user.department?.short_name || null;
      // normalize department id and faculty id properties for compatibility
      req.user.department_id = req.user.department_id || req.user.departmentId || req.user.department?.id || null;
      req.user.departmentId = req.user.department_id;
      req.user.faculty_id = req.user.faculty_id || req.user.facultyId || req.user.id || null;
      // IMPORTANT: Keep req.user.id as decoded.id (the users.id from JWT), not faculty_id
      // This is needed for foreign key constraints that reference users(id)
      req.user.id = decoded.id;

      return next(refuseLocked(req, res) || undefined);

    }

    // Handle department-admin tokens (issued for faculty with role_id = 7)
    if (decoded.type === 'department-admin') {
      req.user = await withTimeout(Faculty.unscoped().findByPk(decoded.id, {
        attributes: { exclude: ['userId', 'password'] },
        include: [{
          model: models.Department,
          as: 'department',
          attributes: ['short_name', 'full_name']
        }]
      }), 20000);

      if (!req.user) {
        console.error(`[AUTH ERROR] Department-admin faculty record not found for ID: ${decoded.id}`);
        return next(new ErrorResponse('Not authorized to access this route', 401));
      }

      // Mark role as department-admin so `authorize()` recognizes it
      req.user.role = 'department-admin';
      req.user.userType = 'faculty';
      req.user.departmentCode = req.user.department?.short_name || null;
      // normalize ids
      req.user.department_id = req.user.department_id || req.user.departmentId || req.user.department?.id || null;
      req.user.departmentId = req.user.department_id;
      req.user.faculty_id = req.user.faculty_id || req.user.facultyId || req.user.id || null;
      // IMPORTANT: Keep req.user.id as decoded.id (the users.id from JWT), not faculty_id
      req.user.id = decoded.id;
      return next(refuseLocked(req, res) || undefined);
    }

    req.user = await withTimeout(User.findByPk(decoded.id, {
      attributes: { exclude: ['password'] },
      include: [{
        model: models.Role,
        as: 'role',
        attributes: ['role_name']
      }]
    }), 20000);

    if (!req.user) {
      return next(new ErrorResponse('Not authorized to access this route', 401));
    }

    // normalize role property so callers can treat it as string
    if (req.user.role && typeof req.user.role === 'object') {
      // sequelize returns an object with role_name; convert it
      req.user.role = req.user.role.role_name || '';
    }

    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError' || err.name === 'JsonWebTokenError') res.set('X-Session-Ended', '1');
    console.error('Auth protect error:', err && err.message ? err.message : err);

    // Handle timeout errors more gracefully
    if (err.code === 'ETIMEDOUT' || err.message?.includes('timeout')) {
      return next(new ErrorResponse('Database connection timeout. Please try again.', 503));
    }

    return next(new ErrorResponse('Not authorized to access this route', 401));
  }
});

// Grant access to specific roles
export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return next(new ErrorResponse('Not authorized to access this route', 401));
    }

    // Normalize user role: convert objects to strings, trim, lowercase,
    // and treat 'super-admin' as 'superadmin'.
    let userRoleRaw = req.user.role;
    if (userRoleRaw && typeof userRoleRaw === 'object' && userRoleRaw.role_name) {
      userRoleRaw = userRoleRaw.role_name;
    }
    if (typeof userRoleRaw !== 'string') {
      userRoleRaw = String(userRoleRaw);
    }

    const userRole = userRoleRaw.trim().toLowerCase().replace(/-/g, '');
    // the Vice Principal has the same view-only access as the secretary
    const normalizedUserRole = userRole === 'viceprincipal' ? 'secretary' : userRole;

    // Normalize allowed roles similarly
    const normalizedRoles = roles.map(role => {
      return role.trim().toLowerCase().replace(/-/g, '');
    });

    if (!normalizedRoles.includes(normalizedUserRole)) {
      return next(
        new ErrorResponse(
          `User role ${req.user.role} is not authorized to access this route`,
          403
        )
      );
    }
    next();
  };
};
