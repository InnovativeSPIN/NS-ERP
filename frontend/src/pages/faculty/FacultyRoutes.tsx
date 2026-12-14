import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/pages/faculty/components/ui/toaster";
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
import Academics from "./pages/Academics";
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
import LeaveManagement from "./pages/LeaveManagement";
import AlterationApproval from "./pages/AlterationApproval";

import './faculty.css';

const queryClient = new QueryClient();

import Planner from '@/pages/admin/principal/Planner';
const FacultyRoutes = () => (
  <MentorProvider>
    <NotificationProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <div className="faculty-portal min-h-screen">
            <Routes>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="profile" element={<Profile />} />
              <Route path="change-password" element={<ChangePassword />} />
              <Route path="timetable" element={<TimetableView />} />
              <Route path="planner" element={<Planner />} />
              <Route path="timetable-management" element={<TimetableManagement />} />
              <Route path="timetable-management/:masterId/slots" element={<FacultyTimetableSlotsManagement />} />

              <Route path="placement" element={<PlacementCoordinator />} />
              <Route path="attendance" element={<Attendance />} />
              <Route path="academics" element={<Academics />} />
              <Route path="course-plan" element={<CoursePlan />} />
              <Route path="leave-management" element={<LeaveManagement />} />
              <Route path="alteration-approval" element={<AlterationApproval />} />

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


