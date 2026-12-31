import { StaffLeaveForm, LeaveApplication } from '@/components/staffLeave/StaffLeave';
import { MainLayout as StaffLeaveLayout } from '@/pages/faculty/components/layout/MainLayout';
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useAuth } from '@/contexts/AuthContext';
import { Toaster as Sonner } from "@/pages/faculty/components/ui/sonner";
import { TooltipProvider } from "@/pages/faculty/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NotificationProvider, MentorProvider } from "@/pages/faculty/context";
import Dashboard from "./pages/Dashboard";
import Profile from "./pages/Profile";
import ChangePassword from "./pages/ChangePassword";
import PlacementCoordinator from "./pages/PlacementCoordinator";
import TimetableView from "./pages/TimetableView";
import TimetableManagement from "./pages/TimetableManagement";
import FacultyTimetableSlotsManagement from "./pages/FacultyTimetableSlotsManagement";

import Attendance from "./pages/Attendance";
import HourAlterationPage from '@/components/attendance/HourAlterationPage';
import CoursePlan from "./pages/CoursePlan";
import Assessments from "./pages/Assessments";
import Communication from "./pages/Communication";
import Reports from "./pages/Reports";
import NotFound from "./pages/NotFound";
import { MentorDashboard } from "./pages/MentorDashboard";
import { MenteesList } from "./pages/MenteesList";
import { StudentProfileView } from "./pages/StudentProfileView";
import AnnouncementDetail from "./pages/AnnouncementDetail";
import Announcements from "./pages/Announcements";
import NotificationCenter from './pages/NotificationCenter';
import { InternalMarksEntry } from './pages/InternalMarksEntry';
import ClassInchargeView from './pages/ClassInchargeView';
import AlterationApproval from "./pages/AlterationApproval";

import './faculty.css';

const queryClient = new QueryClient();

// non-teaching (support) staff can open only the dashboard and leave management
const SUPPORT_PAGES = /^\/faculty\/(dashboard|leave-management|leave-forms\/(cl|od|permission)|change-password|notifications)\/?$/;
function SupportGuard() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  return user?.staff_type === 'non_teaching' && !SUPPORT_PAGES.test(pathname) ? <Navigate to="/faculty/dashboard" replace /> : null;
}

import Planner from '@/pages/admin/principal/Planner';
const FacultyRoutes = () => (
  <MentorProvider>
    <NotificationProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Sonner />
          <div className="faculty-portal min-h-screen">
            <SupportGuard />
            <Routes>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="profile" element={<Profile />} />
              <Route path="change-password" element={<ChangePassword />} />
              <Route path="timetable" element={<TimetableView />} />
              <Route path="planner" element={<StaffLeaveLayout><Planner /></StaffLeaveLayout>} />
              <Route path="timetable-management" element={<TimetableManagement />} />
              <Route path="timetable-management/:masterId/slots" element={<FacultyTimetableSlotsManagement />} />

              <Route path="placement" element={<PlacementCoordinator />} />
              <Route path="attendance" element={<Attendance />} />
              <Route path="academics" element={<Navigate to="/faculty/course-plan" replace />} />
              <Route path="course-plan" element={<CoursePlan />} />
              <Route path="leave-management" element={<StaffLeaveLayout><LeaveApplication role="faculty" /></StaffLeaveLayout>} />
              <Route path="hour-alteration" element={<StaffLeaveLayout><HourAlterationPage /></StaffLeaveLayout>} />
              <Route path="alteration-approval" element={<AlterationApproval />} />
              <Route path="leave-forms/cl" element={<StaffLeaveLayout><StaffLeaveForm key="cl" kind="cl" /></StaffLeaveLayout>} />
              <Route path="leave-forms/od" element={<StaffLeaveLayout><StaffLeaveForm key="od" kind="od" /></StaffLeaveLayout>} />
              <Route path="leave-forms/permission" element={<StaffLeaveLayout><StaffLeaveForm key="permission" kind="permission" /></StaffLeaveLayout>} />

              <Route path="assessments" element={<Assessments />} />
              <Route path="communication" element={<Communication />} />
              <Route path="reports" element={<Reports />} />
              <Route path="announcements" element={<Announcements />} />
              <Route path="announcements/:id" element={<AnnouncementDetail />} />
              <Route path="notifications" element={<NotificationCenter />} />
              <Route path="internal-marks" element={<InternalMarksEntry />} />
              <Route path="mentorship" element={<MentorDashboard />} />
              <Route path="mentorship/:year" element={<MenteesList />} />
              <Route path="mentorship/student/:studentId" element={<StudentProfileView />} />
              <Route path="class-incharge" element={<ClassInchargeView />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </div>
        </TooltipProvider>
      </QueryClientProvider>
    </NotificationProvider>
  </MentorProvider>
);

export default FacultyRoutes;


