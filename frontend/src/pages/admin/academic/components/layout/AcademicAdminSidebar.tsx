import ProfilePhotoButton from '@/components/common/ProfilePhotoButton';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  FileText,
  Building2,
  LogOut,
  Bell,
  Home,
  Menu,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useHoverSidebar } from '@/components/common/useHoverSidebar';

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
  badge?: string;
}

interface AcademicAdminSidebarProps {
  isMobileMenuOpen?: boolean;
  setIsMobileMenuOpen?: (open: boolean) => void;
}

export function AcademicAdminSidebar({
  isMobileMenuOpen = false,
  setIsMobileMenuOpen
}: AcademicAdminSidebarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout, user } = useAuth();
  const { collapsed, hoverProps } = useHoverSidebar();
  const effectiveCollapsed = collapsed && !isMobileMenuOpen;

  const navItems: NavItem[] = [
    { label: 'Dashboard', path: '/admin/academic', icon: <LayoutDashboard className="w-5 h-5" /> },
    { label: 'Students', path: '/admin/academic/students', icon: <GraduationCap className="w-5 h-5" /> },
    { label: 'Faculty', path: '/admin/academic/faculty', icon: <Users className="w-5 h-5" /> },
    { label: 'Departments', path: '/admin/academic/departments', icon: <Building2 className="w-5 h-5" /> },
    { label: 'Circulars', path: '/admin/academic/announcements', icon: <Bell className="w-5 h-5" /> },
    { label: 'Reports', path: '/admin/academic/reports', icon: <FileText className="w-5 h-5" /> },
    { label: 'Past Records', path: '/admin/academic/past-records', icon: <FileText className="w-5 h-5" /> },
    { label: 'Profile', path: '/admin/academic/profile', icon: <Users className="w-5 h-5" /> },
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (path: string) => {
    if (path === '/admin/academic') {
      return location.pathname === path;
    }
    return location.pathname.startsWith(path);
  };

  const getInitials = (name: string) => {
    return name?.split(' ').map(n => n[0]).join('').toUpperCase() || 'AA';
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
           <span className="text-white font-bold font-serif whitespace-nowrap">NSCET Academic</span>
        </div>
        <button 
          onClick={() => setIsMobileMenuOpen?.(false)}
          className="p-2 text-white/70 hover:text-white transition-colors"
        >
          <X className="w-6 h-6" />
        </button>
      </div>
      <div className="p-4 border-b border-sidebar-border bg-gradient-to-b from-sidebar-accent/20 to-sidebar-accent/5">
        <div className="flex items-center justify-between">
          <AnimatePresence>
            {!effectiveCollapsed && (
              <motion.div
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="flex-1 overflow-hidden"
              >
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-secondary to-primary flex items-center justify-center flex-shrink-0">
                    <Home className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h1 className="font-bold text-white text-sm leading-tight uppercase tracking-tight">NS-ERP</h1>
                    <p className="text-[10px] text-white/70 uppercase tracking-widest">Academic Admin</p>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {effectiveCollapsed && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-8 h-8 rounded-lg bg-gradient-to-br from-secondary to-primary flex items-center justify-center"
            >
              <Home className="w-5 h-5 text-white" />
            </motion.div>
          )}
        </div>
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
                  <p className="text-white/60 text-xs uppercase tracking-wider truncate">Academic Admin</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto py-4">
        <ul className="space-y-1 px-3">
          {navItems.map((item, index) => {
            const active = isActive(item.path);
            return (
              <motion.li
                key={item.path}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.05 }}
              >
                <button
                  type="button"
                  onClick={() => {
                    navigate(item.path);
                    setIsMobileMenuOpen?.(false);
                  }}
                  style={{ pointerEvents: 'auto' }}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition-all duration-200 group relative cursor-pointer overflow-hidden',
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
              </motion.li>
            );
          })}
        </ul>
      </nav>

      <div className="p-4 border-t border-sidebar-border space-y-3 bg-sidebar-accent/5">
        <button
          type="button"
          onClick={handleLogout}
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
