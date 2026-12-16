import { useState } from "react";
import ProfilePhotoButton from '@/components/common/ProfilePhotoButton';
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  User,
  Calendar,
  ClipboardCheck,
  BookOpen,
  CalendarDays,
  FileText,
  MessageSquare,
  BarChart3,
  Users,
  LogOut,
  GraduationCap,
  Book,
  Lock,
  Plus,
  Shuffle,
  Clock,
  Zap,
  CheckSquare,
  Menu,
  X,
  UserPlus,
  Megaphone,
  PieChart,
  ListChecks,
  TrendingUp,
  Award,
  CalendarCheck,
  List,
  Contact
} from "lucide-react";
import { cn } from "@/pages/admin/department-admin/lib/utils";
import { useHoverSidebar } from '@/components/common/useHoverSidebar';

const menuItems = [
  { title: "Dashboard", url: "/admin/department-admin/dashboard", icon: LayoutDashboard },
  { title: "Department Overview", url: "/admin/department-admin/overview", icon: PieChart },
  { title: "Department Attendance", url: "/admin/department-admin/department-attendance", icon: ListChecks },
  { title: "IA1 / IA2 Results", url: "/admin/department-admin/ia-results", icon: TrendingUp },
  { title: "Semester Results", url: "/admin/department-admin/semester-results", icon: Award },
  { title: "Activity Planner", url: "/admin/department-admin/planner", icon: CalendarCheck },
  { title: "Nominal Roll", url: "/admin/department-admin/nominal-roll", icon: List },
  { title: "Student Profiles", url: "/admin/department-admin/students", icon: GraduationCap },
  { title: "Faculty Directory", url: "/admin/department-admin/faculty", icon: Contact },
  { title: "Profile", url: "/admin/department-admin/profile", icon: User },
  { title: "Subject Allocation", url: "/admin/department-admin/subject-allocation", icon: BookOpen },
  { title: "My Course Plans", url: "/admin/department-admin/my-course-plan", icon: Book },
  { title: "Faculty Course Plans", url: "/admin/department-admin/faculty-course-plans", icon: Users },
  { title: "Transfer Certificates", url: "/admin/department-admin/transfer-certificates", icon: GraduationCap },
  { title: "Timetable", url: "/admin/department-admin/timetable", icon: Calendar },
  { title: "Timetable Master", url: "/admin/department-admin/timetable-master", icon: CalendarDays },
  { title: "Attendance", url: "/admin/department-admin/attendance", icon: ClipboardCheck },
  { title: "Academics", url: "/admin/department-admin/academics", icon: BookOpen },
  { title: "Past Records Access", url: "/admin/department-admin/past-access", icon: Lock },
  { title: "Course Plan Approvals", url: "/admin/department-admin/course-plan-approvals", icon: CheckSquare },
  { title: "Leave Management", url: "/admin/department-admin/leave", icon: CalendarDays },
  { title: "Leave & Alteration", url: "/admin/department-admin/leave-with-alteration", icon: Clock },
  { title: "Assessments", url: "/admin/department-admin/assessments", icon: FileText },
  { title: "Class In-charge", url: "/admin/department-admin/class-incharge", icon: Users },
  { title: "Mentorship", url: "/admin/department-admin/mentor", icon: GraduationCap },
  { title: "Mentorship Allocation", url: "/admin/department-admin/mentorship-allocation", icon: UserPlus },
  { title: "Circulars", url: "/admin/department-admin/announcements", icon: Megaphone },
  { title: "Student Queries", url: "/admin/department-admin/communication", icon: MessageSquare },
  { title: "Reports", url: "/admin/department-admin/reports", icon: BarChart3 },
  { title: "Change Password", url: "/admin/department-admin/change-password", icon: Lock },
];

interface AppSidebarProps {
  isMobileMenuOpen?: boolean;
  setIsMobileMenuOpen?: (open: boolean) => void;
}

