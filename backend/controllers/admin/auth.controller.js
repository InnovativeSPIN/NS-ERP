import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import sendEmail, { isEmailConfigured } from '../../utils/sendEmail.js';
import sendTokenResponse from '../../utils/sendTokenResponse.js';
import { isRealImage } from '../../utils/uploadSafety.js';
import { selfRecord, endSessionForToken } from '../../utils/sessions.js';
import { CODE_MINUTES, findAccountsByEmail, findAccountForReset, phoneMatches, createResetCode, isResetCodeValid, spendResetCode } from '../../utils/passwordReset.js';
import { clearLoginFailures } from '../../utils/loginGuard.js';
import { models } from '../../models/index.js';
import { Op } from 'sequelize';
import { sequelize } from '../../config/db.js';

const { User, Role, Student, Faculty } = models;

const removeUploadedFile = (url) => {
  const root = path.resolve(process.env.FILE_UPLOAD_PATH);
  if (!url?.startsWith('/uploads/')) return;
  const file = path.resolve(root, url.slice('/uploads/'.length));
  if (file.startsWith(root + path.sep) && fs.existsSync(file)) fs.unlinkSync(file);
};

// @desc      Remove own profile photo
// @route     DELETE /api/v1/auth/avatar
// @access    Private
export const removeAvatar = asyncHandler(async (req, res, next) => {
  const account = await selfRecord(req);
  if (!account) return next(new ErrorResponse('Account not found', 404));
  // selfRecord returns an unscoped copy of the model, so match on the model's name, not the class itself
  const field = { [Student.name]: 'photo', [Faculty.name]: 'profile_image_url' }[account.constructor.name] || 'avatar';
  const current = account.getDataValue(field);
  const key = account.constructor.primaryKeyAttribute;
  await account.constructor.update({ [field]: null }, { where: { [key]: account.getDataValue(key) } });
  removeUploadedFile(current);
  res.status(200).json({ success: true, data: null });
});

