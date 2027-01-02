import GroupedNav from '@/components/common/GroupedNav';
import ProfilePhotoButton from '@/components/common/ProfilePhotoButton';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  FileText,
  Database,
  CalendarX,
  Building2,
  LogOut,
  ShieldCheck,
  Calendar,
  Bell,
  Home,
  Menu,
  X
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useHoverSidebar } from '@/components/common/useHoverSidebar';

interface NavItem {
  group?: string;
  label: string;
  path: string;
  icon: React.ReactNode;
  badge?: string;
}

interface AppSidebarProps {
  isMobileMenuOpen?: boolean;
  setIsMobileMenuOpen?: (open: boolean) => void;
}

export function AppSidebar({
  isMobileMenuOpen = false,
  setIsMobileMenuOpen
}: AppSidebarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout, user } = useAuth();
  const { collapsed, hoverProps } = useHoverSidebar();
  const effectiveCollapsed = collapsed && !isMobileMenuOpen;

  const leaveAdmin = user?.role === 'leave-admin';
  const title = leaveAdmin ? 'Leave Admin' : 'Super Admin';
  const leaveItems: NavItem[] = [
    { label: 'Waiting Approval', path: '/leave-admin?tab=approvals', icon: <ShieldCheck className="w-5 h-5" /> },
    { label: 'Staff Records', path: '/leave-admin?tab=records', icon: <FileText className="w-5 h-5" /> },
    { label: 'Student Leave', path: '/leave-admin?tab=students', icon: <GraduationCap className="w-5 h-5" /> },
    { label: 'Reports', path: '/leave-admin?tab=reports', icon: <Calendar className="w-5 h-5" /> },
  ];
  const navItems: NavItem[] = leaveAdmin ? leaveItems : [
    { label: 'Dashboard', path: '/admin/superadmin', icon: <LayoutDashboard className="w-5 h-5" /> },
    { label: 'Admins', path: '/admin/superadmin/admins', icon: <ShieldCheck className="w-5 h-5" /> },
    { label: 'Students', path: '/admin/superadmin/students', icon: <GraduationCap className="w-5 h-5" /> },
    { label: 'Faculty', path: '/admin/superadmin/faculty', icon: <Users className="w-5 h-5" /> },
    { label: 'Support Staff', path: '/admin/superadmin/support-staff', icon: <Users className="w-5 h-5" /> },
    { label: 'Departments', path: '/admin/superadmin/departments', icon: <Building2 className="w-5 h-5" /> },
    { label: 'Classes', path: '/admin/superadmin/classes', icon: <Users className="w-5 h-5" /> },
    { label: 'Promotion', path: '/admin/superadmin/promotion', icon: <GraduationCap className="w-5 h-5" /> },
    { label: 'Transfer Certificates', path: '/admin/superadmin/transfer-certificates', icon: <GraduationCap className="w-5 h-5" /> },
    { label: 'Past Records', path: '/admin/superadmin/past-records', icon: <GraduationCap className="w-5 h-5" /> },
    { label: 'Access Requests', path: '/admin/superadmin/access-requests', icon: <ShieldCheck className="w-5 h-5" /> },
    { label: 'Cancellation Requests', path: '/admin/superadmin/leave?tab=requests', icon: <CalendarX className="w-5 h-5" />, group: 'Leave Management' },
    { label: 'Leave Accounts', path: '/admin/superadmin/leave?tab=accounts', icon: <Users className="w-5 h-5" />, group: 'Leave Management' },
    { label: 'Feedback', path: '/admin/superadmin/feedback', icon: <Bell className="w-5 h-5" /> },
    { label: 'Holidays', path: '/admin/superadmin/holidays', icon: <Calendar className="w-5 h-5" /> },
    { label: 'Settings', path: '/admin/superadmin/settings', icon: <ShieldCheck className="w-5 h-5" /> },
    { label: 'Subjects', path: '/admin/superadmin/subjects', icon: <FileText className="w-5 h-5" /> },
    { label: 'Time Table', path: '/admin/superadmin/timetable', icon: <Calendar className="w-5 h-5" /> },
    { label: 'Circulars', path: '/admin/superadmin/announcements', icon: <Bell className="w-5 h-5" /> },
    { label: 'Reports', path: '/admin/superadmin/reports', icon: <FileText className="w-5 h-5" /> },
    // the other offices that share this menu may not read it
    ...(['superadmin', 'super-admin'].includes(String(user?.role)) ? [{ label: 'Hour Alteration Report', path: '/admin/superadmin/hour-alteration-report', icon: <FileText className="w-5 h-5" /> }] : []),
    { label: 'Backup', path: '/admin/superadmin/backup', icon: <Database className="w-5 h-5" /> },
    { label: 'Profile', path: '/admin/superadmin/profile', icon: <Users className="w-5 h-5" /> },
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (path: string) => {
    if (leaveAdmin) return location.pathname === path; // the menu itself matches the ?tab= part
    if (path === '/admin/superadmin') {
      return location.pathname === path;
    }
    return location.pathname.startsWith(path);
  };

  const getInitials = (name: string) => {
    return name?.split(' ').map(n => n[0]).join('').toUpperCase() || 'SA';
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
      {/* Mobile Close Button Header */}
      <div className="lg:hidden p-4 border-b border-sidebar-border flex items-center justify-between bg-sidebar-accent/10">
        <div className="flex items-center gap-2">
           <GraduationCap className="w-6 h-6 text-white" />
           <span className="text-white font-bold font-serif whitespace-nowrap">NSCET {leaveAdmin ? 'Leave' : 'Admin'}</span>
        </div>
        <button 
          onClick={() => setIsMobileMenuOpen?.(false)}
          className="p-2 text-white/70 hover:text-white transition-colors"
        >
          <X className="w-6 h-6" />
        </button>
      </div>
   

      {/* User Profile Section */}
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
                  <p className="text-white/60 text-xs uppercase tracking-wider truncate">{title}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4">
        <GroupedNav items={navItems} collapsed={effectiveCollapsed} isActive={isActive} onNavigate={() => setIsMobileMenuOpen?.(false)} />
      </nav>

      {/* Footer Section */}
      <div className="p-4 border-t border-sidebar-border space-y-3 bg-sidebar-accent/5">
        {/* Logout Button */}
        <button
          type="button"
          onClick={() => {
            handleLogout();
          }}
          style={{ pointerEvents: 'auto' }}
          className={cn(
            "w-full flex items-center justify-center gap-3 px-3 py-3 rounded-lg transition-all font-bold text-sm cursor-pointer",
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
