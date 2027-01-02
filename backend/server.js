import { protect } from './middleware/auth.js';
import { hideServerErrorDetails } from './middleware/error.js';
import express from 'express';
import dotenv from 'dotenv';
import morgan from 'morgan';
import colors from 'colors';
import cookieParser from 'cookie-parser';
import mongoSanitize from 'express-mongo-sanitize';
import helmet from 'helmet';
import botGuard from './middleware/botGuard.js';
import { readApi } from './utils/apiHash.js';
import zlib from 'zlib';
import xss from 'xss-clean';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import hpp from 'hpp';
import cors from 'cors';
import fileupload from 'express-fileupload';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import errorHandler from './middleware/error.js';
import { rejectUnsafeFiles, uploadHeaders } from './utils/uploadSafety.js';
import ErrorResponse from './utils/errorResponse.js';
import connectDB from './config/db.js';
import seedSuperAdmin from './utils/initDB.js';

// Route files
import authRoutes from './routes/admin/auth.routes.js';
import userRoutes from './routes/admin/user.routes.js';
import departmentRoutes from './routes/admin/department.routes.js';
import adminSubjectRoutes from './routes/admin/subject.routes.js';
import facultyRoutes from './routes/faculty/faculty.routes.js';
import studentRoutes from './routes/student/student.routes.js';
import timetableRoutes from './routes/timetable/timetable.routes.js';
import timetableMasterRoutes from './routes/timetable/timetable-master.routes.js';
import timetableSlotsRoutes from './routes/timetable/timetable-slots.routes.js';
import timetableAlterationWorkflowRoutes from './routes/timetable/timetable-alteration.routes.js';
import timetableDisplayRoutes from './routes/timetable/timetable-display.routes.js';
import timetableManagementAdminRoutes from './routes/admin/timetable-management.routes.js';
import leaveRoutes from './routes/leave-attendance/leave.routes.js';
import attendanceRoutes from './routes/leave-attendance/attendance.routes.js';
import announcementRoutes from './routes/admin/announcement.routes.js';
import timetableManagementRoutes from './routes/department-admin/timetable-management.routes.js';
import breakTimingRoutes from './routes/department-admin/break-timing.routes.js';
import facultyAllocationRoutes from './routes/department-admin/faculty-allocation.routes.js';
import timetableNotificationRoutes from './routes/faculty/timetable-notification.routes.js';
import timetableAlterationRoutes from './routes/faculty/timetable-alteration.routes.js';
import leaveManagementRoutes from './routes/faculty/leaveManagement.routes.js';
import facultyAcademicsRoutes from './routes/faculty/academics.routes.js';
import studentAttendanceRoutes from './routes/studentAttendance.routes.js';
import coordinatorRoutes from './routes/department-admin/coordinator.routes.js';
import subjectRoutes from './routes/department-admin/subject.routes.js';
import roomRoutes from './routes/department-admin/room.routes.js';
import labRoutes from './routes/department-admin/lab.routes.js';
import classInchargeRoutes from './routes/department-admin/class-incharge.routes.js';
import subjectClassMappingRoutes from './routes/department-admin/subject-class-mapping.routes.js';
import deptAdminAcademicsRoutes from './routes/department-admin/academics.routes.js';
import generalSubjectRoutes from './routes/subject.routes.js';
import classRoutes from './routes/class.routes.js';
import supportStaffRoutes from './routes/support-staff.routes.js';
import principalRoutes from './routes/principal.routes.js';
import plannerRoutes from './routes/planner.routes.js';
import studentMarksRoutes from './routes/student/studentMarks.routes.js';
import studentProjectRoutes from './routes/student/studentProject.routes.js';
import studentCertificationRoutes from './routes/student/studentCertification.routes.js';
import studentExtracurricularRoutes from './routes/student/studentExtracurricular.routes.js';
import studentNotificationRoutes from './routes/student/studentNotification.routes.js';
import studentDisciplinaryRoutes from './routes/student/disciplinary.routes.js';
import studentLeaveRoutes from './routes/student/studentLeave.routes.js';
import studentLeaveApprovalRoutes from './routes/student/studentLeaveApproval.routes.js';
import studentSyllabusRoutes from './routes/student/studentSyllabus.routes.js';
import portfolioNotificationRoutes from './routes/student/portfolioNotification.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import ispinRoutes, { IspinFeedback } from './routes/ispin.routes.js';
import appRoutes from './routes/app.routes.js';
import approvalHistoryRoutes from './routes/approvalHistory.routes.js';
import examCellRoutes from './routes/exam-cell/examCell.routes.js';
import deptAdminMentorshipRoutes from './routes/department-admin/mentorship.routes.js';
import facultyMentorshipRoutes from './routes/faculty/mentorship.routes.js';
import executiveRoutes from './routes/admin/executive.routes.js';
import oversightRoutes from './routes/admin/oversight.routes.js';
import insightRoutes from './routes/insights.routes.js';
import promotionRoutes from './routes/promotion.routes.js';
import performanceRoutes from './routes/performance.routes.js';
import hourAlterationRoutes from './routes/faculty/hour-alteration.routes.js';
import hourAlterationReportRoutes from './routes/faculty/hour-alteration-report.routes.js';
import { PROMOTION_MODELS } from './models/Promotion.model.js';
import placementRoutes from './routes/faculty/placement-coordinator.routes.js';
import auditTrail from './middleware/audit.js';
import { startScheduler } from './services/scheduler.js';
import bulkRoutes from './routes/bulk.routes.js';
import { AuthSession } from './utils/sessions.js';
import { PushSubscription, DeviceToken, phonePushReady } from './utils/webPush.js';
import { ensureAttendanceStart } from './utils/attendanceStart.js';
import { ensureScheduledTable } from './utils/timetableDates.js';
import { ensureOfficeHead, ensureLibraryHod, ensurePlacementHod, ensureLibraryDepartment, ensurePhysicalHod, ensureExamCell } from './utils/officeHead.js';
import { importTimetables } from './utils/importTimetables.js';
import { promoteMech } from './utils/promoteMech.js';
import { restoreMfe } from './utils/restoreMfe.js';
import { publishWaitingTimetables } from './utils/publishTimetable.js';
import { resetHodLeave } from './controllers/faculty/staffLeaveForm.controller.js';
import { DeletedTimetable } from './controllers/timetable/timetable-master.controller.js';
import { PasswordResetCode } from './utils/passwordReset.js';
import { FirstHourPermission, Holiday, PendingHour } from './utils/attendanceHours.js';
import { CoursePlanVerification } from './models/CoursePlanVerification.model.js';
import { StaffLeaveForm, Signature, StaffLeaveAdjustment, StaffLeaveProof } from './models/StaffLeaveForm.model.js';
import staffLeaveRoutes from './routes/staffLeave.routes.js';
import { StudentTransferHistory } from './models/StudentTransferHistory.model.js';
import transferCertificateRoutes from './routes/transfer-certificate.routes.js';
import { CollegeSetting, loadSettings } from './utils/collegeSettings.js';
import collegeSettingsRoutes from './routes/college-settings.routes.js';
import courseTemplateRoutes from './routes/course-templates.routes.js';
import { InternalExamCycle, InternalExam, CoachingHour } from './utils/internalExams.js';
import { startAttendanceWatch } from './services/attendanceWatch.js';
import holidayRoutes from './routes/holiday.routes.js';
import { models } from './models/index.js';
import { EXTRA_MODELS } from './models/Extras.model.js';
import { ATTENDANCE_WORKFLOW_MODELS } from './models/AttendanceWorkflow.model.js';

