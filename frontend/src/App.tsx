import { Suspense, lazy } from 'react';

import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { Toaster as PageToasts } from '@/components/ui/toaster';
import { AuthProvider } from '@/contexts/AuthContext';
import { PageTransitionLoader } from '@/components/common/PageTransitionLoader';

// Admin Pages
const SupportStaff = lazy(() => import('./pages/admin/SupportStaff'));
const SuperAdminLayout = lazy(() => import('./pages/admin/superadmin/components/layout/AdminLayout').then((m) => ({ default: m.AdminLayout })));
const SuperAdminDashboard = lazy(() => import('./pages/admin/superadmin/Dashboard'));
const SuperAdminStudents = lazy(() => import('./pages/admin/superadmin/Students'));
const SuperAdminFaculty = lazy(() => import('./pages/admin/superadmin/Faculty'));
const SuperAdminDepartments = lazy(() => import('./pages/admin/superadmin/Departments'));
const SuperAdminClasses = lazy(() => import('./pages/admin/superadmin/Classes'));
const SuperAdminPromotion = lazy(() => import('./pages/admin/superadmin/Promotion'));
const TransferCertificates = lazy(() => import('./pages/admin/superadmin/TransferCertificates'));
const SuperAdminAccessRequests = lazy(() => import('./pages/admin/superadmin/AccessRequests'));
const LeaveOffice = lazy(() => import('./pages/admin/superadmin/LeaveOffice'));
const SuperAdminFeedback = lazy(() => import('./pages/admin/superadmin/Feedback'));
const SuperAdminHolidays = lazy(() => import('./pages/admin/superadmin/Holidays'));
const SuperAdminSettings = lazy(() => import('./pages/admin/superadmin/Settings'));
const SuperAdminPastRecords = lazy(() => import('./pages/admin/superadmin/PastRecords'));
const SuperAdminReports = lazy(() => import('./pages/admin/superadmin/Reports'));
const SuperAdminHourAlterations = lazy(() => import('./pages/admin/superadmin/HourAlterations'));
const SuperAdminBackup = lazy(() => import('./pages/admin/superadmin/Backup'));
const SuperAdminAdmins = lazy(() => import('./pages/admin/superadmin/Admins'));
const SuperAdminTimeTable = lazy(() => import('./pages/admin/superadmin/TimeTable'));
const SuperAdminFacultyProfile = lazy(() => import('./pages/admin/superadmin/FacultyProfile'));
const SuperAdminStudentProfile = lazy(() => import('./pages/admin/superadmin/StudentProfile'));
const SuperAdminAnnouncements = lazy(() => import('./pages/admin/superadmin/Announcements'));
const SuperAdminAnnouncementDetail = lazy(() => import('./pages/admin/superadmin/AnnouncementDetail'));
const SuperAdminSubjectManagement = lazy(() => import('./pages/admin/superadmin/SubjectManagement'));
// Executive Admin Routes
const ExecutiveAdminRoutes = lazy(() => import('@/pages/admin/executive/ExecutiveAdminRoutes'));

// academic admin pages
const AcademicAdminDashboard = lazy(() => import('./pages/admin/academic/Dashboard'));
const AcademicStudents = lazy(() => import('./pages/admin/academic/Students'));
const AcademicFaculty = lazy(() => import('./pages/admin/academic/Faculty'));
const AcademicDepartments = lazy(() => import('./pages/admin/academic/Departments'));
const AcademicReports = lazy(() => import('./pages/admin/academic/Reports'));
const AcademicPastRecords = lazy(() => import('./pages/admin/academic/PastRecords'));
const AcademicAnnouncements = lazy(() => import('./pages/admin/academic/Announcements'));
const AcademicAnnouncementDetail = lazy(() => import('./pages/admin/academic/AnnouncementDetail'));
const ExamCellRoutes = lazy(() => import('./pages/admin/exam-cell/ExamCellRoutes'));
// authentications   
import LockNotice from '@/components/common/LockNotice';
import IspinBot from '@/components/common/IspinBot';
import { hiddenWindow, hideCurrentAddress } from '@/lib/pageHash';
import ForcePasswordChange from './components/common/ForcePasswordChange';
import Login from './pages/auth/Login';
import Landing from './pages/auth/Landing';
const PrincipalHome = lazy(() => import('./pages/admin/executive/Home'));
const AccountProfile = lazy(() => import('./components/common/AccountProfile'));
const AcademicLayout = lazy(() => import('./pages/admin/academic/components/layout/AdminLayout').then((m) => ({ default: m.AdminLayout })));
const SecretaryProfile = lazy(() => import('./components/common/OwnProfile'));
import ForgotPassword from './pages/auth/ForgotPassword';
const ChangePassword = lazy(() => import('./pages/auth/ChangePassword'));
import RequireRole from './components/common/RequireRole';
import NotFound from './pages/auth/NotFound';

