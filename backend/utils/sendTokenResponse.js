import { isMarksOfficer } from './marksOfficer.js';
import { startSession, sessionInUse } from './sessions.js';
import { mustChangePassword } from './passwordPolicy.js';
import { lockedOut } from './devLock.js';
// Get token from model, create cookie and send response

// helper to normalize an avatar/url string much like frontend version
const normalizeUrl = (url) => {
  if (!url) return null;
  // if contains /uploads/, drop everything before it
  const idx = url.indexOf('/uploads/');
  if (idx !== -1) return url.slice(idx);
  // if backslash style
  const normalized = url.replace(/\\/g, '/');
  const idx2 = normalized.indexOf('/uploads/');
  if (idx2 !== -1) return normalized.slice(idx2);
  // bare filename
  if (/^[^\/]+\.[^\/]+$/.test(url)) return `/uploads/${url}`;
  return url;
};

const sendTokenResponse = async (user, statusCode, res) => {
  const closed = lockedOut(user);
  if (closed) return res.status(403).json({ success: false, error: closed, message: closed });
  // Create token
  // One device at a time: while the account is in use, another sign-in is refused
  if (/\/(student-)?login\/?$/.test(res.req.originalUrl.split('?')[0]) && await sessionInUse(user, res.req)) {
    return res.status(409).json({
      success: false,
      error: 'This ID is already logged in on another device. Log out there first, or try again in 10 minutes.',
    });
  }
  // only sign-in sends `password`; a password change sends `newPassword`
  const changeFirst = mustChangePassword(res.req.body?.password);
  const token = user.getSignedJwtToken(await startSession(user, changeFirst));

  const options = {
    expires: new Date(
      Date.now() + process.env.JWT_COOKIE_EXPIRE * 24 * 60 * 60 * 1000
    ),
    httpOnly: true,
    sameSite: 'lax'
  };

  if (process.env.NODE_ENV === 'production') {
    options.secure = true;
  }

  // Check user type
  let userData;
  if (user.role === 'student' || user.studentId) {
    userData = {
      id: user.id,
      name: `${user.firstName} ${user.lastName}`,
      email: user.email,
      role: 'student',
      department: user.department,
      year: user.year,
      semester: user.semester,
      rollNo: user.studentId,
      avatar: normalizeUrl(user.photo) || null
    };
  } else if (user.role === 'faculty' || user.role?.role_name === 'faculty' || user.Name || user.faculty_id) {
    const isDeptAdmin = user.role_id === 7 || (user.role && user.role.role_id === 7);
    const isPrincipalOrExecutive = user.role_id === 4 || user.role_id === 3 || (user.role && (user.role.role_id === 4 || user.role.role_id === 3));
    // By role number only, as the server checks it: a job title such as "Vice Principal" gives no access
    let roleStr = 'faculty';
    if (isDeptAdmin) {
      roleStr = 'department-admin';
    } else if (isPrincipalOrExecutive) {
      roleStr = 'executiveadmin';
    }
    userData = {
      id: user.faculty_id || user.id,
      name: user.Name || user.name,
      email: user.email,
      role: roleStr,
      is_placement_coordinator: Boolean(user.is_placement_coordinator),
      // non-teaching (support) staff get only the dashboard and leave management
      staff_type: user.staff_type || null,
      // reviews and publishes internal marks from their own staff login
      marks_officer: isMarksOfficer(user),
      // office, library and exam cell heads: only their profile, leave, circulars and notifications
      office_only: isDeptAdmin && (user.staff_type === 'non_teaching' || ['LIBRARY', 'EXAMCELL'].includes(user.department?.short_name)),
      designation: user.designation || null,
      department: user.department,
      avatar: normalizeUrl(user.profile_image_url) || null
    };
  } else {
    let rawRole = user.role?.role_name || user.role;
    const rLower = (typeof rawRole === 'string' ? rawRole : '').toLowerCase();
    // the Vice Principal keeps its own role: the app shows that account a view-only panel
    if (['principal', 'executive', 'executive-admin', 'executiveadmin'].includes(rLower)) {
      rawRole = 'executiveadmin';
    }
    userData = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: rawRole,
      designation: user.designation || null,
      department: user.department,
      year: user.year,
      semester: user.semester,
      rollNo: user.rollNo,
      avatar: normalizeUrl(user.avatar) || null
    };
  }

  // so the audit log can name the person who signed in, the same way it names them afterwards
  res.locals.signedIn = { name: user.name, Name: user.Name, firstName: user.firstName, lastName: user.lastName, role: userData.role };

  if (changeFirst) userData.mustChangePassword = true;

  res
    .status(statusCode)
    .cookie('token', token, options)
    .json({
      success: true,
      token,
      user: userData
    });
};

export default sendTokenResponse;
