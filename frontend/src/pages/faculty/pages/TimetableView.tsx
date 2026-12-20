import { WeekGrid, activityName } from '@/components/WeekGrid';
import { TimetableDownload } from '@/components/TimetableDownload';
import { TimetableChanges } from '@/components/TimetableChanges';
import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { MainLayout } from '@/pages/faculty/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/pages/faculty/components/ui/card';
import { Alert, AlertDescription } from '@/pages/faculty/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/pages/faculty/components/ui/tabs';
import { Loader2, AlertCircle, Clock, User } from 'lucide-react';
import { toast } from '@/pages/faculty/hooks/use-toast';
import { formatPeriodTime } from '@/utils/periodTime';
import { dayColumns, breakIdList } from '@/utils/periodColumns';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/pages/faculty/components/ui/select";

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
}

interface ClassInfo {
  id: number;
  name: string;
  program: string;
}

interface DepartmentInfo {
  id: number;
  name: string;
  code: string;
}

interface Slot {
  id: number;
  day: string;
  period: Period;
  subject: Subject | null;
  sessionType: string;
  room: string;
  notes: string;
}

interface Timetable {
  id: number;
  class: ClassInfo;
  department: DepartmentInfo;
  academicYear: string;
  semester: number;
  semesterType: string;
  batch: string;
  effectiveFrom: string;
  classCoordinator: { name: string; email: string } | null;
  periodTimes?: Record<number, { startTime: string; endTime: string }>;
  breakPeriodIds?: number[];
  slots: Slot[];
}

interface TimetableResponse {
  faculty: {
    id: number;
    name: string;
    email: string;
  };
  timetables: Timetable[];
  totalClasses: number;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const FacultyIndividualTimetable: React.FC = () => {
  const { authToken } = useAuth();
  const [timetableData, setTimetableData] = useState<TimetableResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedClassIndex, setSelectedClassIndex] = useState<string>("0");

  const [masterPeriods, setMasterPeriods] = useState<any[]>([]);

  useEffect(() => {
    if (authToken) {
      fetchTimetable();
      fetchMasterPeriods();
    }
  }, [authToken]);

