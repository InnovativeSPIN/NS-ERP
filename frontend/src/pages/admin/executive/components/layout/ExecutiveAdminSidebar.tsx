import { executiveTitle } from '@/utils/executiveTitle';
import ProfilePhotoButton from '@/components/common/ProfilePhotoButton';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { isViewOnly } from '@/utils/executiveTitle';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  FileText,
  LogOut,
  Calendar,
  TrendingUp,
  Bell,
  Home,
  Menu,
  X,
  ShieldCheck,
  Shield,
} from 'lucide-react';
import { ClipboardCheck, List, IndianRupee, UserCircle, BookOpen } from 'lucide-react';
import { enterTeachingView } from '@/utils/teachingView';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useHoverSidebar } from '@/components/common/useHoverSidebar';

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
  badge?: string;
}

const normalizeImageUrl = (path?: string | null) => {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  if (path.startsWith('data:')) return path;
  if (path.startsWith('/')) return path;
  return `/${path}`;
};

interface ExecutiveAdminSidebarProps {
  isMobileMenuOpen?: boolean;
  setIsMobileMenuOpen?: (open: boolean) => void;
}

export function ExecutiveAdminSidebar({
  isMobileMenuOpen = false,
  setIsMobileMenuOpen
}: ExecutiveAdminSidebarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout, user } = useAuth();
  const { collapsed, hoverProps } = useHoverSidebar();
  const effectiveCollapsed = collapsed && !isMobileMenuOpen;

  const isSecretary = isViewOnly(user?.role); // secretary and Vice Principal
  const navItems: NavItem[] = [
    { label: 'Dashboard', path: isSecretary ? '/admin/secretary' : '/admin/executive', icon: <LayoutDashboard className="w-5 h-5" /> },
    { label: 'Daily Attendance', path: '/admin/executive/attendance', icon: <ClipboardCheck className="w-5 h-5" /> },
    { label: 'IA1 / IA2 Results', path: '/admin/executive/ia-results', icon: <TrendingUp className="w-5 h-5" /> },
    { label: 'Semester Results', path: '/admin/executive/semester-results', icon: <GraduationCap className="w-5 h-5" /> },
    // their own course plans open in their staff panel
    ...(user?.role === 'secretary' ? [] : [{ label: 'My Course Plan', path: '/faculty/course-plan', icon: <BookOpen className="w-5 h-5" /> }]),
    { label: 'Course Plan Report', path: '/admin/executive/course-plans', icon: <FileText className="w-5 h-5" /> },
    { label: 'Transfer Certificates', path: '/admin/executive/transfer-certificates', icon: <GraduationCap className="w-5 h-5" /> },
    { label: 'Activity Planner', path: '/admin/executive/planner', icon: <Calendar className="w-5 h-5" /> },
    { label: 'Nominal Roll', path: '/admin/executive/nominal-roll', icon: <List className="w-5 h-5" /> },
    { label: 'Student Profiles', path: '/admin/executive/students', icon: <GraduationCap className="w-5 h-5" /> },
    { label: 'Faculty Directory', path: '/admin/executive/faculty', icon: <Users className="w-5 h-5" /> },
    { label: 'Fees Pending', path: '/admin/executive/fees', icon: <IndianRupee className="w-5 h-5" /> },
    { label: 'Reports', path: '/admin/executive/reports', icon: <FileText className="w-5 h-5" /> },
    { label: 'Support Staff', path: '/admin/executive/support-staff', icon: <Users className="w-5 h-5" /> },
    { label: 'Time Table', path: '/admin/executive/timetable', icon: <Calendar className="w-5 h-5" /> },
    { label: 'Leave Requests', path: '/admin/executive/leave-requests', icon: <Calendar className="w-5 h-5" /> },
    { label: 'Academic Performance', path: '/admin/executive/academic-performance', icon: <TrendingUp className="w-5 h-5" /> },
    { label: 'Circulars', path: '/admin/executive/announcements', icon: <Bell className="w-5 h-5" /> },
    { label: 'Past Records', path: '/admin/executive/past-records', icon: <FileText className="w-5 h-5" /> },
    { label: 'Audit & Reports', path: '/admin/executive/audit-and-reports', icon: <ShieldCheck className="w-5 h-5" /> },
    { label: 'Backup & Security', path: '/admin/executive/backup-security', icon: <Shield className="w-5 h-5" /> },
    { label: 'Profile', path: isSecretary ? '/admin/secretary/profile' : '/admin/executive/profile', icon: <UserCircle className="w-5 h-5" /> },
  ];
  const visibleNavItems = isSecretary ? navItems.filter((item) => !['Time Table', 'Academic Performance', 'Past Records'].includes(item.label)) /* the server refuses these to view-only roles */ : navItems;
  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (path: string) => {
    if (path === '/admin/secretary') {
      return location.pathname === path;
    }
    if (path === '/admin/executive') {
      return location.pathname === path || location.pathname === '/admin/executive/' || location.pathname === '/admin/executive/dashboard';
    }
    return location.pathname.startsWith(path);
  };

  const getInitials = (name: string) => {
    return name?.split(' ').map(n => n[0]).join('').toUpperCase() || 'EA';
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
      style={{ pointerEvents: 'auto' }}
    >
      {/* Mobile Header in Sidebar */}
      <div className="lg:hidden p-4 border-b border-sidebar-border bg-sidebar-accent/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
           <GraduationCap className="w-6 h-6 text-white" />
           <span className="text-white font-bold font-serif whitespace-nowrap">NSCET Executive</span>
        </div>
        <button 
          onClick={() => setIsMobileMenuOpen?.(false)}
          className="p-2 text-white/70 hover:text-white transition-colors"
          title="Close Menu"
          aria-label="Close Menu"
        >
          <X className="w-6 h-6" />
        </button>
      </div>


      {user && (
        <div className="p-4 border-b border-sidebar-border bg-sidebar-accent/10">
          <div className="flex items-center gap-3">
            <ProfilePhotoButton />
            <AnimatePresence>
              {!effectiveCollapsed && (
                <motion.div
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  className="flex-1 overflow-hidden"
                >
                  <p className="text-white font-semibold text-sm truncate">{user.name}</p>
                  <p className="text-white/60 text-xs uppercase tracking-wider truncate">{executiveTitle(user)}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto py-4">
        <ul className="space-y-1 px-3">
          {visibleNavItems.map((item, index) => {
            const active = isActive(item.path);
            return (
              <li key={item.path}>
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.05 }}
                >
                <button
                  type="button"
                  onClick={() => {
                    if (item.path.startsWith('/faculty/')) enterTeachingView(item.path).then((error) => error && toast.error(error));
                    else navigate(item.path);
                    setIsMobileMenuOpen?.(false);
                  }}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition-all duration-200 group relative cursor-pointer overflow-hidden pointer-events-auto',
                    active
                      ? 'bg-gradient-to-r from-sidebar-accent to-sidebar-accent/80 text-white shadow-lg shadow-black/20 border-l-4 border-secondary'
                      : 'text-white/70 hover:bg-sidebar-accent/30 hover:text-white'
                  )}
                >
                  {active && (
                    <motion.div
                      layoutId="active-pill"
                      className="absolute inset-0 bg-gradient-to-r from-sidebar-accent to-sidebar-accent/80 -z-10"
                      transition={{ duration: 0.3 }}
                    />
                  )}

                  <div className={cn(
                    "transition-colors flex-shrink-0",
                    active ? "text-secondary" : "text-white/70 group-hover:text-secondary"
                  )}>
                    {item.icon}
                  </div>

                  <AnimatePresence>
                    {!effectiveCollapsed && (
                      <motion.span
                        initial={{ opacity: 0, width: 0 }}
                        animate={{ opacity: 1, width: "auto" }}
                        exit={{ opacity: 0, width: 0 }}
                        className="font-medium text-sm whitespace-nowrap overflow-hidden"
                      >
                        {item.label}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>
                </motion.div>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="p-4 border-t border-sidebar-border space-y-3 bg-sidebar-accent/5">
        {user?.role !== 'secretary' && (
          <button
            type="button"
            onClick={() => enterTeachingView().then((error) => error && toast.error(error))}
            title="My subjects, course plans, attendance and marks"
            className="w-full flex items-center justify-center gap-3 px-3 py-3 rounded-lg transition-all font-bold text-sm cursor-pointer pointer-events-auto bg-secondary/15 text-white border border-secondary/40 hover:bg-secondary/30"
          >
            <BookOpen className="w-5 h-5 flex-shrink-0" />
            {!effectiveCollapsed && <span className="whitespace-nowrap overflow-hidden">My Teaching</span>}
          </button>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className={cn(
            "w-full flex items-center justify-center gap-3 px-3 py-3 rounded-lg transition-all font-bold text-sm cursor-pointer pointer-events-auto",
            "bg-destructive/10 text-destructive border border-destructive/20 hover:bg-destructive hover:text-white"
          )}
        >
          <LogOut className="w-5 h-5 flex-shrink-0" />
          <AnimatePresence>
            {!effectiveCollapsed && (
              <motion.span
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                className="whitespace-nowrap overflow-hidden"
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