// Load env vars
dotenv.config();

// Initialize Sequelize models (associations)
import initModels from './models/index.js';
import pastRecordsRoutes from './routes/pastRecords.routes.js';
import pastAccessRoutes from './routes/pastAccess.routes.js';
import { PastAccessRequest } from './utils/pastAccess.js';
import addMissingColumns from './utils/addMissingColumns.js';
import { firstYearToSH } from './utils/firstYear.js';
import { ensureRecordLock } from './utils/recordLock.js';
import { expireLeavesDaily } from './utils/expireLeaves.js';
import { ensureLeaveAdmin } from './utils/leaveAdmin.js';
import { archiveExistingSubjectsOnce } from './utils/archiveSubjects.js';
import { dropSingleSectionLettersOnce } from './utils/classNames.js';
initModels();

// Connect to database
connectDB().then(async () => {
  for (const name of [...EXTRA_MODELS, ...PROMOTION_MODELS, ...ATTENDANCE_WORKFLOW_MODELS]) await models[name].sync(); // creates only the added tables, if missing
  await AuthSession.sync();
  await PushSubscription.sync();
  await DeviceToken.sync();
  await IspinFeedback.sync();
  await DeletedTimetable.sync();
  await ensureAttendanceStart();
  await ensureScheduledTable();
  
  // said at every start: without the Firebase key no phone gets a notification, and nothing else shows it
  console.log(phonePushReady() ? 'Phone notifications: ready' : 'Phone notifications: OFF. Set FIREBASE_SERVICE_ACCOUNT_PATH in backend/.env (see DEPLOY-UBUNTU.txt).');
  await PasswordResetCode.sync();
  await FirstHourPermission.sync();
  await PendingHour.sync();
  await CoursePlanVerification.sync();
  await StaffLeaveForm.sync();
  await StaffLeaveAdjustment.sync();
  await Signature.sync();
  await StaffLeaveProof.sync();
  await StudentTransferHistory.sync();
  await InternalExamCycle.sync();
  await InternalExam.sync();
  await CoachingHour.sync();
  await Holiday.sync();
  await CollegeSetting.sync();
  await loadSettings();
  await PastAccessRequest.sync();
  await addMissingColumns();
  await firstYearToSH();
  await ensureRecordLock(); // promoted semesters are view-only
  await promoteMech().catch((err) => console.error('MECH not moved to the even semester:', err.message));
  await importTimetables(); // after the promotion, so they land in the new classes
  await publishWaitingTimetables().catch((err) => console.error('Draft timetables not published:', err.message));
  await resetHodLeave().catch((err) => console.error('IT HOD leave not reset:', err.message));
  await ensureOfficeHead().catch((err) => console.error('Office Head not set up:', err.message));
  await ensureLibraryHod().catch((err) => console.error('libraryhod not set up:', err.message));
  await ensureLibraryDepartment().catch((err) => console.error('Library department not set up:', err.message));
  await ensurePlacementHod().catch((err) => console.error('Placement HOD not set up:', err.message));
  await ensurePhysicalHod().catch((err) => console.error('physicalhod not set up:', err.message));
  await ensureExamCell().catch((err) => console.error('Exam cell not set up:', err.message));
  await ensureLeaveAdmin().catch((err) => console.error('Leave Admin not added:', err.message));
  await archiveExistingSubjectsOnce();
  await restoreMfe().catch((err) => console.error('M.E. MFE subjects not restored, will try again at the next start:', err.message));
  await dropSingleSectionLettersOnce();
  console.log('Database connected successfully');
  startScheduler();
  startAttendanceWatch();
  // Only run the seeder when explicitly requested. Set SEED_SUPERADMIN=true
  // (e.g. in development when you need to recreate credentials).
  if (process.env.SEED_SUPERADMIN === 'true') {
    seedSuperAdmin().then(() => {
      console.log('Seeding completed');
      startServer();
    }).catch(err => {
      console.error('Seeding failed:', err);
      process.exit(1);
    });
  } else {
    // skip seeding and just start
    startServer();
  }
}).catch(err => {
  console.error('Database connection failed:'.red.bold, err.message);
  console.warn('⚠️  Starting server in DEGRADED MODE (no database). API endpoints that require DB will fail at request time.'.yellow.bold);
  startServer();
});