  const fetchMasterPeriods = async () => {
    try {
      const res = await fetch('/api/v1/timetable-display/period-slots', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      if (res.ok) {
        const json = await res.json();
        if (json.data && Array.isArray(json.data)) {
          setMasterPeriods(json.data);
        }
      }
    } catch (e) {
      console.warn('[FACULTY TIMETABLE] Failed to fetch master periods:', e);
    }
  };

  const fetchTimetable = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch('/api/v1/timetable-display/my-timetable', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        let errorMessage = `Error ${response.status}: ${response.statusText}`;
        try {
          const errorData = await response.json();
          errorMessage = errorData.message || errorData.error || errorMessage;
        } catch (parseError) {
          // If response is not JSON, use status text
          console.warn('[FACULTY TIMETABLE] Response is not valid JSON:', parseError);
          const text = await response.text();
          if (text) {
            errorMessage = text.substring(0, 200); // First 200 chars of text
          }
        }
        throw new Error(errorMessage);
      }

      const data = await response.json();
      console.log('[FACULTY TIMETABLE] Fetched data:', data);

      setTimetableData(data);
      toast({
        title: '✅ Timetable Loaded',
        description: `Loaded ${data.timetables.length} class(es) timetable`
      });
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to fetch timetable';
      setError(errorMsg);
      toast({
        title: '❌ Error',
        description: errorMsg,
        variant: 'destructive'
      });
      console.error('[FACULTY TIMETABLE] Error:', err);
    } finally {
      setLoading(false);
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
      <MainLayout>
        <div className="p-6 max-w-6xl mx-auto">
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
      </MainLayout>
    );
  }

  if (!timetableData || (timetableData.timetables && timetableData.timetables.length === 0)) {
    return (
      <MainLayout>
        <div className="p-6 max-w-6xl mx-auto">
          <Alert className="bg-slate-50 border-slate-200">
            <AlertCircle className="h-4 w-4 text-slate-500" />
            <AlertDescription className="text-slate-600">
              No timetable found. You are not assigned to any classes yet.
            </AlertDescription>
          </Alert>
        </div>
      </MainLayout>
    );
  }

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
      case 'theory':
      default:
        return 'bg-blue-50 border-l-4 border-blue-500 text-blue-900';
    }
  };

  const TimetableGrid: React.FC<{ timetable: Timetable }> = ({ timetable }) => {
    const breakIds = breakIdList(timetable.breakPeriodIds);
    const used = new Set(timetable.slots.filter(s => s.sessionType !== 'break' && s.period).map(s => s.period.id));
    const ids = new Set<number>([...used, ...breakIds]);
    if (breakIds.length) masterPeriods.forEach(p => ids.add(p.id));
    else [1, 2, 3, 4, 5, 6, 7].forEach(id => ids.add(id));

    const periods = [...ids].sort((a, b) => a - b).map(id => {
      const own = timetable.periodTimes?.[id];
      const slot = timetable.slots.find(s => s.period?.id === id);
      const master = masterPeriods.find(p => p.id === id);
      return {
        id,
        startTime: own?.startTime || slot?.period?.startTime || master?.startTime || '',
        endTime: own?.endTime || slot?.period?.endTime || master?.endTime || '',
      };
    });
    const breakNames: Record<number, string> = {};
    timetable.slots.filter(s => s.sessionType === 'break' && s.period).forEach(s => { breakNames[s.period.id] = s.notes; });

    const periodDetails = dayColumns(periods, breakIds, breakNames, used, [timetable.semester]).map(c => ({ ...c, id: c.periodId }));

    return (
      <WeekGrid
        changesFor={{ kind: 'faculty', id: 'me' }}
        days={DAYS}
        periods={periodDetails.map((p, i) => ({
          id: p.id ?? -(i + 1), label: p.label, start: p.startTime, end: p.endTime,
          isBreak: p.isBreak && !timetable.slots.some((x) => x.period?.id === p.id && (x.subject || x.notes) && x.sessionType !== 'break'),
        }))}
        entries={(day, periodId) => timetable.slots
          .filter((x) => x.day === day && x.period?.id === periodId && (x.subject || x.notes) && x.sessionType !== 'break')
          .map((x) => ({
            ...(x.subject ? { name: x.subject.name, code: x.subject.code } : activityName(x.notes)), lab: x.sessionType?.toLowerCase().includes('lab'),
            details: [['Class', timetable.class.name], ['Room', x.room], ['Type', x.sessionType], ['Notes', x.notes]],
          }))}
      />
    );
  };

  return (
    <MainLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="space-y-2">
          <h1 className="text-3xl font-bold text-gray-900">My Timetable</h1>
          <p className="text-gray-600">
            Welcome back, {timetableData.faculty.name} • {timetableData.faculty.email}
          </p>
          <div className="flex flex-wrap gap-2">
            <TimetableChanges kind="faculty" id="me" />
            <TimetableDownload kind="faculty" id="me" label="Download my timetable" />
            {timetableData.timetables[parseInt(selectedClassIndex)]?.class?.id && (
              <TimetableDownload kind="class" id={timetableData.timetables[parseInt(selectedClassIndex)].class.id} label="Download class timetable" />
            )}
          </div>
        </div>

        {/* Class Selection Dropdown */}
        {timetableData.timetables.length > 0 ? (
          <div className="space-y-6">
            <div className="flex items-center gap-4 bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
              <div className="flex items-center gap-2 text-gray-700 font-semibold">
                <User className="w-5 h-5 text-blue-600" />
                <span>Select Class:</span>
              </div>
              <div className="w-full max-w-md">
                <Select value={selectedClassIndex} onValueChange={setSelectedClassIndex}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choose a class..." />
                  </SelectTrigger>
                  <SelectContent>
                    {timetableData.timetables.map((tt, index) => (
                      <SelectItem key={tt.id} value={`${index}`}>
                        {tt.class.name} (Sem {tt.semester}) - {tt.academicYear}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {(() => {
              const selectedTimetable = timetableData.timetables[parseInt(selectedClassIndex)];
              if (!selectedTimetable) return null;

              return (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300" key={selectedTimetable.id}>
                  {/* Class Overview Cards */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <Card>
                      <CardContent className="pt-6">
                        <p className="text-sm text-gray-600">Class</p>
                        <p className="text-lg font-semibold">{selectedTimetable.class.name}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="pt-6">
                        <p className="text-sm text-gray-600">Academic Year</p>
                        <p className="text-lg font-semibold">{selectedTimetable.academicYear}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="pt-6">
                        <p className="text-sm text-gray-600">Semester</p>
                        <p className="text-lg font-semibold">
                          {selectedTimetable.semester} ({selectedTimetable.semesterType})
                        </p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="pt-6">
                        <p className="text-sm text-gray-600">Department</p>
                        <p className="text-lg font-semibold">{selectedTimetable.department.code}</p>
                      </CardContent>
                    </Card>
                  </div>

                  {/* Admin Info */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Class Administration</CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="flex items-start space-x-3">
                        <User className="w-5 h-5 text-blue-600 mt-1" />
                        <div>
                          <p className="text-sm text-gray-600">Class Coordinator</p>
                          <p className="font-semibold">{selectedTimetable.classCoordinator?.name || 'Not assigned'}</p>
                          <p className="text-xs text-gray-500">{selectedTimetable.classCoordinator?.email}</p>
                        </div>
                      </div>
                      <div className="flex items-start space-x-3">
                        <Clock className="w-5 h-5 text-green-600 mt-1" />
                        <div>
                          <p className="text-sm text-gray-600">Batch</p>
                          <p className="font-semibold">{selectedTimetable.batch}</p>
                          <p className="text-xs text-gray-500">Effective from {new Date(selectedTimetable.effectiveFrom).toLocaleDateString()}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Timetable Grid */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Weekly Schedule</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <TimetableGrid timetable={selectedTimetable} />
                    </CardContent>
                  </Card>

                  {/* Legend */}
                  <Card className="bg-gray-50">
                    <CardHeader>
                      <CardTitle className="text-lg">Session Types</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                        <div className="flex items-center space-x-2">
                          <div className="w-4 h-4 bg-blue-50 border-l-4 border-blue-500 rounded"></div>
                          <span className="text-sm text-gray-700">Theory</span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <div className="w-4 h-4 bg-green-50 border-l-4 border-green-500 rounded"></div>
                          <span className="text-sm text-gray-700">Lab</span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <div className="w-4 h-4 bg-purple-50 border-l-4 border-purple-500 rounded"></div>
                          <span className="text-sm text-gray-700">Project</span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <div className="w-4 h-4 bg-amber-50 border-l-4 border-amber-400 rounded"></div>
                          <span className="text-sm text-gray-700">Tutorial</span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <div className="w-4 h-4 bg-yellow-50 border-l-4 border-yellow-500 rounded"></div>
                          <span className="text-sm text-gray-700">Activity</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              );
            })()}
          </div>
        ) : (
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              No classes assigned yet. Contact your department for class assignments.
            </AlertDescription>
          </Alert>
        )}
      </div>
    </MainLayout>
  );
};

export default FacultyIndividualTimetable;