export function AppSidebar({   
  isMobileMenuOpen = false, 
  setIsMobileMenuOpen 
}: AppSidebarProps) {
  const location = useLocation();
  const { collapsed, hoverProps } = useHoverSidebar();
  const navigate = useNavigate();
  const { logout, user } = useAuth();
  const effectiveCollapsed = collapsed && !isMobileMenuOpen;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const getInitials = (name: string) => {
    return name?.split(' ').map(n => n[0]).join('').toUpperCase() || 'HOD';
  };

  return (
    <motion.aside
      {...hoverProps}
      initial={false}
      animate={{ width: effectiveCollapsed ? 80 : 280 }}
      transition={{ duration: 0.3, ease: "easeInOut" }}
      className={cn(
        "fixed left-0 top-0 h-screen h-[100dvh] max-w-[85vw] lg:max-w-none bg-sidebar z-[100] lg:z-50 flex flex-col shadow-2xl transition-transform duration-300",
        // Mobile hidden/visible
        "max-lg:-translate-x-full lg:translate-x-0",
        isMobileMenuOpen && "max-lg:translate-x-0"
      )}
    >
      {/* Logo Section */}
      <div className="h-24 flex-shrink-0 overflow-hidden p-4 border-b border-sidebar-border flex items-center justify-between">
        <div className="flex items-center gap-3">
          {/* User Photo: stays when the menu is collapsed */}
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
                  <span className="font-serif font-bold text-white text-lg whitespace-nowrap">
                    {user?.name || 'Head of Department'}
                  </span>
                  <span className="text-[10px] text-white/70 uppercase tracking-widest font-semibold mt-1">
                    {user?.role === 'department-admin' || !user?.role
                      ? 'HEAD OF THE DEPARTMENT' 
                      : user.role.replace('-', ' ')}
                  </span>
                  <span className="text-[10px] text-white/50 uppercase tracking-wider">
                    {(() => {
                      const dept = user?.department;
                      if (typeof dept === 'object' && dept !== null) {
                        return dept.short_name || dept.full_name || 'Department';
                      }
                      return dept || 'Department';
                    })()}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {/* Mobile Close Button */}
        {isMobileMenuOpen && (
          <button 
            onClick={() => setIsMobileMenuOpen?.(false)}
            className="lg:hidden p-2 text-white/70 hover:text-white transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4 overflow-y-auto">
        <ul className="space-y-1 px-3">
          {menuItems.map((item, index) => {
            // a whole path segment, so "timetable" does not also light up "timetable-master"
            const isActive = location.pathname === item.url || location.pathname.startsWith(`${item.url}/`);
            return (
              <motion.li
                key={item.title}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.05 }}
              >
                <NavLink
                  to={item.url}
                  onClick={() => setIsMobileMenuOpen?.(false)}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 group",
                    isActive
                      ? "bg-gradient-to-r from-sidebar-accent to-sidebar-accent/80 text-white shadow-lg shadow-black/20 border-l-4 border-secondary"
                      : "text-white/70 hover:bg-sidebar-accent/50 hover:text-white"
                  )}
                >
                  <item.icon
                    className={cn(
                      "w-5 h-5 flex-shrink-0 transition-colors",
                      isActive ? "text-secondary" : "text-white/70 group-hover:text-secondary"
                    )}
                  />
                  <AnimatePresence>
                    {!effectiveCollapsed && (
                      <motion.span
                        initial={{ opacity: 0, width: 0 }}
                        animate={{ opacity: 1, width: "auto" }}
                        exit={{ opacity: 0, width: 0 }}
                        className="font-medium text-sm whitespace-nowrap overflow-hidden"
                      >
                        {item.title}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </NavLink>
              </motion.li>
            );
          })}
        </ul>
      </nav>

      {/* Logout and Collapse Toggle */}
      <div className="p-4 border-t border-sidebar-border space-y-2">
        {/* Logout Button */}
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-destructive/90 text-white hover:bg-destructive transition-colors"
        >
          <LogOut className="w-5 h-5" />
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
