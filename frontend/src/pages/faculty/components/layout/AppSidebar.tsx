import GroupedNav from '@/components/common/GroupedNav';
import { inTeachingView, exitTeachingView } from '@/utils/teachingView';
import { useState, useEffect, useRef } from "react";
import ProfilePhotoButton from '@/components/common/ProfilePhotoButton';
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { motion, AnimatePresence } from "framer-motion";
import { Clock,
  LayoutDashboard,
  User,
  Calendar,
  ClipboardCheck,
  BookOpen,
  Book,
  CalendarDays,
  FileText,
  MessageSquare,
  BarChart3,
  Users,
  LogOut,
  Briefcase,
  Lock,
  CheckCircle2,
  X,
  Megaphone,
  ArrowLeft,
} from "lucide-react";
import { cn } from "@/pages/faculty/lib/utils";
import { useHoverSidebar } from '@/components/common/useHoverSidebar';

// non-teaching (support) staff: the dashboard and leave management only
const supportMenu = [
  { title: "Dashboard", url: "/faculty/dashboard", icon: LayoutDashboard },
  { title: "Casual Leave Form", url: "/faculty/leave-forms/cl", icon: FileText },
  { title: "On-Duty Form", url: "/faculty/leave-forms/od", icon: Briefcase },
  { title: "Permission Form", url: "/faculty/leave-forms/permission", icon: CheckCircle2 },
  { title: "Leave Application", url: "/faculty/leave-management", icon: CalendarDays },
  { title: "Change Password", url: "/faculty/change-password", icon: Lock },
];

const menuItems = [
  { title: "Dashboard", url: "/faculty/dashboard", icon: LayoutDashboard },
  { title: "Profile", url: "/faculty/profile", icon: User },
  { title: "Timetable", url: "/faculty/timetable", icon: Calendar },
  { title: "Activity Planner", url: "/faculty/planner", icon: CalendarDays },
  ...([['mark', 'Mark Attendance'], ['history', 'Attendance History'], ['corrections', 'Correction Requests'], ['workload', 'Workload']]
    .map(([tab, title]) => ({ title, url: `/faculty/attendance?tab=${tab}`, icon: ClipboardCheck, group: 'Attendance' }))),
  { title: "Hour Alteration", url: "/faculty/hour-alteration", icon: Clock },
  { title: "My Course Plans", url: "/faculty/course-plan", icon: Book },
  ...([['invigilation', 'Invigilation Schedule'], ['papers', 'Question Papers'], ['marks', 'Internal Marks'], ['evaluation', 'Evaluation']]
    .map(([tab, title]) => ({ title, url: `/faculty/assessments?tab=${tab}`, icon: FileText, group: 'Assessments' }))),
  { title: "Mentorship", url: "/faculty/mentorship", icon: Users },
  { title: "Change Password", url: "/faculty/change-password", icon: Lock },
  { title: "Circulars", url: "/faculty/announcements", icon: Megaphone },
  { title: "Student Queries", url: "/faculty/communication", icon: MessageSquare },
  { title: "Reports", url: "/faculty/reports", icon: BarChart3 },
];

interface AppSidebarProps {
  isMobileMenuOpen: boolean;
  setIsMobileMenuOpen: (open: boolean) => void;
}