// @desc      Upload avatar
// @route     POST /api/v1/auth/avatar
// @access    Private
export const uploadAvatar = asyncHandler(async (req, res, next) => {
  if (!req.files) {
    return next(new ErrorResponse('Please upload a file', 400));
  }

  const file = req.files.file;

  // Make sure the image is a photo
  if (!isRealImage(file)) {
    return next(new ErrorResponse('Please upload an image file', 400));
  }

  // Check filesize
  const maxFileSize = parseInt(process.env.MAX_FILE_UPLOAD || '5000000', 10);
  if (file.size > maxFileSize) {
    return next(
      new ErrorResponse(
        `Please upload an image less than ${Math.round(maxFileSize / (1024 * 1024))}MB`,
        400
      )
    );
  }

  // Determine user type and folder
  let userType = 'admin';
  let roleFolder = 'avatars';
  let userName = req.user.name || req.user.Name || req.user.firstName || 'user';

  if (req.user.userType === 'faculty' || req.user.faculty_id) {
    userType = 'faculty';
    roleFolder = 'faculty';
    userName = req.user.Name || req.user.name || 'faculty';
  } else if (req.user.role === 'student' || req.user.studentId) {
    userType = 'student';
    roleFolder = 'students';
    userName = `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim();
  } else if (req.user.role && (typeof req.user.role === 'object' && req.user.role.role_name === 'faculty')) {
    userType = 'faculty';
    roleFolder = 'faculty';
  } else if (req.user.role && (typeof req.user.role === 'object' && req.user.role.role_name === 'student')) {
    userType = 'student';
    roleFolder = 'students';
  }

  // Get current avatar to delete old file
  let currentAvatar = null;
  if (userType === 'faculty') {
    currentAvatar = req.user.profile_image_url;
  } else if (userType === 'student') {
    currentAvatar = req.user.photo;
  } else {
    currentAvatar = req.user.avatar;
  }

  removeUploadedFile(currentAvatar);

  // Create custom filename using name
  const cleanName = userName.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  file.name = `${cleanName}_${req.user.faculty_id || req.user.id}_${Date.now()}${path.extname(file.name).toLowerCase()}`; // new name each time: the old one is cached by browsers and phones

  try {
    const dirPath = path.resolve(process.env.FILE_UPLOAD_PATH, roleFolder);

    // Create directory if not exists
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }

    const uploadPath = path.resolve(dirPath, file.name);

    await file.mv(uploadPath);

    const avatarUrl = `/uploads/${roleFolder}/${file.name}`;

    // Update the appropriate table based on user type
    if (userType === 'faculty') {
      await Faculty.update(
        { profile_image_url: avatarUrl },
        { where: { faculty_id: req.user.faculty_id } }
      );
    } else if (userType === 'student') {
      await Student.update(
        { photo: avatarUrl },
        { where: { id: req.user.id } }
      );
    } else {
      await User.update(
        { avatar: avatarUrl },
        { where: { id: req.user.id } }
      );
    }

    res.status(200).json({
      success: true,
      data: avatarUrl
    });
  } catch (err) {
    console.error('File Upload Error:', err);
    return next(new ErrorResponse('Problem with file upload', 500));
  }
});

// @desc      Upload student avatar
// @route     POST /api/v1/auth/student-avatar
// @access    Private (Student only)
export const uploadStudentAvatar = asyncHandler(async (req, res, next) => {
  if (!req.files) {
    return next(new ErrorResponse('Please upload a file', 400));
  }

  const file = req.files.file;

  // Make sure the image is a photo
  if (!isRealImage(file)) {
    return next(new ErrorResponse('Please upload an image file', 400));
  }

  // Check filesize
  const maxFileSizeStudent = parseInt(process.env.MAX_FILE_UPLOAD || '5000000', 10);
  if (file.size > maxFileSizeStudent) {
    return next(
      new ErrorResponse(
        `Please upload an image less than ${Math.round(maxFileSizeStudent / (1024 * 1024))}MB`,
        400
      )
    );
  }

  // Get student data for name and current photo
  const student = await Student.findByPk(req.user.id, { attributes: { exclude: ['userId'] } });
  if (!student) {
    return next(new ErrorResponse('Student not found', 404));
  }

  // Delete old photo if exists
  removeUploadedFile(student.photo);

  // Create custom filename using student name
  const cleanName = `${student.firstName}_${student.lastName}`.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
  file.name = `${cleanName}_${student.id}${path.extname(file.name).toLowerCase()}`;

  try {
    const dirPath = path.resolve(process.env.FILE_UPLOAD_PATH, 'students');

    // Create directory if not exists
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }

    const uploadPath = path.resolve(dirPath, file.name);

    await file.mv(uploadPath);

    const avatarUrl = `/uploads/students/${file.name}`;

    await Student.update({ photo: avatarUrl }, { where: { id: req.user.id } });

    res.status(200).json({
      success: true,
      data: avatarUrl
    });
  } catch (err) {
    console.error('File Upload Error:', err);
    return next(new ErrorResponse('Problem with file upload', 500));
  }
});

// @desc      Register user
// @route     POST /api/v1/auth/register
// @access    Public
export const register = asyncHandler(async (req, res, next) => {
  const { name, email, password, role, phone, department } = req.body;

  // Create user
  const user = await User.create({
    name,
    email,
    password,
    role_id: role, // Assuming role is passed as id now? Wait, the body has role as string?
    phone,
    department
  });

  await sendTokenResponse(user, 201, res);
});

// @desc      Login user
// @route     POST /api/v1/auth/login
// @access    Public
export const login = asyncHandler(async (req, res, next) => {
  const { email, password } = req.body;

  // Validate email & password
  if (!email || !password) {
    return next(new ErrorResponse('Please provide an email and password', 400));
  }

  let user = null;
  let userType = null; // 'admin', 'faculty', or 'student'

  const requestedRole = (req.body && req.body.requestedRole) ? req.body.requestedRole.toString().toLowerCase() : null;
  
  // Categorize the requested role to determine which tables to search
  const isStudentRequest = requestedRole === 'student';
  const isFacultyRequest = ['faculty', 'principal', 'vice-principal', 'dean', 'executive', 'executiveadmin'].includes(requestedRole);
  const isAdminRequest = requestedRole && (requestedRole.includes('admin') || requestedRole === 'super-admin');
  
  // Fallback for cases where no role is specified (backward compatibility)
  const isUnknownRequest = !requestedRole;

  // 1. Check for faculty profiles (Faculty, HOD role_id=7, Principal role_id=4)
  if (isUnknownRequest || isFacultyRequest || requestedRole === 'department-admin' || requestedRole === 'executiveadmin') {
    const facultyWhere = {
      [Op.or]: [
        { email },
        { faculty_college_code: email }
      ]
    };
    
    if (requestedRole === 'department-admin') {
      // Strict role check for HOD login if requested
      facultyWhere.role_id = 7;
    }

    user = await Faculty.findOne({
      where: facultyWhere,
      attributes: { include: ['password', 'role_id'] },
      include: [{
        model: models.Department,
        as: 'department',
        attributes: ['short_name', 'full_name'],
        required: false  // Use LEFT JOIN
      }]
    });

    if (user) {
      const isMatch = await user.matchPassword(password);
      if (isMatch && user.status === 'active') {
        userType = 'faculty';
        return sendTokenResponse(user, 200, res);
      }
      // If found but password fails, we don't return yet in case they exist in other tables
      // (though for role-based login we probably should if we are strict)
      user = null;
    }
  }

  // 2. Check for student in student_profile table (email, studentId, or rollNumber)
  if (isUnknownRequest || isStudentRequest) {
    user = await Student.findOne({
      where: {
        [Op.or]: [
          { email },
          { studentId: email },
          { rollNumber: email }
        ]
      },
      attributes: { exclude: ['userId'] },
      include: [{
        model: models.Department,
        as: 'department',
        attributes: ['short_name', 'full_name'],
        required: false  // Use LEFT JOIN
      }]
    });

    if (user) {
      const isMatch = await user.matchPassword(password);
      if (isMatch && user.status === 'active') {
        userType = 'student';
        return sendTokenResponse(user, 200, res);
      }
      user = null;
    }
  }

  // 3. Check for admin user in users table
  if (isUnknownRequest || isAdminRequest) {
    user = await User.findOne({
      where: { email },
      attributes: { include: ['password'] },
      include: [{ model: Role, as: 'role' }]
    });

    if (user) {
      if (!user.isActive) {
        return next(new ErrorResponse('Your account has been deactivated', 401));
      }

      // If this user is a department admin (role_id 7), validate using faculty_profiles
      if (user.role && user.role.role_id === 7) {
        const deptAdminFaculty = await Faculty.findOne({
          where: { 
            [Op.or]: [{ email }, { faculty_college_code: email }],
            role_id: 7 // Ensure we only match if they are truly an HOD in faculty_profiles
          },
          attributes: { include: ['password'] },
          include: [{
            model: models.Department,
            as: 'department',
            attributes: ['short_name', 'full_name'],
            required: false  // Use LEFT JOIN
          }]
        });

        if (!deptAdminFaculty) {
          return next(new ErrorResponse('Invalid credentials', 401));
        }

        const isFacultyMatch = await deptAdminFaculty.matchPassword(password);
        if (isFacultyMatch && deptAdminFaculty.status === 'active') {
          return sendTokenResponse(deptAdminFaculty, 200, res);
        }

        return next(new ErrorResponse('Invalid credentials', 401));
      }

      const isMatch = await user.matchPassword(password);
      if (isMatch) {
        userType = 'admin';
        return sendTokenResponse(user, 200, res);
      }
    }
  }

  // If no user found or password doesn't match in any allowed table
  return next(new ErrorResponse('Invalid credentials', 401));
});

// @desc      Login student
// @route     POST /api/v1/auth/student-login
// @access    Public
export const studentLogin = asyncHandler(async (req, res, next) => {
  let { studentId, password } = req.body;

  // allow sending either id or email under "studentId" field for backward compatibility
  const identifier = studentId?.toString().trim();

  // Validate identifier & password
  if (!identifier || !password) {
    return next(new ErrorResponse('Please provide student ID/email and password', 400));
  }

  // Check for student by id or email
  const student = await Student.findOne({
    where: {
      [Op.or]: [
        { studentId: identifier },
        { email: identifier },
        { rollNumber: identifier }
      ]
    },
    attributes: { exclude: ['userId'] },
    include: [
      {
        model: models.Department,
        as: 'department',
        attributes: ['short_name', 'full_name']
      }
    ]
  });

  if (!student) {
    return next(new ErrorResponse('Invalid credentials', 401));
  }

  // Check if student is active
  if (student.status !== 'active') {
    return next(new ErrorResponse('Your account has been deactivated', 401));
  }

  // Check if password matches
  const isMatch = await student.matchPassword(password);

  if (!isMatch) {
    return next(new ErrorResponse('Invalid credentials', 401));
  }

  // Update last login (if we add this field later)
  // student.lastLogin = new Date();
  // await student.save();

  await sendTokenResponse(student, 200, res);
});

// @desc      Get student details by student ID or email
// @route     GET /api/v1/auth/student-details/:identifier
// @access    Public


// @desc      Get faculty details by email or college code
// @route     GET /api/v1/auth/faculty-details/:identifier
// @access    Public


// @desc      Log user out / clear cookie
// @route     GET /api/v1/auth/logout
// @access    Private
export const logout = asyncHandler(async (req, res, next) => {
  await endSessionForToken(req);
  res.clearCookie('token', { httpOnly: true, path: '/' });
  res.cookie('token', 'none', {
    expires: new Date(0),
    httpOnly: true,
    path: '/',
  });

  res.status(200).json({
    success: true,
    data: {}
  });
});

// @desc      Get current logged in user
// @route     GET /api/v1/auth/me
// @access    Private
export const getMe = asyncHandler(async (req, res, next) => {
  const user = await selfRecord(req);
  if (!user) return next(new ErrorResponse('Account not found', 404));
  const data = user.toJSON();
  delete data.password;
  delete data.pwd;
  res.status(200).json({ success: true, data });
});

// @desc      Update user details (administrator accounts only; faculty and students have profile screens)
// @route     PUT /api/v1/auth/updatedetails
// @access    Private
export const updateDetails = asyncHandler(async (req, res, next) => {
  const user = await selfRecord(req);
  if (!user || user.constructor.name !== User.name) { // selfRecord returns an unscoped copy of the model
    return next(new ErrorResponse('Please use your profile page to update your details', 403));
  }
  const { name, email, phone } = req.body;
  await user.update({ name, email, phone });
  const data = user.toJSON();
  delete data.password;
  res.status(200).json({ success: true, data });
});

const changeOwnPassword = async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
    return next(new ErrorResponse('Please provide your current and new password', 400));
  }
  const account = await selfRecord(req);
  if (!account) return next(new ErrorResponse('Account not found', 404));
  if (!(await account.matchPassword(currentPassword))) {
    return next(new ErrorResponse('Password is incorrect', 400));
  }
  account.password = newPassword;
  await account.save();
  return sendTokenResponse(account, 200, res);
};

// @route     PUT /api/v1/auth/updatepassword | update-student-password | update-faculty-password
export const updatePassword = asyncHandler(changeOwnPassword);
export const updateStudentPassword = asyncHandler(changeOwnPassword);
export const updateFacultyPassword = asyncHandler(changeOwnPassword);

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const BAD_CODE = 'That code is wrong or has expired';

// @desc      Forgot password: email a 6-digit code
// @route     POST /api/v1/auth/forgotpassword
// @access    Public
export const forgotPassword = asyncHandler(async (req, res, next) => {
  const identifier = text(req.body.identifier ?? req.body.email);
  if (!identifier) return next(new ErrorResponse('Please enter your register number or email', 400));
  // Said before looking up the account, so it tells nothing about who has one
  if (!isEmailConfigured()) {
    res.locals.publicMessage = true; // server-side error wording is hidden otherwise
    const message = 'Password reset by email is not set up yet. Please contact the administrator.';
    return res.status(503).json({ success: false, error: message, message });
  }

  const found = await findAccountForReset(identifier);
  if (!found) {
    res.locals.publicMessage = true;
    return next(new ErrorResponse('No account was found for that register number or email. Check it or contact the administrator.', 404));
  }

  // The code goes to the email on the account. An account with none adds one first,
  // and proves it is theirs with the phone number the college holds.
  let sendTo = found.email;
  let added = '';
  if (!sendTo) {
    const newEmail = text(req.body.newEmail).toLowerCase();
    if (!newEmail) {
      return res.status(200).json({ success: true, step: 'email', data: 'This account has no email yet. Enter your email and the phone number registered with the college.' });
    }
    res.locals.publicMessage = true;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return next(new ErrorResponse('Please enter a valid email', 400));
    const phoneOk = phoneMatches(found, req.body.phone);
    if (phoneOk === null) return next(new ErrorResponse('Too many wrong tries. Try again after 15 minutes.', 429));
    if (!phoneOk) return next(new ErrorResponse('That phone number does not match the one the college holds for this account', 400));
    if ((await findAccountsByEmail(newEmail)).length) return next(new ErrorResponse('That email already belongs to another account. Use a different one', 409));
    sendTo = added = newEmail;
  }

  const code = await createResetCode(found.key, added);
  if (code) {
    // Not awaited, so a slow mail server does not hold up the page
    sendEmail({
      email: sendTo,
      subject: 'Your password reset code',
      message: `Your password reset code is ${code}\n\nIt works for ${CODE_MINUTES} minutes. If you did not ask for it, ignore this email: your password has not changed.`
    }).catch((err) => console.error('[forgotPassword] email not sent:', err.message));
  }

  const [name, domain] = sendTo.split('@');
  res.status(200).json({ success: true, step: 'code', sentTo: `${name.slice(0, 2)}***@${domain}`, data: 'A code has been sent to your email.' });
});

// @desc      Check the emailed code
// @route     POST /api/v1/auth/verify-reset-code
// @access    Public
export const verifyResetCode = asyncHandler(async (req, res, next) => {
  const found = await findAccountForReset(text(req.body.identifier ?? req.body.email));
  if (!found || !(await isResetCodeValid(found.key, text(req.body.code), text(req.body.newEmail).toLowerCase()))) {
    return next(new ErrorResponse(BAD_CODE, 400));
  }
  res.status(200).json({ success: true });
});

// @desc      Set a new password using the emailed code
// @route     PUT /api/v1/auth/resetpassword
// @access    Public
export const resetPassword = asyncHandler(async (req, res, next) => {
  const found = await findAccountForReset(text(req.body.identifier ?? req.body.email));
  const code = text(req.body.code);
  const added = found && !found.email ? text(req.body.newEmail).toLowerCase() : '';
  if (!found || !(await isResetCodeValid(found.key, code, added)) || !(await spendResetCode(found.key, code, added))) {
    return next(new ErrorResponse(BAD_CODE, 400));
  }

  for (const account of found.accounts) {
    account.password = req.body.password;
    if (added) account.email = added; // the code reached it, so it is theirs
    await account.save(); // also signs that account out everywhere
  }
  // Wrong tries made before the reset no longer count, under every name the person signs in with
  for (const name of [found.key, found.accounts[0].studentId, found.accounts[0].rollNumber, found.accounts[0].email, added, text(req.body.identifier ?? req.body.email)]) {
    if (name) clearLoginFailures(String(name));
  }

  res.status(200).json({ success: true, data: 'Password changed. Please sign in.' });
});

// @desc      Get admins by role
// @route     GET /api/v1/auth/admins/:role
// @access    Public

