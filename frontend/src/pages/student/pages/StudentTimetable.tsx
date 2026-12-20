import { scheduleFor } from '@/utils/periodTimes';
import { WeekGrid, activityName } from '@/components/WeekGrid';
import { downloadTablePdf } from '@/utils/pdfReport';
import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/pages/student/components/ui/card';
import { Alert, AlertDescription } from '@/pages/student/components/ui/alert';
import { Loader2, AlertCircle, User, Download } from 'lucide-react';
import { toast } from '@/pages/student/hooks/use-toast';
import { formatPeriodTime } from '@/utils/periodTime';
import { dayColumns, breakIdList } from '@/utils/periodColumns';

interface Period {
  id: number;
  label: string;
  startTime: string;
  endTime: string;
}

interface Subject {
  id: number;
  name: string;
  code: string;
  type: string;
}

interface Faculty {
  id: number;
  name: string;
  email: string;
}

interface Slot {
  id: number;
  day: string;
  period: Period;
  subject: Subject | null;
  faculty: Faculty | null;
  sessionType: string;
  room: string;
  notes: string;
  isAlteration?: boolean;
}

interface TimetableMaster {
  id: number;
  class: { id: number; name: string; program: string; semester: number };
  department: { id: number; name: string; code: string };
  academicYear: string;
  semester: number;
  semesterType: string;
  batch: string;
  roomNo: string;
  effectiveFrom: string;
  classCoordinator: Faculty;
  assistantCoordinator?: Faculty;
  timetableIncharge: Faculty;
  breakPeriodIds?: number[];
}

