import { useAuth } from '@/contexts/AuthContext';
import { MyLeaveBalance } from '@/components/staffLeave/StaffLeave';
import { LiveClasses } from '@/components/LiveClasses';
import { MainLayout } from "@/pages/faculty/components/layout/MainLayout";
import { StatCard } from "@/pages/faculty/components/dashboard/StatCard";
import { NextClassCard } from "@/pages/faculty/components/dashboard/NextClassCard";
import { PendingTasksList, type Circular } from "@/pages/faculty/components/dashboard/PendingTasksList";
import { LeaveSnapshot, type LeaveRow } from "@/pages/faculty/components/dashboard/LeaveSnapshot";
import { IntegratedNotificationBell } from "@/components/common/IntegratedNotificationBell";
import { LeaveNotificationBell } from "@/components/common/LeaveNotificationBell";

import { useAnnouncementNotification } from "@/hooks/useAnnouncementNotification";
import { useTodaysTimetable } from "@/hooks/useTodaysTimetable";
import { AnnouncementNotificationModal } from "@/components/common/AnnouncementNotificationModal";
import { motion } from "framer-motion";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  BookOpen,
  Calendar,
  Award,
  Clock,
  GraduationCap,
  Loader2,
} from "lucide-react";

const dayText = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

const getData = async (url: string) => {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(url);
  return json.data;
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  // support (non-teaching) staff have no subjects or classes
  const support = user?.staff_type === 'non_teaching';
  const { announcement, showNotification, setShowNotification } = useAnnouncementNotification();
  const { current, next, allClasses, loading: timetableLoading, error: timetableError } = useTodaysTimetable();
  const [selectedSubject, setSelectedSubject] = useState<any>(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [myAttendance, setMyAttendance] = useState<number | null>(null);

  useEffect(() => {
    const loadAverage = async () => {
      try {
        const res = await fetch('/api/v1/attendance/reports/comprehensive', {
          headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        });
        const json = await res.json();
        const rows: any[] = json.data?.classWise || [];
        const marked = rows.reduce((sum, r) => sum + r.totalMarked, 0);
        if (marked) setMyAttendance(Math.round((100 * rows.reduce((sum, r) => sum + r.presentCount, 0)) / marked));
      } catch (err) {
        console.error('Failed to load attendance average:', err);
      }
    };
    loadAverage();
  }, []);
  
  // Everything below comes from the faculty member's own records; null means not loaded
  const [coursePlans, setCoursePlans] = useState<any[] | null>(null);
  const [alterationRequests, setAlterationRequests] = useState(0);
  const [circulars, setCirculars] = useState<Circular[] | null>(null);
  const [leaveBalance, setLeaveBalance] = useState<LeaveRow[] | null>(null);

  useEffect(() => {
    const load = async <T,>(url: string, use: (data: T) => void) => {
      try {
        use(await getData(url));
      } catch (err) {
        console.error('Dashboard could not load', err);
      }
    };
    load<any[]>('/api/v1/faculty/academics/my-course-plans', setCoursePlans);
    load<any[]>('/api/v1/faculty/alteration-plan/my-requests', (rows) =>
      setAlterationRequests((rows || []).filter((r) => r.status === 'pending').length));
    load<any[]>('/api/v1/announcements', (rows) => setCirculars((rows || []).slice(0, 5).map((a) => ({
      id: String(a.id),
      title: a.title,
      detail: `Posted ${dayText(a.createdAt)}`,
      priority: a.priority === 'high' ? 'high' as const : a.priority === 'low' ? 'low' as const : 'medium' as const,
      type: a.type || 'General',
    }))));
    load<Record<string, any>>('/api/v1/leave/balance', (balances) => setLeaveBalance(Object.entries(balances || {})
      .filter(([, b]) => Number(b.total_allowed) > 0)
      .map(([type, b]) => ({
        type: `${type} Leave`,
        icon: Calendar,
        total: Number(b.total_allowed),
        used: Number(b.used_leaves),
        remaining: Number(b.remaining_leaves),
      }))));
  }, []);

  const [studentLeaves, setStudentLeaves] = useState<any[]>([]);
  const [showPendingLeavesPopup, setShowPendingLeavesPopup] = useState(false);

  const fetchLeaveRequests = async () => {
    try {
      const token = localStorage.getItem('authToken');
      if (!token) return;
      const res = await fetch('/api/v1/student-leaves/approvals/pending/class-incharge', {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        const fetchedLeaves = json.data || [];
        setStudentLeaves(fetchedLeaves);
        // Show popup whenever there are pending leaves — no session suppression
        if (fetchedLeaves.length > 0) {
          setShowPendingLeavesPopup(true);
        }
      }
    } catch (err) {
      console.error('Failed to fetch leave requests on dashboard:', err);
    }
  };

  useEffect(() => {
    fetchLeaveRequests();
  }, []);

  const handleReviewRequests = () => {
    setShowPendingLeavesPopup(false);
    navigate('/faculty/class-incharge', { state: { activeTab: 'leaves' } });
  };

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Update selected subject when current class changes
  useEffect(() => {
    if (current) {
      setSelectedSubject({
        id: current.id,
        name: current.subject,
        room: current.room,
        type: current.type,
        totalPeriods: current.totalPeriods,
        duration: `${(parseInt(current.timeSlot.end.split(':')[0]) - parseInt(current.timeSlot.start.split(':')[0])) * 60 + (parseInt(current.timeSlot.end.split(':')[1]) - parseInt(current.timeSlot.start.split(':')[1]))} mins`,
      });
    } else if (next) {
      setSelectedSubject({
        id: next.id,
        name: next.subject,
        room: next.room,
        type: next.type,
        totalPeriods: next.totalPeriods,
        duration: `${(parseInt(next.timeSlot.end.split(':')[0]) - parseInt(next.timeSlot.start.split(':')[0])) * 60 + (parseInt(next.timeSlot.end.split(':')[1]) - parseInt(next.timeSlot.start.split(':')[1]))} mins`,
      });
    }
  }, [current, next]);

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
  };

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  const formatClassTime = (start: string, end: string): string => {
    const formatTimeStr = (time: string) => {
      const [hours, mins] = time.split(':');
      const hour = parseInt(hours);
      const ampm = hour >= 12 ? 'PM' : 'AM';
      const displayHour = hour % 12 || 12;
      return `${displayHour}:${mins} ${ampm}`;
    };
    return `${formatTimeStr(start)} - ${formatTimeStr(end)}`;
  };

  // Prepare class data for display
  const currentClassData = current ? {
    subject: current.subject,
    time: formatClassTime(current.timeSlot.start, current.timeSlot.end),
    room: current.room,
    section: current.className,
    studentsCount: current.studentsCount,
    type: current.type,
    totalPeriods: current.totalPeriods,
    duration: `${(parseInt(current.timeSlot.end.split(':')[0]) - parseInt(current.timeSlot.start.split(':')[0])) * 60 + (parseInt(current.timeSlot.end.split(':')[1]) - parseInt(current.timeSlot.start.split(':')[1]))} mins`,
  } : null;

  const nextClassData = next ? {
    subject: next.subject,
    time: formatClassTime(next.timeSlot.start, next.timeSlot.end),
    room: next.room,
    section: next.className,
    studentsCount: next.studentsCount,
    type: next.type,
    totalPeriods: next.totalPeriods,
    duration: `${(parseInt(next.timeSlot.end.split(':')[0]) - parseInt(next.timeSlot.start.split(':')[0])) * 60 + (parseInt(next.timeSlot.end.split(':')[1]) - parseInt(next.timeSlot.start.split(':')[1]))} mins`,
  } : null;

  const subjectCount = coursePlans && new Set(coursePlans.map((p) => p.subjectCode)).size;
  const plansToFill = (coursePlans || []).filter((p) => p.planType && !p.detailsComplete).length;
  const pending = [
    { count: studentLeaves.length, label: 'leave request' },
    { count: alterationRequests, label: 'alteration request' },
    { count: plansToFill, label: 'course plan' },
  ].filter((item) => item.count > 0);
  const pendingCount = pending.reduce((sum, item) => sum + item.count, 0);

  return (
    <MainLayout hideHeader={true}>
      {announcement && (
        <AnnouncementNotificationModal
          isOpen={showNotification}
          onClose={() => setShowNotification(false)}
          title={announcement.title}
          message={announcement.message}
          creatorRole={announcement.creatorRole}
          createdAt={announcement.createdAt}
          updatedAt={announcement.updatedAt}
        />
      )}

      {/* Pending student leave popup shown once per session */}
      <Dialog open={showPendingLeavesPopup} onOpenChange={(open) => !open && setShowPendingLeavesPopup(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Pending Leave Requests</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-sm text-muted-foreground">
              You have {studentLeaves.length} pending student leave request{studentLeaves.length !== 1 ? 's' : ''} assigned to you as a Class Incharge.
            </p>
            <ul className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {studentLeaves.slice(0, 5).map((leave) => (
                <li key={leave.id} className="rounded-xl border border-muted-foreground/10 bg-muted/40 p-3 text-sm">
                  <p className="font-semibold text-foreground">{leave.student?.firstName} {leave.student?.lastName}</p>
                  <p className="text-xs text-muted-foreground">{leave.leaveType} • {new Date(leave.startDate).toLocaleDateString()} - {new Date(leave.endDate).toLocaleDateString()}</p>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setShowPendingLeavesPopup(false)}>Close</Button>
              <Button onClick={handleReviewRequests}>Review Requests</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Page Header */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
      >
        <div>
          <h1 className="page-header font-serif">Faculty Dashboard</h1>
          <p className="text-muted-foreground -mt-4">
            Welcome back! Here's your academic overview for today
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right hidden sm:block">
            <p className="text-sm font-medium text-foreground flex items-center gap-2">
              <Calendar className="w-4 h-4 text-primary" />
              {formatDate(currentTime)}
            </p>
            <p className="text-sm text-muted-foreground flex items-center gap-2 mt-1">
              <Clock className="w-4 h-4 text-secondary" />
              {formatTime(currentTime)}
            </p>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <div className="sm:hidden text-right mr-2">
               <p className="text-[10px] font-bold text-primary">{formatDate(currentTime)}</p>
               <p className="text-[10px] text-muted-foreground">{formatTime(currentTime)}</p>
            </div>
            <LeaveNotificationBell />
            <IntegratedNotificationBell />
          </div>
        </div>
      </motion.div>

      {!support && <LiveClasses className="mb-6" />}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {!support && <StatCard 
          title="Subjects" 
          value={subjectCount === null ? '—' : String(subjectCount)} 
          subtitle="Allocated to you" 
          icon={BookOpen} 
          variant="secondary" 
          delay={0.1} 
        />}
        {!support && <StatCard 
          title="Classes Today" 
          value={allClasses.length.toString()} 
          subtitle={current ? "1 in progress" : "No class in progress"} 
          icon={Calendar} 
          variant="success" 
          delay={0.2} 
        />}
        <StatCard 
          title="Avg. Attendance" 
          value={myAttendance === null ? '—' : `${myAttendance}%`} 
          subtitle={myAttendance === null ? 'No attendance marked yet' : 'Across your marked hours'} 
          icon={Award} 
          variant="warning" 
          delay={0.3} 
        />
        <StatCard 
          title="Pending Tasks" 
          value={String(pendingCount)} 
          subtitle={pending.length ? pending.map((item) => plural(item.count, item.label)).join(', ') : 'Nothing waiting'} 
          icon={Clock} 
          variant="primary" 
          delay={0.4} 
        />
      </div>

      {/* Current/Next Class: support staff have no classes */}
      {!support && <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {timetableLoading ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="widget-card flex items-center justify-center py-12"
          >
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="w-8 h-8 text-primary animate-spin" />
              <p className="text-sm text-muted-foreground">Loading your schedule...</p>
            </div>
          </motion.div>
        ) : timetableError ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="widget-card flex items-center justify-center py-12"
          >
            <div className="flex flex-col items-center gap-3">
              <Calendar className="w-8 h-8 text-destructive" />
              <p className="text-sm text-muted-foreground">Unable to load schedule</p>
              <p className="text-xs text-destructive">{timetableError}</p>
            </div>
          </motion.div>
        ) : currentClassData || nextClassData ? (
          <NextClassCard
            currentClass={currentClassData || undefined}
            nextClass={nextClassData || undefined}
            onClassClick={(classInfo) => setSelectedSubject({
              id: current?.id || next?.id || 0,
              name: classInfo.subject,
              room: classInfo.room,
              type: classInfo.type || "Theory",
              totalPeriods: classInfo.totalPeriods || 4,
              duration: classInfo.duration || "50 mins",
            })}
          />
        ) : allClasses.length > 0 ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="lg:col-span-2"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="widget-card p-5 bg-secondary/5 border border-secondary/20"
            >
              <h3 className="text-lg font-bold text-foreground mb-4">Today&apos;s Classes</h3>
              <div className="space-y-2">
                {allClasses.map((cls) => (
                  <button
                    key={`${cls.id}-${cls.timeSlot.start}`}
                    className="w-full text-left px-3 py-2 bg-background/70 hover:bg-background rounded-lg border border-border"
                    onClick={() => setSelectedSubject({
                      id: cls.id,
                      name: cls.subject,
                      room: cls.room,
                      type: cls.type || 'Theory',
                      totalPeriods: cls.totalPeriods || 1,
                      duration: `${(parseInt(cls.timeSlot.end.split(':')[0]) - parseInt(cls.timeSlot.start.split(':')[0])) * 60 + (parseInt(cls.timeSlot.end.split(':')[1]) - parseInt(cls.timeSlot.start.split(':')[1]))} mins`,
                    })}
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-sm text-foreground">{cls.subject}</span>
                      <span className="text-xs text-muted-foreground">{formatClassTime(cls.timeSlot.start, cls.timeSlot.end)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{cls.className} • {cls.room}</p>
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="lg:col-span-2"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="widget-card flex flex-col items-center justify-center py-16 bg-gradient-to-br from-secondary/10 to-primary/10 border-2 border-dashed border-primary/30"
            >
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="relative">
                  <Calendar className="w-16 h-16 text-primary/40" />
                  <div className="absolute -bottom-2 -right-2 bg-green-500 rounded-full p-2">
                    <Calendar className="w-5 h-5 text-white" />
                  </div>
                </div>
                <div>
                  <p className="text-lg font-semibold text-foreground mb-2">No Class Today</p>
                  <p className="text-sm text-muted-foreground">
                    You have a free day! No classes scheduled for {formatDate(currentTime).split(',')[0]}
                  </p>
                </div>
                <div className="mt-4 pt-4 border-t border-primary/20 w-full">
                  <p className="text-xs text-muted-foreground">
                    Use this time for preparation, grading, or administrative tasks
                  </p>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.2 }}
          className="widget-card flex flex-col"
        >
          <h3 className="section-title text-center mb-4">Class Details</h3>
          {allClasses.length === 0 ? (
            <div className="flex items-center justify-center py-12">
              <div className="text-center">
                <Calendar className="w-12 h-12 text-muted-foreground/40 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground font-medium">No Classes Today</p>
                <p className="text-xs text-muted-foreground mt-2">Your schedule is clear</p>
              </div>
            </div>
          ) : selectedSubject ? (
            <div className="space-y-4">
              <div className="bg-primary/5 rounded-lg p-5 border border-primary/20">
                <h4 className="font-semibold text-lg text-foreground flex items-center gap-2 mb-4">
                  <GraduationCap className="w-5 h-5 text-primary" />
                  {selectedSubject.name}
                </h4>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">Room</p>
                    <p className="font-bold">{selectedSubject.room}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Type</p>
                    <p className="font-bold">{selectedSubject.type}</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center py-8">
              <p className="text-sm text-muted-foreground">Select a class to view details</p>
            </div>
          )}
        </motion.div>
      </div>}

      <div className="grid grid-cols-1 gap-6 mb-6">
        <PendingTasksList tasks={circulars} onOpen={() => navigate('/faculty/announcements')} />
      </div>

      <div className="grid grid-cols-1 gap-6">
        <LeaveSnapshot leaves={leaveBalance} />
      </div>
      <MyLeaveBalance to="/faculty/leave-forms/cl" />
    </MainLayout>
  );
}
