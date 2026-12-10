import { loginGuard } from '../../utils/loginGuard.js';
import { validateNewPassword } from '../../utils/passwordPolicy.js';
import express from 'express';
import {
  register,
  login,
  studentLogin,
  logout,
  getMe,
  forgotPassword,
  resetPassword,
  verifyResetCode,
  removeAvatar,
  updateDetails,
  updatePassword,
  updateStudentPassword,
  updateFacultyPassword,
  uploadAvatar,
  uploadStudentAvatar,
} from '../../controllers/admin/auth.controller.js';

import { protect, authorize } from '../../middleware/auth.js';

const router = express.Router();

// creating accounts (any role) is reserved for a signed-in super admin
router.post('/register', protect, authorize('superadmin'), register);
router.post('/login', loginGuard, login);
router.post('/student-login', loginGuard, studentLogin);


router.get('/logout', logout);
router.post('/logout', logout);
router.get('/me', protect, getMe);
router.post('/avatar', protect, uploadAvatar);
router.delete('/avatar', protect, removeAvatar);
router.post('/student-avatar', protect, uploadStudentAvatar);
router.put('/updatedetails', protect, updateDetails);
router.put('/updatepassword', protect, validateNewPassword, updatePassword);
router.put('/update-student-password', protect, validateNewPassword, updateStudentPassword);
router.put('/update-faculty-password', protect, validateNewPassword, updateFacultyPassword);
router.post('/forgotpassword', forgotPassword);
router.post('/verify-reset-code', verifyResetCode);
router.put('/resetpassword', validateNewPassword, resetPassword);

export default router;