interface TimetableData {
  student: { id: number; name: string; rollNo: string };
  timetableMaster: TimetableMaster;
  slots: Slot[];
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
type DisplayColumn =
  | { type: 'period'; period: Period }
  | { type: 'break'; label: string; startTime: string; endTime: string };

const StudentClassTimetable: React.FC = () => {
  const { authToken } = useAuth();
  const [timetable, setTimetable] = useState<TimetableData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const timetableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (authToken) {
      fetchTimetable();
    }
  }, [authToken]);

  const fetchTimetable = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch('/api/v1/timetable-display/my-class-timetable', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || 'Failed to fetch timetable');
      }

      const data = await response.json();
      console.log('[TIMETABLE] Fetched data:', data);

      if (data.data) {
        setTimetable(data.data);
        toast({
          title: '✅ Timetable Loaded',
          description: 'Your class timetable has been loaded successfully'
        });
      } else {
        setTimetable(null);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to fetch timetable';
      setError(errorMsg);
      toast({
        title: '❌ Error',
        description: errorMsg,
        variant: 'destructive'
      });
      console.error('[TIMETABLE] Error:', err);
    } finally {
      setLoading(false);
    }
  };

  const downloadTimetable = () => {
    if (!timetable) return;
    try {
      const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
        .filter((day) => timetable.slots.some((slot) => slot.day === day));
      const periods = [...new Map(timetable.slots.map((slot) => [slot.period.id, slot.period])).values()]
        .sort((a, b) => a.id - b.id);
      const cell = (day: string, periodId: number) => timetable.slots
        .filter((slot) => slot.day === day && slot.period.id === periodId)
        .map((slot) => [slot.subject?.code, slot.subject?.name, slot.faculty?.name, slot.room].filter(Boolean).join('\n'))
        .join('\n\n');
      downloadTablePdf(
        `Class Timetable - ${timetable.timetableMaster.class.name} (${timetable.timetableMaster.academicYear})`,
        `${timetable.student.rollNo}-timetable.pdf`,
        [{
          head: ['Period', ...days],
          rows: periods.map((period) => [`${period.label}\n${formatPeriodTime(period.startTime)} - ${formatPeriodTime(period.endTime)}`, ...days.map((day) => cell(day, period.id))]),
        }],
        true,
      );
      toast({ title: 'Downloaded', description: 'Your timetable PDF has been saved' });
    } catch (err) {
      console.error('[DOWNLOAD] Error:', err);
      toast({ title: 'Error', description: 'Failed to download timetable', variant: 'destructive' });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
        <div className="mt-4">
          <button
            onClick={fetchTimetable}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!timetable) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>No timetable found for your class</AlertDescription>
        </Alert>
      </div>
    );
  }

  // Get all unique period IDs and details from the slots
  const periodMap = new Map<number, Period>();
  timetable.slots.forEach(s => {
    if (s.period) {
      periodMap.set(s.period.id, s.period);
    }
  });

  const breakPeriodIds = breakIdList(timetable.timetableMaster.breakPeriodIds);
  const used = new Set(timetable.slots.filter(s => s.subject && s.sessionType !== 'break' && s.period).map(s => s.period.id));
  const ids = new Set<number>([...periodMap.keys(), ...breakPeriodIds]);
  if (!breakPeriodIds.length) [1, 2, 3, 4, 5, 6, 7].forEach(id => ids.add(id));
  const periods = [...ids].sort((a, b) => a - b)
    .map(id => periodMap.get(id) || { id, label: '', startTime: scheduleFor(timetable.timetableMaster.semester)[id]?.[0] ?? '', endTime: scheduleFor(timetable.timetableMaster.semester)[id]?.[1] ?? '' });
  const breakNames: Record<number, string> = {};
  timetable.slots.filter(s => s.sessionType === 'break' && s.period).forEach(s => { breakNames[s.period.id] = s.notes; });

  const displayCols: DisplayColumn[] = dayColumns(periods, breakPeriodIds, breakNames, used, [timetable.timetableMaster.semester]).map(c => (
    c.isBreak
      ? { type: 'break', label: c.label, startTime: c.startTime, endTime: c.endTime }
      : { type: 'period', period: { id: c.periodId!, label: c.label, startTime: c.startTime, endTime: c.endTime } }
  ));

  const getSessionColor = (sessionType: string) => {
    switch (sessionType?.toLowerCase()) {
      case 'lab':
      case 'lab/practical':
        return 'bg-green-50 border-l-4 border-green-500 text-green-900';
      case 'project':
        return 'bg-purple-50 border-l-4 border-purple-500 text-purple-900';
      case 'tutorial':
        return 'bg-amber-50 border-l-4 border-amber-400 text-amber-900';
      case 'activity':
        return 'bg-yellow-50 border-l-4 border-yellow-500 text-yellow-900';
      case 'break':
        return 'bg-gray-50 border-l-4 border-gray-500 text-gray-900';
      case 'theory':
      default:
        return 'bg-blue-50 border-l-4 border-blue-500 text-blue-900';
    }
  };

  const getName = (entity: any) => {
    if (!entity) return 'N/A';
    if (typeof entity === 'string') return entity;
    return (
      entity.name ||
      entity.Name ||
      entity.full_name ||
      entity.code ||
      entity.title ||
      'N/A'
    );
  };

  return (
    <div className="p-3 max-w-7xl mx-auto space-y-3" ref={timetableRef}>
      {/* Header */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Class Timetable</h1>
            <p className="text-sm text-gray-600">Academic Year {timetable.timetableMaster.academicYear} - Semester {timetable.timetableMaster.semester}</p>
          </div>
          <button
            onClick={downloadTimetable}
            className="flex items-center gap-2 px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
          >
            <Download className="w-3 h-3" />
            Download PDF
          </button>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <Card>
          <CardContent className="pt-3 pb-3 px-3">
            <p className="text-xs text-gray-600">Class</p>
            <p className="text-sm font-semibold">{timetable?.timetableMaster?.class?.name || 'N/A'}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-3 pb-3 px-3">
            <p className="text-xs text-gray-600">Roll No</p>
            <p className="text-sm font-semibold">{timetable?.student?.rollNo || 'N/A'}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-3 pb-3 px-3">
            <p className="text-xs md:text-sm text-gray-600">Department</p>
            <p className="text-sm md:text-base font-semibold">
              {getName(timetable?.timetableMaster?.department)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-3 pb-3 px-3">
            <p className="text-xs text-gray-600">Batch</p>
            <p className="text-sm font-semibold">{timetable?.timetableMaster?.batch || 'N/A'}</p>
          </CardContent>
        </Card>
      </div>

      {/* Coordinator Info */}
      <Card>
        <CardHeader className="py-2 px-3">
          <CardTitle className="text-sm">Class Administration</CardTitle>
        </CardHeader>
        <CardContent className="px-3 pb-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-start space-x-2">
              <User className="w-4 h-4 text-blue-600 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-xs text-gray-600">Class Coordinator</p>
                <p className="text-xs font-semibold">
                  {getName(timetable?.timetableMaster?.classCoordinator) === 'N/A'
                    ? 'Not assigned'
                    : getName(timetable?.timetableMaster?.classCoordinator)}
                </p>
                <p className="text-xs text-gray-500">
                  {timetable?.timetableMaster?.classCoordinator?.email || 'Not assigned'}
                </p>
              </div>
            </div>

            {timetable?.timetableMaster?.assistantCoordinator && (
              <div className="flex items-start space-x-2">
                <User className="w-4 h-4 text-indigo-600 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs text-gray-600">Assistant Coordinator</p>
                  <p className="text-xs font-semibold">
                    {getName(timetable?.timetableMaster?.assistantCoordinator)}
                  </p>
                  <p className="text-xs text-gray-500">
                    {timetable?.timetableMaster?.assistantCoordinator?.email || 'Not assigned'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>



      {/* Timetable Grid - Days on Left, Periods on Top */}
      <Card>
        <CardHeader className="py-2 px-3">
          <CardTitle className="text-sm">Weekly Schedule</CardTitle>
        </CardHeader>
        <CardContent className="px-3 pb-3">
          <WeekGrid
            changesFor={{ kind: 'class', id: 'me' }}
            days={DAYS}
            periods={displayCols.map((col, i) => col.type === 'break'
              ? { id: -(i + 1), label: col.label, start: col.startTime, end: col.endTime, isBreak: true }
              : { id: col.period.id, label: col.period.label, start: col.period.startTime, end: col.period.endTime })}
            entries={(day, periodId) => timetable.slots
              .filter((x) => x.day === day && x.period?.id === periodId && (x.subject || x.notes) && x.sessionType !== 'break')
              .map((x) => ({
                ...(x.subject ? { name: x.subject.name, code: x.subject.code } : activityName(x.notes)), lab: x.sessionType?.toLowerCase().includes('lab'),
                details: [['Faculty', x.faculty?.name], ['Room', x.room], ['Type', x.sessionType], ['Notes', x.notes]],
              }))}
          />
        </CardContent>
      </Card>

      {/* Legend */}
      <Card className="bg-gray-50">
        <CardHeader className="py-2 px-3">
          <CardTitle className="text-sm">Session Types</CardTitle>
        </CardHeader>
        <CardContent className="px-3 pb-3">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            <div className="flex items-center space-x-1.5">
              <div className="w-3 h-3 bg-blue-50 border-l-3 border-blue-500 rounded"></div>
              <span className="text-xs text-gray-700">Theory</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <div className="w-3 h-3 bg-green-50 border-l-3 border-green-500 rounded"></div>
              <span className="text-xs text-gray-700">Lab</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <div className="w-3 h-3 bg-purple-50 border-l-3 border-purple-500 rounded"></div>
              <span className="text-xs text-gray-700">Project</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <div className="w-3 h-3 bg-amber-50 border-l-3 border-amber-400 rounded"></div>
              <span className="text-xs text-gray-700">Tutorial</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <div className="w-3 h-3 bg-yellow-50 border-l-3 border-yellow-500 rounded"></div>
              <span className="text-xs text-gray-700">Activity</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Last Updated */}
      <div className="text-center text-xs text-gray-500">
        <p>Last updated: {new Date(timetable.timetableMaster.effectiveFrom).toLocaleDateString()}</p>
      </div>
    </div>
  );
};

export default StudentClassTimetable;