// Faculty Routes
const FacultyRoutes = lazy(() => import('./pages/faculty/FacultyRoutes'));

// Department Admin Routes
const DepartmentAdminRoutes = lazy(() => import('./pages/admin/department-admin/DepartmentAdminRoutes'));

// Student Routes
const StudentRoutes = lazy(() => import('./pages/student/StudentRoutes'));


import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';

const queryClient = new QueryClient();

const SUPER = ['super-admin', 'superadmin', 'placement_cell_admin', 'research_development_admin'];
const ACADEMIC = ['academicadmin', 'academic', 'super-admin', 'superadmin'];
const PRINCIPAL = ['executive', 'executiveadmin', 'principal', 'vice-principal', 'secretary', 'super-admin', 'superadmin', 'admin'];
const guard = (roles: string[] | undefined, page: JSX.Element) => <RequireRole roles={roles}>{page}</RequireRole>;

// Suppress Sonner state warning - it's a library internals issue that doesn't affect functionality
// Using a more robust approach with early init before any renders
if (typeof window !== 'undefined' && !('__errorSuppressed' in window)) {
  (window as any).__errorSuppressed = true;
  const originalError = console.error;
  const originalWarn = console.warn;
  
  console.error = (...args: any[]) => {
    if (!args || args.length === 0) {
      return originalError.apply(console, args);
    }

    const message = String(args[0]);

    // Suppress React render phase setState warnings from sonner/toast/UI library internals
    if (
      /Cannot update a component.*while rendering a different component/i.test(message) ||
      /Cannot update a component|setState|state update/i.test(message)
    ) {
      if (/ForwardRef|Toaster|sonner|toast/i.test(args.join('|'))) {
        return; // Suppressed - known library internals issue
      }
    }

    return originalError.apply(console, args);
  };

  console.warn = (...args: any[]) => {
    const message = String(args[0]);
    if (/sonner|toast|Toaster|ForwardRef/i.test(message)) {
      return; // Suppress sonner warnings
    }
    return originalWarn.apply(console, args);
  };
}


