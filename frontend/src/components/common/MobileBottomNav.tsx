import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import {
  LayoutDashboard,
  Calendar,
  ClipboardCheck,
  CalendarDays,
  Award,
  School,
  BookOpen,
  GraduationCap,
  Users,
  UserCheck,
} from 'lucide-react';

interface MobileBottomNavProps {
  onOpenMenu?: () => void;
}

// The full menu opens from the header button, so the bottom bar only holds page links.
export function MobileBottomNav(_props: MobileBottomNavProps) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) return null;

  const role = user.role;

  // Determine items based on role
  let items = [
    { label: 'Dashboard', url: '/student/dashboard', icon: LayoutDashboard },
    { label: 'Attendance', url: '/student/academics/attendance', icon: ClipboardCheck },
    { label: 'Timetable', url: '/student/academics/timetable', icon: Calendar },
    { label: 'Leave', url: '/student/academics/leave', icon: CalendarDays },
    { label: 'Marks', url: '/student/academics/marks', icon: Award },
  ];

  if (role === 'leave-admin') {
    items = [
      { label: 'Approvals', url: '/leave-admin?tab=approvals', icon: ClipboardCheck },
      { label: 'Records', url: '/leave-admin?tab=records', icon: BookOpen },
      { label: 'Students', url: '/leave-admin?tab=students', icon: Users },
      { label: 'Reports', url: '/leave-admin?tab=reports', icon: CalendarDays },
    ];
  } else if (role === 'superadmin' || role === 'super-admin') {
    items = [
      { label: 'Dashboard', url: '/admin/superadmin', icon: LayoutDashboard },
      { label: 'Depts', url: '/admin/superadmin/departments', icon: GraduationCap },
      { label: 'Students', url: '/admin/superadmin/students', icon: Users },
      { label: 'Faculty', url: '/admin/superadmin/faculty', icon: UserCheck },
      { label: 'Classes', url: '/admin/superadmin/classes', icon: School },
    ];
  } else if (role === 'department-admin' && user?.office_only) {
    // office and library heads: leave, circulars and their own profile
    items = [
      { label: 'Leave', url: '/admin/department-admin/leave', icon: CalendarDays },
      { label: 'Circulars', url: '/admin/department-admin/announcements', icon: BookOpen },
      { label: 'Profile', url: '/admin/department-admin/profile', icon: UserCheck },
    ];
  } else if (role === 'department-admin') {
    items = [
      { label: 'Dashboard', url: '/admin/department-admin/dashboard', icon: LayoutDashboard },
      { label: 'Allocation', url: '/admin/department-admin/subject-allocation', icon: BookOpen },
      { label: 'Timetable', url: '/admin/department-admin/timetable', icon: Calendar },
      { label: 'Leave', url: '/admin/department-admin/leave', icon: CalendarDays },
      { label: 'Mentor', url: '/admin/department-admin/mentor', icon: Users },
    ];
  } else if (role === 'faculty' && user?.staff_type === 'non_teaching') {
    // support staff: the dashboard and leave management only
    items = [
      { label: 'Dashboard', url: '/faculty/dashboard', icon: LayoutDashboard },
      { label: 'Leave', url: '/faculty/leave-management', icon: CalendarDays },
    ];
  } else if (role === 'faculty') {
    items = [
      { label: 'Dashboard', url: '/faculty/dashboard', icon: LayoutDashboard },
      { label: 'Timetable', url: '/faculty/timetable', icon: Calendar },
      { label: 'Attendance', url: '/faculty/attendance', icon: ClipboardCheck },
      { label: 'Leave', url: '/faculty/leave-management', icon: CalendarDays },
      { label: 'Mentor', url: '/faculty/mentorship', icon: Users },
    ];
  }

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-[42] bg-background/95 backdrop-blur-md border-t border-border shadow-[0_-4px_16px_rgba(0,0,0,0.06)] px-2 py-1.5 safe-area-bottom">
      <div className="flex items-center justify-around max-w-lg mx-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = item.url.includes("?") ? location.pathname + location.search === item.url : location.pathname === item.url;
          return (
            <NavLink
              key={item.url}
              to={item.url}
              className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-xl transition-all duration-200 min-w-[56px] ${
                isActive
                  ? 'text-primary font-bold scale-105'
                  : 'text-muted-foreground hover:text-foreground font-medium'
              }`}
            >
              <div
                className={`p-1 rounded-lg transition-colors ${
                  isActive ? 'bg-primary/10 text-primary' : 'transparent'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight">{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
