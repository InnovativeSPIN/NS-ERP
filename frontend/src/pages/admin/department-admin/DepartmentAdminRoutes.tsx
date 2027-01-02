import { useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { StaffLeaveForm, LeaveApplication, StaffLeaveOverview } from '@/components/staffLeave/StaffLeave';
import HourAlterationPage from '@/components/attendance/HourAlterationPage';
import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/pages/admin/department-admin/components/ui/sonner";
// Pages that call useToast need this one; without it their messages never appear.
import { TooltipProvider } from "@/pages/admin/department-admin/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NotificationProvider, MentorProvider } from "@/pages/admin/department-admin/context";
import Dashboard from "./pages/Dashboard";
import Profile from "./pages/Profile";
import ChangePassword from "./pages/ChangePassword";
import ClassInchargeManagement from "./pages/ClassInchargeManagement";
import Attendance from "./pages/Attendance";
import Academics from "./pages/Academics";
import Assessments from "./pages/Assessments";
import Communication from "./pages/Communication";

import Reports from "./pages/Reports";
import NotFound from "./pages/NotFound";
import AnnouncementDetail from "./pages/AnnouncementDetail";
import Announcements from "./pages/Announcements";
import { MentorDashboard } from "./pages/MentorDashboard";
import { MenteesList } from "./pages/MenteesList";
import { StudentProfileView } from "./pages/StudentProfileView";
import SubjectAllocation from './pages/SubjectAllocation';
import MyCoursePlan from './pages/MyCoursePlan';
import FacultyCoursePlans from './pages/FacultyCoursePlans';
import TransferCertificates from '@/components/common/TransferCertificates';
import TimetableMasterManagement from './pages/TimetableMasterManagement';
import TimetableSlotsManagement from './pages/TimetableSlotsManagement';
import MentorshipAllocation from './pages/MentorshipAllocation';
import Timetable from './pages/Timetable';
import CourseLessonPlanApprovalsPage from './pages/CourseLessonPlanApprovalsPage';
import PastAccess from './pages/PastAccess';
import { HodPage } from './pages/HodPage';
import { HourAlterationReport } from '@/components/HourAlterationReport';
import PrincipalDashboard from '@/pages/admin/principal/Dashboard';
import DayAttendancePage from '@/pages/admin/principal/Attendance';
import { NominalRoll, StudentProfiles } from '@/pages/admin/principal/Students';
import { StudentProfilePage, FacultyProfilePage } from '@/pages/admin/principal/Profiles';
import FacultyDirectory from '@/pages/admin/principal/FacultyDirectory';
import Planner from '@/pages/admin/principal/Planner';
import ComingSoon from '@/pages/admin/principal/ComingSoon';
import './department-admin.css';

const queryClient = new QueryClient();

// the office and library heads have no classes: any other page sends them to the leave waiting for them
const OFFICE_PATHS = /^\/admin\/department-admin\/(leave|leave-forms|profile|change-password|announcements)(\/|$)/;
function OfficeOnly({ children }: { children: React.ReactElement }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  return user?.office_only && !OFFICE_PATHS.test(pathname) ? <Navigate to="/admin/department-admin/leave" replace /> : children;
}

const DepartmentAdminRoutes = () => (
  <MentorProvider>
    <NotificationProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <div className="department-admin-portal min-h-screen">
            <OfficeOnly><Routes>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="announcements" element={<Announcements />} />
              <Route path="announcements/:id" element={<AnnouncementDetail />} />
              <Route path="profile" element={<Profile />} />
              <Route path="change-password" element={<ChangePassword />} />
              <Route path="subject-allocation" element={<SubjectAllocation />} />
              <Route path="my-course-plan" element={<MyCoursePlan />} />
              <Route path="faculty-course-plans" element={<FacultyCoursePlans />} />
              <Route path="transfer-certificates" element={<TransferCertificates />} />
              <Route path="attendance" element={<Attendance />} />
              <Route path="academics" element={<Academics />} />
              <Route path="past-access" element={<PastAccess />} />
              <Route path="leave" element={<HodPage><LeaveApplication role="hod" /><StaffLeaveOverview /></HodPage>} />
              <Route path="hour-alteration" element={<HodPage><HourAlterationPage /></HodPage>} />
              <Route path="leave-forms/cl" element={<HodPage><StaffLeaveForm key="cl" kind="cl" /></HodPage>} />
              <Route path="leave-forms/od" element={<HodPage><StaffLeaveForm key="od" kind="od" /></HodPage>} />
              <Route path="leave-forms/permission" element={<HodPage><StaffLeaveForm key="permission" kind="permission" /></HodPage>} />
              <Route path="leave-forms/approvals" element={<Navigate to="/admin/department-admin/leave" replace />} />
           
              <Route path="course-plan-approvals" element={<CourseLessonPlanApprovalsPage />} />
              <Route path="assessments" element={<Assessments />} />
              <Route path="class-incharge" element={<ClassInchargeManagement />} />
              <Route path="communication" element={<Communication />} />
              <Route path="reports" element={<Reports />} />
              <Route path="hour-alteration-report" element={<HodPage><HourAlterationReport /></HodPage>} />
              <Route path="mentor" element={<MentorDashboard />} />
              <Route path="mentor/:year" element={<MenteesList />} />
              <Route path="mentor/student/:studentId" element={<StudentProfileView />} />
              <Route path="mentorship-allocation" element={<MentorshipAllocation />} />
              <Route path="timetable-master" element={<TimetableMasterManagement />} />
              <Route path="timetable-master/:masterId/slots" element={<TimetableSlotsManagement />} />
              <Route path="timetable" element={<Timetable />} />
              {/* the Principal's modules, limited by the server to this department */}
              <Route path="overview" element={<HodPage><PrincipalDashboard /></HodPage>} />
              <Route path="department-attendance" element={<HodPage><DayAttendancePage /></HodPage>} />
              <Route path="ia-results" element={<HodPage><ComingSoon page="ia" /></HodPage>} />
              <Route path="semester-results" element={<HodPage><ComingSoon page="semester" /></HodPage>} />
              <Route path="planner" element={<HodPage><Planner /></HodPage>} />
              <Route path="nominal-roll" element={<HodPage><NominalRoll /></HodPage>} />
              <Route path="students" element={<HodPage><StudentProfiles /></HodPage>} />
              <Route path="students/:id" element={<HodPage><StudentProfilePage /></HodPage>} />
              <Route path="faculty" element={<HodPage><FacultyDirectory /></HodPage>} />
              <Route path="faculty/:id" element={<HodPage><FacultyProfilePage /></HodPage>} />
              <Route path="*" element={<NotFound />} />
            </Routes></OfficeOnly>
          </div>
        </TooltipProvider>
      </QueryClientProvider>
    </NotificationProvider>
  </MentorProvider>
);

export default DepartmentAdminRoutes;


