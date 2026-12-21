import { useAuth } from '@/contexts/AuthContext';
import { HourAlterationReport } from '@/components/HourAlterationReport';
import { LeaveApplication, StaffLeaveOverview } from '@/components/staffLeave/StaffLeave';
import { Routes, Route, Navigate } from 'react-router-dom';
import ExecutiveProtectedRoute from './components/common/ProtectedRoute';
import Profile from '@/components/common/OwnProfile';
import PrincipalHome from './Home';
import PrincipalAttendance from '@/pages/admin/principal/Attendance';
import { NominalRoll, StudentProfiles } from '@/pages/admin/principal/Students';
import { StudentProfilePage, FacultyProfilePage } from '@/pages/admin/principal/Profiles';
import FacultyDirectory from '@/pages/admin/principal/FacultyDirectory';
import Planner from '@/pages/admin/principal/Planner';
import CoursePlans from '@/pages/admin/principal/CoursePlans';
import TransferCertificates from '@/components/common/TransferCertificates';
import ComingSoon from '@/pages/admin/principal/ComingSoon';
import ExecutiveLeaveRequests from './LeaveRequests';
import AcademicPerformance from './AcademicPerformance';
import ExecutiveReports from './Reports';
import ExecutivePastRecords from './PastRecords';
import ExecutiveAnnouncements from './Announcements';
import ExecutiveAnnouncementDetail from './AnnouncementDetail';
import ExecutiveTimeTable from './TimeTable';
import AuditAndReports from './AuditAndReports';
import BackupAndSecurity from './BackupAndSecurity';
import SupportStaff from '@/pages/admin/SupportStaff';
import { AdminLayout } from './components/layout/AdminLayout';
import NotFound from '@/pages/auth/NotFound';

// only the secretary still reads the old list; everyone else decides under Form Approvals
function LeaveRequestsPage() {
  const { user } = useAuth();
  return user?.role === 'secretary' ? <ExecutiveLeaveRequests /> : <Navigate to="/admin/executive/leave-forms/approvals" replace />;
}

const ExecutiveAdminRoutes = () => (
  <ExecutiveProtectedRoute>
    <Routes>
      <Route index element={<PrincipalHome />} />
      <Route path="dashboard" element={<PrincipalHome />} />
      <Route path="profile" element={<Profile />} />

      <Route path="timetable" element={<ExecutiveTimeTable />} />
      <Route path="students" element={<AdminLayout><StudentProfiles /></AdminLayout>} />
      <Route path="students/:id" element={<AdminLayout><StudentProfilePage /></AdminLayout>} />
      <Route path="faculty" element={<AdminLayout><FacultyDirectory /></AdminLayout>} />
      <Route path="faculty/:id" element={<AdminLayout><FacultyProfilePage /></AdminLayout>} />
      <Route path="attendance" element={<AdminLayout><PrincipalAttendance /></AdminLayout>} />
      <Route path="nominal-roll" element={<AdminLayout><NominalRoll /></AdminLayout>} />
      <Route path="planner" element={<AdminLayout><Planner /></AdminLayout>} />
      <Route path="ia-results" element={<AdminLayout><ComingSoon page="ia" /></AdminLayout>} />
      <Route path="semester-results" element={<AdminLayout><ComingSoon page="semester" /></AdminLayout>} />
      <Route path="fees" element={<AdminLayout><ComingSoon page="fees" /></AdminLayout>} />
      <Route path="support-staff" element={<AdminLayout><SupportStaff /></AdminLayout>} />
      <Route path="course-plans" element={<AdminLayout><CoursePlans /></AdminLayout>} />
      <Route path="transfer-certificates" element={<AdminLayout><TransferCertificates /></AdminLayout>} />
      <Route path="leave-requests" element={<LeaveRequestsPage />} />
      <Route path="leave-forms/approvals" element={<AdminLayout><LeaveApplication role="office" /><StaffLeaveOverview /></AdminLayout>} />
      <Route path="academic-performance" element={<AcademicPerformance />} />
      <Route path="announcements" element={<ExecutiveAnnouncements />} />
      <Route path="announcements/:id" element={<ExecutiveAnnouncementDetail />} />
      <Route path="reports" element={<ExecutiveReports />} />
      <Route path="hour-alteration-report" element={<AdminLayout><HourAlterationReport /></AdminLayout>} />
      <Route path="past-records" element={<ExecutivePastRecords />} />
      <Route path="audit-and-reports" element={<AuditAndReports />} />
      <Route path="backup-security" element={<BackupAndSecurity />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  </ExecutiveProtectedRoute>
);

export default ExecutiveAdminRoutes;
