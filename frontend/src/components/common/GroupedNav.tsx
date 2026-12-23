import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Award, BookMarked, BookOpen, CalendarCheck, CalendarDays, ChevronDown, ClipboardList, FolderOpen, Megaphone, UserCog, Users,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface NavEntry {
  label: string;
  path: string;
  icon: ReactNode;
  /** for entries that do more than open a page */
  onClick?: () => void;
  /** list it under the heading that owns this name (for the sections of one page) */
  group?: string;
}

// One list for every login: a heading takes the menu entries with these names.
const HEADINGS: [string, LucideIcon, string[]][] = [
  ['People', Users, ['Admins', 'Students', 'Faculty', 'Support Staff', 'Student Profiles', 'Faculty Directory', 'Nominal Roll', 'My Students', 'Mentorship', 'Mentorship Allocation', 'Class In-charge', 'Class Incharge', 'Placement']],
  ['Academics', BookOpen, ['Departments', 'Classes', 'Subjects', 'Subject Allocation', 'Academics', 'Time Table', 'Timetable', 'Timetable Master', 'Timetable Mgmt', 'Activity Planner', 'Holidays', 'Promotion']],
  ['Assessments', ClipboardList, ['Assessments']],
  ['Course Plans', BookMarked, ['My Course Plan', 'My Course Plans', 'Course Plans', 'Course Plan Report', 'Faculty Course Plans', 'Course Plan Approvals']],
  ['Attendance', CalendarCheck, ['Daily Attendance', 'Department Attendance', 'Attendance', 'Hour Alteration']],
  ['Leave Management', CalendarDays, ['Casual Leave Form', 'On-Duty Form', 'Permission Form', 'Form Approvals', 'Leave', 'Leave Application', 'Leave Management', 'Leave & Alteration', 'Leave Requests', 'Approve Alterations']],
  ['Results', Award, ['IA1 / IA2 Results', 'Semester Results', 'Academic Performance', 'Performance', 'Results', 'Submissions']],
  ['Reports & Records', FolderOpen, ['Department Overview', 'Reports', 'Past Records', 'Past Records Access', 'Transfer Certificates', 'Audit & Reports', 'Fees Pending', 'Hour Alteration Report']],
  ['Messages', Megaphone, ['Circulars', 'Student Queries', 'My Queries', 'Notifications']],
  ['Account', UserCog, ['Profile', 'Change Password', 'Security', 'Settings', 'Backup', 'Backup & Security', 'Access Requests']],
];

const row = 'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-200 group cursor-pointer';
const on = 'bg-gradient-to-r from-sidebar-accent to-sidebar-accent/80 text-white shadow-lg shadow-black/20 border-l-4 border-secondary';
const off = 'text-white/70 hover:bg-sidebar-accent/50 hover:text-white';

export default function GroupedNav({ items, collapsed, isActive, onNavigate }: {
  items: NavEntry[];
  collapsed: boolean;
  isActive: (path: string) => boolean;
  onNavigate?: () => void;
}) {
  const { pathname, search } = useLocation();
  // "page?tab=x" entries are lit only while that section is showing
  const activeItem = (item: NavEntry) => {
    const [base, tab] = item.path.split('?tab=');
    return isActive(base) && (!tab || (new URLSearchParams(search).get('tab') || 'mark') === tab);
  };
  const activeHeading = HEADINGS.find(([, , labels]) => items.some((i) => labels.includes(i.group ?? i.label) && activeItem(i)))?.[0] ?? null;
  // what the user opened or closed by hand, forgotten when they move to another page
  const [choice, setChoice] = useState<{ at: string; open: string | null }>({ at: pathname, open: activeHeading });
  const open = choice.at === pathname ? choice.open : activeHeading;

  // Only a page opened from inside another page gets a Back button: the menu cannot take the user back there.
  // Menu pages, dashboards and the tabs of the profile and portfolio need none. A page that draws its own
  // back arrow hides this one (index.css).
  const navigate = useNavigate();
  const inSection = pathname.split('/').filter(Boolean).length > 1 && !items.some((i) => i.path.split('?')[0] === pathname)
    && !/\/dashboard$|\/(profile|portfolio)\//.test(pathname);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const main = inSection ? document.querySelector('main') : null;
    if (!main || main.querySelector(':scope > [data-section-back]')) return;
    const el = document.createElement('div');
    el.dataset.sectionBack = '';
    if (getComputedStyle(main).paddingLeft === '0px') el.style.padding = '12px 20px 0'; // some layouts pad each page, not main
    main.prepend(el);
    setSlot(el);
    return () => { el.remove(); setSlot(null); };
  }, [inSection, pathname]);
  // opened straight from a link there is nothing to go back to: the first menu entry is the dashboard
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(items[0].path));

  const entry = (item: NavEntry, sub: boolean) => {
    const active = activeItem(item);
    const className = cn(row, active ? on : off);
    const body = (
      <>
        <span className={cn('flex-shrink-0 [&>svg]:w-5 [&>svg]:h-5', sub && '[&>svg]:w-4 [&>svg]:h-4', active ? 'text-secondary' : 'text-white/70 group-hover:text-secondary')}>{item.icon}</span>
        {!collapsed && <span className="whitespace-nowrap overflow-hidden text-ellipsis">{item.label}</span>}
      </>
    );
    return (
      <li key={item.label}>
        {item.onClick
          ? <button type="button" title={item.label} className={className} onClick={() => { item.onClick!(); onNavigate?.(); }}>{body}</button>
          : <Link to={item.path} title={item.label} className={className} aria-current={active ? 'page' : undefined} onClick={onNavigate}>{body}</Link>}
      </li>
    );
  };

  const grouped = HEADINGS
    .map(([heading, Icon, labels]) => ({ heading, Icon, list: items.filter((i) => labels.includes(i.group ?? i.label)) }))
    .filter((g) => g.list.length);
  const taken = new Set(grouped.flatMap((g) => g.list));

  return (
    <ul className="space-y-1 px-3">
      {slot && createPortal(
        <button type="button" onClick={back} className="mb-3 inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50 print:hidden">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>, slot)}
      {items.filter((i) => !taken.has(i)).map((i) => entry(i, false))}
      {grouped.map(({ heading, Icon, list }) => {
        if (list.length === 1) return entry(list[0], false);
        const isOpen = !collapsed && open === heading;
        const holdsActive = heading === activeHeading;
        return (
          <li key={heading}>
            <button type="button" title={heading} aria-expanded={isOpen}
              onClick={() => setChoice({ at: pathname, open: isOpen ? null : heading })}
              className={cn(row, holdsActive && !isOpen ? on : off, holdsActive && isOpen && 'text-white')}>
              <Icon className={cn('w-5 h-5 flex-shrink-0', holdsActive ? 'text-secondary' : 'text-white/70 group-hover:text-secondary')} />
              {!collapsed && (
                <>
                  <span className="flex-1 text-left whitespace-nowrap overflow-hidden text-ellipsis">{heading}</span>
                  <ChevronDown className={cn('w-4 h-4 flex-shrink-0 transition-transform', isOpen && 'rotate-180')} />
                </>
              )}
            </button>
            {isOpen && (
              <ul className="mt-1 ml-5 pl-2 space-y-1 border-l border-white/15">
                {list.map((i) => entry(i, true))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