export function AppSidebar({
  isMobileMenuOpen,
  setIsMobileMenuOpen,
}: AppSidebarProps) {
  const location = useLocation();
  const { collapsed, hoverProps } = useHoverSidebar();
  const navigate = useNavigate();
  const { logout, user, refreshUserData } = useAuth();
  const refreshedRef = useRef(false);
  const isSupport = user?.staff_type === 'non_teaching';
  const [isPlacementCoordinator, setIsPlacementCoordinator] = useState(user?.is_placement_coordinator || false);
  const [isTimetableIncharge, setIsTimetableIncharge] = useState(user?.is_timetable_incharge || false);
  const [isClassIncharge, setIsClassIncharge] = useState(user?.is_class_incharge || false);

  useEffect(() => {
    // Refresh user data once when sidebar mounts to get latest coordinator status
    if (!refreshedRef.current) {
      refreshedRef.current = true;
      refreshUserData();
    }
  }, [refreshUserData]);

  // Watch for user changes and update local state
  useEffect(() => {
    setIsPlacementCoordinator(user?.is_placement_coordinator || false);

    // Also verify timetable-related assignments via API in case user flag isn't set
    const controller = new AbortController();
    const checkTimetableRoles = async () => {
      try {
        const token = localStorage.getItem('authToken');
        if (!token) return; // Skip if token not available yet

        const res = await fetch('/api/v1/faculty/me/timetable-roles', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = await res.json();
        if (json.success && json.data) {
          setIsTimetableIncharge(json.data.isTimetableIncharge || false);
          setIsClassIncharge(json.data.isClassCoordinator || false);
        }
      } catch (err) {
        // ignore; this call is just for UI visibility
      }
    };

    checkTimetableRoles();

    return () => controller.abort();
  }, [user]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const getInitials = (name: string) => {
    if (!name) return 'F';
    return name.split(' ').map(n => n[0]).join('').toUpperCase() || 'F';
  };

  const effectiveCollapsed = collapsed && !isMobileMenuOpen;

  return (
    <motion.aside
      {...hoverProps}
      initial={false}
      animate={{ width: effectiveCollapsed ? 80 : 280 }}
      transition={{ duration: 0.3, ease: "easeInOut" }}
      className={cn(
        "fixed left-0 top-0 h-screen h-[100dvh] max-w-[85vw] lg:max-w-none bg-sidebar flex flex-col shadow-xl transition-all duration-300",
        "z-[100] lg:z-50",
        // Mobile visibility
        "max-lg:-translate-x-full lg:translate-x-0",
        isMobileMenuOpen && "max-lg:translate-x-0"
      )}
    >
      {/* Logo Section */}
      <div className="h-24 flex-shrink-0 overflow-hidden p-4 border-b border-sidebar-border flex items-center justify-between">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className={cn("flex-shrink-0", effectiveCollapsed && "ml-1")}>
            <ProfilePhotoButton />
          </div>
          <AnimatePresence>
            {!effectiveCollapsed && (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                className="overflow-hidden flex items-center"
              >
                {/* Name and Role */}
                <div className="flex flex-col">
                  <span className="font-serif font-bold text-white text-lg truncate max-w-[190px]">
                    {user?.name || 'Faculty'}
                  </span>
                  <span className="text-[10px] text-white/70 uppercase tracking-widest font-semibold mt-1">
                    {user?.designation || 'Faculty'}
                  </span>
                  <p className="text-[10px] text-white/50 uppercase tracking-wider truncate max-w-[150px]">
                    {user?.department
                      ? (typeof user.department === 'object'
                        ? user.department.short_name || user.department.full_name
                        : user.department)
                      : 'Department'}
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Mobile Close Button */}
        {isMobileMenuOpen && (
          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="lg:hidden p-2 text-white/70 hover:text-white transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4 overflow-y-auto">
        <GroupedNav
          items={(isSupport ? supportMenu : [
            ...menuItems,
            ...(user?.marks_officer ? ([['submissions', 'Mark Submissions'], ['results', 'Published Results']] as const)
              .map(([page, title]) => ({ title, url: `/admin/exam-cell/${page}`, icon: FileText, group: 'Publish Marks' })) : []),
            ...(isPlacementCoordinator ? [{ title: "Placement", url: "/faculty/placement", icon: Briefcase }] : []),
            ...(isTimetableIncharge ? [{ title: "Timetable Mgmt", url: "/faculty/timetable-management", icon: Calendar }] : []),
            ...(isClassIncharge ? [{ title: "Class Incharge", url: "/faculty/class-incharge", icon: Users }] : []),
            { title: "Casual Leave Form", url: "/faculty/leave-forms/cl", icon: FileText },
            { title: "On-Duty Form", url: "/faculty/leave-forms/od", icon: Briefcase },
            { title: "Permission Form", url: "/faculty/leave-forms/permission", icon: CheckCircle2 },
            { title: "Leave Application", url: "/faculty/leave-management", icon: CalendarDays },
            ...(isTimetableIncharge ? [{ title: "Approve Alterations", url: "/faculty/alteration-approval", icon: CheckCircle2 }] : []),
          ]).map((item: { title: string; url: string; icon: typeof ClipboardCheck; group?: string }) => ({ label: item.title, path: item.url, icon: <item.icon />, group: item.group }))}
          collapsed={effectiveCollapsed}
          isActive={(path) => location.pathname === path || location.pathname.startsWith(`${path}/`)}
          onNavigate={() => setIsMobileMenuOpen(false)} />
      </nav>

      {/* Logout and Collapse Toggle */}
      <div className="p-4 border-t border-sidebar-border space-y-2">
        {/* Logout Button */}
        {inTeachingView() && (
          <button type="button" onClick={exitTeachingView} title="Back to office" aria-label="Back to office"
            className="w-full mb-2 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-bold text-white border border-white/30 hover:bg-white/10 transition-colors">
            <ArrowLeft className="w-5 h-5 flex-shrink-0" />
            {!effectiveCollapsed && <span className="whitespace-nowrap overflow-hidden">Back to office</span>}
          </button>
        )}
        <button
          onClick={handleLogout}
          className={cn(
            "w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-destructive/90 text-white hover:bg-destructive transition-colors",
            effectiveCollapsed && "px-0"
          )}
        >
          <LogOut className="w-5 h-5 flex-shrink-0" />
          <AnimatePresence>
            {!effectiveCollapsed && (
              <motion.span
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                className="text-sm font-medium whitespace-nowrap overflow-hidden"
              >
                Logout
              </motion.span>
            )}
          </AnimatePresence>
        </button>

      </div>
    </motion.aside>
  );
}