const startServer = () => {
  console.log('Starting server setup...');

  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);

  const app = express();
  // Behind Nginx on the same machine: rate limits and https checks must see the visitor, not the proxy
  app.set('trust proxy', 'loopback');
  app.use(botGuard);

  // DISABLE ETags to prevent 304 Not Modified responses with empty bodies
  app.disable('etag');

  const uploader = fileupload();

  // Body parser with increased limits for file uploads
  app.use(hideServerErrorDetails);
  app.use(express.json({ limit: '10mb' }));
  // Large replies (student and staff lists) go out gzipped: about a tenth of the size on a phone
  app.use('/api', (req, res, next) => {
    if (!req.acceptsEncodings().includes('gzip')) return next();
    const json = res.json.bind(res);
    res.json = (body) => {
      const text = JSON.stringify(body);
      if (!text || text.length < 2048 || res.get('Content-Encoding')) return json(body);
      zlib.gzip(text, (error, packed) => {
        if (error) return json(body);
        res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip' }).vary('Accept-Encoding').send(packed);
      });
      return res;
    };
    next();
  });
  app.use(express.urlencoded({ limit: '10mb', extended: true }));

  // Static files should be served BEFORE any complex middleware to avoid overhead/crashes
  const publicPath = path.join(__dirname, 'public');
  const uploadsBaseDir = path.resolve(__dirname, 'public', 'uploads');
  // Uploaded files are only for signed-in users (the browser sends the session cookie)
  app.use('/uploads', cookieParser(), protect);
  app.use(express.static(publicPath, { setHeaders: uploadHeaders(uploadsBaseDir) }));
  console.log('Serving static files from:', publicPath);

  // The built website, so the Android app (and browsers) can open it from this server
  const webDist = path.join(__dirname, '..', 'frontend', 'dist');
  if (fs.existsSync(path.join(webDist, 'index.html'))) {
    app.use(express.static(webDist, { index: 'index.html' }));
    app.get(/^\/(?!api\/|uploads\/|socket\.io)[^.]*$/, (req, res) => res.sendFile(path.join(webDist, 'index.html')));
    console.log('Serving the website from:', webDist);
  }

  // Handle missing uploads safely with directory traversal guard
  const MISSING_PHOTO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#e5e7eb"/><circle cx="50" cy="38" r="18" fill="#9ca3af"/><path d="M14 100c0-22 16-36 36-36s36 14 36 36z" fill="#9ca3af"/></svg>';
  app.use('/uploads', (req, res, next) => {
    try {
      const decodedPath = decodeURIComponent(req.path);
      const safePath = path.normalize(decodedPath).replace(/^(\.\.[\/\\])+/, '');
      const resolvedPath = path.resolve(uploadsBaseDir, '.' + safePath);

      // Path traversal check
      if (!resolvedPath.startsWith(uploadsBaseDir)) {
        return res.status(403).json({ success: false, message: 'Access forbidden: Invalid path' });
      }

      if (!fs.existsSync(resolvedPath)) {
        // A missing photo gets a plain placeholder (never an error); any other missing file is a 404
        if (!/\.(jpe?g|png|gif|webp)$/i.test(resolvedPath)) return res.status(404).end();
        res.set('Cache-Control', 'private, max-age=300');
        return res.type('image/svg+xml').send(MISSING_PHOTO);
      }
    } catch (error) {
      console.error('Error checking file path:', error);
    }
    next();
  });

  // Cookie parser
  app.use(cookieParser());

  // Dev logging middleware
  if (process.env.NODE_ENV === 'development') {
    app.use(morgan('dev'));
  }

  // File uploading - skip for routes using Multer to avoid conflicts
  app.use((req, res, next) => {
    // Explicit list of paths that MUST be handled by Multer
    const multerPaths = [
      '/api/v1/student-leaves',
      '/api/v1/student/certifications',
      '/api/v1/student/projects',
      '/api/v1/student/extracurricular',
      '/api/v1/student/sports',
      '/api/v1/leave',
      '/api/v1/timetable/bulk-upload',
      '/api/v1/students/me/photo',
      '/api/v1/students/me/family-photo',
      '/api/v1/students/me/reference-photo',
      '/api/v1/students/bulk/upload'
    ];

    // Check if the current request path starts with any of the multerPaths
    const isMulterRoute = multerPaths.some(p => req.path.startsWith(p)) ||
      req.path.includes('student-leaves') ||
      req.path.includes('student/projects') ||
      req.path.includes('student/certifications') ||
      req.path.includes('family-photo') ||
      req.path.includes('reference-photo') ||
      // Match photo routes: /api/v1/students/:id/photo
      (req.path.includes('/students/') && req.path.endsWith('/photo'));

    if (isMulterRoute) {
      if (process.env.NODE_ENV === 'development') {
        console.log(`[MULTER-SKIP] Bypassing express-fileupload for: ${req.method} ${req.path}`.cyan);
      }
      return next();
    }

    // Use express-fileupload for all other routes (admin, faculty, etc.)
    // Only apply for state-changing methods AND non-multer routes
    const isStateChangingMethod = ['POST', 'PUT', 'PATCH'].includes(req.method);
    
    if (isStateChangingMethod && !isMulterRoute) {
      if (process.env.NODE_ENV === 'development' && req.path.includes('/api/v1/')) {
        console.log(`[FILE-MW] Processing: ${req.method} ${req.path}`.magenta);
      }
      return uploader(req, res, (err) => (err ? next(err) : rejectUnsafeFiles(req, res, next)));
    }
    
    next();
  });

  // Security middlewares - apply Helmet globally to secure HTTP headers
  app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" }
  }));
  app.use('/api', mongoSanitize());
  app.use('/api', xss());

  // Prevent brute force attacks on authentication routes
  const authLimiter = (options) => rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: { success: false, message: 'Too many authentication attempts. Please try again after 15 minutes.' },
    standardHeaders: true,
    legacyHeaders: false,
    ...options
  });
  // Only wrong passwords count here: a whole campus can share one internet address
  app.use(['/api/v1/auth/login', '/api/v1/auth/student-login'], authLimiter({ skipSuccessfulRequests: true }));
  app.use(['/api/v1/auth/forgotpassword', '/api/v1/auth/verify-reset-code', '/api/v1/auth/resetpassword'], authLimiter());

  // General request throttle. A signed-in user is counted on their own, because a campus shares one
  // internet address; everyone else is counted per address (API_RATE_LIMIT overrides).
  const signedIn = (req) => {
    try {
      const decoded = jwt.verify(String(req.headers.authorization || '').replace(/^Bearer /, ''), process.env.JWT_SECRET);
      return `${decoded.type}-${decoded.id}`;
    } catch { return null; }
  };
  app.use('/api', rateLimit({
    windowMs: 10 * 60 * 1000,
    max: (req) => Number(process.env.API_RATE_LIMIT) || (signedIn(req) ? 1500 : 300),
    keyGenerator: (req) => signedIn(req) || req.ip,
    message: { success: false, error: 'Too many requests. Please wait a few minutes.' },
    standardHeaders: true,
    legacyHeaders: false
  }));

  // Prevent http param pollution
  app.use(hpp());

  // Only the app's own address may call the API from a browser. To open it from another address
  // (for example a phone on the same network), add it to FRONTEND_URL, separated by commas.
  const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:8086')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean)
    .flatMap((origin) => [origin, origin.replace('//localhost', '//127.0.0.1')]);

  app.use(cors((req, done) => done(null, {
    origin: (origin, callback) => {
      // No Origin header: scripts, mobile apps and same-origin reads. A browser also names
      // the origin when it posts to the very server that served the page.
      if (!origin || allowedOrigins.includes(origin) || origin === `${req.protocol}://${req.get('host')}`) {
        return callback(null, true);
      }
      return callback(new ErrorResponse('This web address is not allowed to call the API', 403));
    },
    credentials: true
  })));

  app.use('/api', auditTrail);

  // Mount routers
  app.use('/api/v1/bulk', bulkRoutes);
  app.use('/api/v1/app', appRoutes);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/departments', departmentRoutes);
  app.use('/api/v1/admin/subjects', adminSubjectRoutes);
  app.use('/api/v1/admin/classes', classRoutes);
  app.use('/api/v1/faculty/placement', placementRoutes); // before /faculty/:id
  app.use('/api/v1/faculty', facultyRoutes);
  app.use('/api/v1/students', studentRoutes);
  app.use('/api/v1/subjects', generalSubjectRoutes);
  app.use('/api/v1/classes', classRoutes);
  app.use('/api/v1/support-staff', supportStaffRoutes);
  app.use('/api/v1/principal', principalRoutes);
  app.use('/api/v1/planner', plannerRoutes);
  app.use('/api/v1/transfer-certificates', transferCertificateRoutes);
  app.use('/api/v1/timetable', timetableRoutes);
  app.use('/api/v1/timetable-display', timetableDisplayRoutes);
  app.use('/api/v1/timetable-master', timetableMasterRoutes);
  app.use('/api/v1/timetable-master/:masterId/slots', timetableSlotsRoutes);
  app.use('/api/v1/alteration', timetableAlterationWorkflowRoutes);
  app.use('/api/v1/timetable-management', timetableManagementAdminRoutes);
  app.use(['/api/v1/leave', '/api/v1/hour-alterations', '/api/v1/staff-leave', '/api/v1/student-leaves', '/api/v1/executive'], expireLeavesDaily);
  app.use('/api/v1/leave', leaveRoutes);
  app.use('/api/v1/staff-leave', staffLeaveRoutes);
  app.use('/api/v1/attendance', attendanceRoutes);
  app.use('/api/v1/announcements', announcementRoutes);
  app.use('/api/v1/department-admin/timetable', timetableManagementRoutes);
  app.use('/api/v1/department-admin/break-timings', breakTimingRoutes);
  app.use('/api/v1/department-admin/faculty-allocations', facultyAllocationRoutes);
  app.use('/api/v1/department-admin/coordinators', coordinatorRoutes);
  app.use('/api/v1/department-admin/subjects', subjectRoutes);
  app.use('/api/v1/department-admin/subject-class-mappings', subjectClassMappingRoutes);
  app.use('/api/v1/department-admin/rooms', roomRoutes);
  app.use('/api/v1/department-admin/labs', labRoutes);
  app.use('/api/v1/department-admin/class-incharges', classInchargeRoutes);
  app.use('/api/v1/department-admin/academics', deptAdminAcademicsRoutes);
  app.use('/api/v1/department-admin/mentorship', deptAdminMentorshipRoutes);
  app.use('/api/v1/faculty/notifications', timetableNotificationRoutes);
  app.use('/api/v1/faculty/timetable/alterations', timetableAlterationRoutes);
  app.use('/api/v1/faculty/academics', facultyAcademicsRoutes);
  app.use('/api/v1/faculty/mentorship', facultyMentorshipRoutes);
  app.use('/api/v1/faculty', leaveManagementRoutes);
  app.use('/api/v1/student/marks', studentMarksRoutes);
  app.use('/api/v1/student/projects', studentProjectRoutes);
  app.use('/api/v1/student/certifications', studentCertificationRoutes);
  app.use('/api/v1/student/extracurricular', studentExtracurricularRoutes);
  app.use('/api/v1/student/notifications', studentNotificationRoutes);
  app.use('/api/v1/student/attendance', studentAttendanceRoutes);
  app.use('/api/v1/student/disciplinary', studentDisciplinaryRoutes);
  app.use('/api/v1/student-leaves/approvals', studentLeaveApprovalRoutes); // MUST be before /student-leaves to avoid :id shadowing
  app.use('/api/v1/student-leaves', studentLeaveRoutes);
  app.use('/api/v1/student/portfolio-notifications', portfolioNotificationRoutes);
  // General student prefix LAST so specific /student/* routes take priority
  app.use('/api/v1/student', studentSyllabusRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/ispin', ispinRoutes);
  app.use('/api/v1/approval-history', approvalHistoryRoutes);
  app.use('/api/v1/exam-cell', examCellRoutes);
  app.use('/api/v1/executive', oversightRoutes);
  app.use('/api/v1/executive', executiveRoutes);
  app.use('/api/v1/insights', insightRoutes);
  app.use('/api/v1/promotions', promotionRoutes);
  app.use('/api/v1/past-records', pastRecordsRoutes);
  app.use('/api/v1/past-access', pastAccessRoutes);
  app.use('/api/v1/holidays', holidayRoutes);
  app.use('/api/v1/college-settings', collegeSettingsRoutes);
  app.use('/api/v1/course-templates', courseTemplateRoutes);
  app.use('/api/v1/performance', performanceRoutes);
  app.use('/api/v1/hour-alterations', hourAlterationRoutes);
  app.use('/api/v1/hour-alteration-report', hourAlterationReportRoutes);

  // Dashboard stats - real counts from DB
  app.get('/api/v1/dashboard/stats', async (req, res) => {
    try {
      const { models } = await import('./models/index.js');
      const { Student, Faculty, Department } = models;

      const [totalStudents, totalFaculty, totalDepartments] = await Promise.all([
        Student.count(),
        Faculty.count({ where: { status: ['active', 'on_leave'] } }),
        Department.count()
      ]);

      res.status(200).json({
        success: true,
        data: {
          totalStudents,
          totalFaculty,
          totalDepartments
        }
      });
    } catch (err) {
      console.error('[DASHBOARD STATS] Error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to fetch dashboard stats' });
    }
  });

  // Health check
  app.get('/api/v1/health', (req, res) => {
    res.status(200).json({ success: true, message: 'NS-ERP API is running' });
  });


  app.use('/api', (req, res) => res.status(404).json({ success: false, error: 'Route not found', message: 'Route not found' }));
  app.use(errorHandler);

  const PORT = process.env.PORT || 5000;

  // before Express sees it, so every rule and log works on the real address
  const server = http.createServer((req, res) => {
    req.url = readApi(req.url) || req.url;
    app(req, res);
  }).listen(PORT)
    .on('listening', () => {
      console.log(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`.yellow.bold);
      // On the live server only warnings and errors are logged: the per-request debug lines are large and
      // slow every request. Set DEBUG_LOGS=1 to bring them back.
      if (process.env.NODE_ENV === 'production' && !process.env.DEBUG_LOGS) {
        console.log = () => {};
        console.debug = () => {};
      }
    })
    .on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`\n[ERROR] Port ${PORT} is already in use.`.red.bold);
        console.error(`This usually happens when a previous server instance is still running.`.yellow);
        console.error(`Attempting to fix this for you...`.cyan);

        // On Windows, attempts to kill the process on that port
        import('child_process').then(cp => {
          cp.exec(`taskkill /F /IM node.exe /FI "WINDOWTITLE eq nodemon"`, (error) => {
            process.exit(1);
          });
        });
      } else {
        console.error(err);
        process.exit(1);
      }
    });

  // Log a stray rejection instead of taking the whole server down
  process.on('unhandledRejection', (err) => {
    console.error('Unhandled promise rejection:'.red, err?.stack || err);
  });
};