// Main app routes and logic (without Toaster)
const AppRoutes = () => (
  <BrowserRouter window={hiddenWindow}>
    <AuthProvider>
      <ForcePasswordChange />
      <LockNotice />
      <IspinBot />
      <PageTransitionLoader />
      <Suspense fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
        </div>
      }>
      <Routes>
        {/* Landing page; signed-in users are passed on to their dashboard */}
        <Route path="/" element={<Landing />} />

        {/* Universal Auth */}
        <Route path="/login" element={<Login />} />
        <Route path="/admin" element={<Navigate to="/login" replace />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/forgot-password/code" element={<ForgotPassword />} />
        <Route path="/forgot-password/new" element={<ForgotPassword />} />
        <Route path="/admin/secretary" element={guard(PRINCIPAL, <PrincipalHome />)} />
        <Route path="/admin/secretary/profile" element={guard(PRINCIPAL, <SecretaryProfile />)} />
        <Route path="/admin/change-password" element={guard(undefined, <ChangePassword />)} />

        {/* Super Admin Routes */}
        <Route path="/admin/superadmin" element={guard(SUPER, <SuperAdminDashboard />)} />
        <Route path="/admin/superadmin/leave" element={guard(['super-admin', 'superadmin'], <LeaveOffice />)} />
        <Route path="/admin/superadmin/profile" element={guard(SUPER, <SuperAdminLayout><AccountProfile /></SuperAdminLayout>)} />
        <Route path="/admin/superadmin/admins" element={guard(SUPER, <SuperAdminAdmins />)} />
        <Route path="/admin/superadmin/timetable" element={guard(SUPER, <SuperAdminTimeTable />)} />
        <Route path="/admin/superadmin/students" element={guard(SUPER, <SuperAdminStudents />)} />
        <Route path="/admin/superadmin/students/:id" element={guard(SUPER, <SuperAdminStudentProfile />)} />
        <Route path="/admin/superadmin/support-staff" element={guard(SUPER, <SuperAdminLayout><SupportStaff canEdit /></SuperAdminLayout>)} />
        <Route path="/admin/superadmin/faculty" element={guard(SUPER, <SuperAdminFaculty />)} />
        <Route path="/admin/superadmin/faculty/:id" element={guard(SUPER, <SuperAdminFacultyProfile />)} />
        <Route path="/admin/superadmin/departments" element={guard(SUPER, <SuperAdminDepartments />)} />
        <Route path="/admin/superadmin/classes" element={guard(SUPER, <SuperAdminClasses />)} />
        <Route path="/admin/superadmin/promotion" element={guard(SUPER, <SuperAdminPromotion />)} />
        <Route path="/admin/superadmin/transfer-certificates" element={guard(SUPER, <TransferCertificates />)} />
        <Route path="/admin/superadmin/past-records" element={guard(SUPER, <SuperAdminPastRecords />)} />
        <Route path="/admin/superadmin/access-requests" element={guard(SUPER, <SuperAdminAccessRequests />)} />
        <Route path="/leave-admin" element={guard(['leave-admin'], <LeaveOffice />)} />
        <Route path="/admin/superadmin/feedback" element={guard(['super-admin', 'superadmin'], <SuperAdminFeedback />)} />
        <Route path="/admin/superadmin/holidays" element={guard(SUPER, <SuperAdminHolidays />)} />
        <Route path="/admin/superadmin/settings" element={guard(SUPER, <SuperAdminSettings />)} />
        <Route path="/admin/superadmin/reports" element={guard(SUPER, <SuperAdminReports />)} />
        <Route path="/admin/superadmin/hour-alteration-report" element={guard(SUPER, <SuperAdminHourAlterations />)} />
        <Route path="/admin/superadmin/backup" element={guard(SUPER, <SuperAdminBackup />)} />
        <Route path="/admin/superadmin/announcements" element={guard(SUPER, <SuperAdminAnnouncements />)} />
        <Route path="/admin/superadmin/announcements/:id" element={guard(SUPER, <SuperAdminAnnouncementDetail />)} />
        <Route path="/admin/superadmin/subjects" element={guard(SUPER, <SuperAdminSubjectManagement />)} />

        {/* Executive Admin Routes */}
        <Route path="/admin/executive/*" element={<ExecutiveAdminRoutes />} />

        {/* Academic Admin Routes */}
        <Route path="/admin/academic" element={guard(ACADEMIC, <AcademicAdminDashboard />)} />
        <Route path="/admin/academic/profile" element={guard(ACADEMIC, <AcademicLayout><AccountProfile /></AcademicLayout>)} />
        <Route path="/admin/academic/students" element={guard(ACADEMIC, <AcademicStudents />)} />
        <Route path="/admin/academic/faculty" element={guard(ACADEMIC, <AcademicFaculty />)} />
        <Route path="/admin/academic/departments" element={guard(ACADEMIC, <AcademicDepartments />)} />
        <Route path="/admin/academic/reports" element={guard(ACADEMIC, <AcademicReports />)} />
        <Route path="/admin/academic/past-records" element={guard(ACADEMIC, <AcademicPastRecords />)} />
        <Route path="/admin/academic/announcements" element={guard(ACADEMIC, <AcademicAnnouncements />)} />
        <Route path="/admin/academic/announcements/:id" element={guard(ACADEMIC, <AcademicAnnouncementDetail />)} />

        {/* Department Admin Routes */}
        <Route path="/admin/department-admin/*" element={guard(['department-admin'], <DepartmentAdminRoutes />)} />

        {/* Exam Cell Admin Routes */}
        <Route path="/admin/exam-cell/*" element={guard(['exam_cell_admin', 'exam-cell-admin'], <ExamCellRoutes />)} />

        {/* Student Routes */}
        <Route path="/student/*" element={guard(['student'], <StudentRoutes />)} />

        {/* Faculty Routes */}
        <Route path="/faculty/*" element={guard(['faculty', 'department-admin'], <FacultyRoutes />)} />

        {/* Redirects */}
        <Route path="/dashboard" element={<Navigate to="/" replace />} />
        {/* NotFound for all unmatched routes */}
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
    </AuthProvider>
  </BrowserRouter>
);

hideCurrentAddress();

const App = () => {
  return (
    <>
      <Toaster />
      <PageToasts />
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          {/* App routes run independently */}
          <AppRoutes />
        </TooltipProvider>
      </QueryClientProvider>
    </>
  );
};

export default App;
