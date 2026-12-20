import { scheduleFor } from '@/utils/periodTimes';
import { WeekGrid, activityName } from '@/components/WeekGrid';
import { TimetableDownload } from '@/components/TimetableDownload';
import { TimetableChanges } from '@/components/TimetableChanges';
import { useState, useEffect } from 'react';
import { AdminLayout } from '@/pages/admin/executive/components/layout/AdminLayout';
import { Button } from '@/pages/admin/superadmin/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/pages/admin/superadmin/components/ui/select';
import { Label } from '@/pages/admin/superadmin/components/ui/label';
import {
  Calendar as CalendarIcon,
  Building2,
  User,
  GraduationCap,
  Clock,
  Loader2,
  BookOpen,
  MapPin,
  RefreshCw,
  Layers,
  Sparkles,
  AlertCircle
} from 'lucide-react';

interface Department {
  id: number;
  short_name: string;
  full_name: string;
}

interface ClassItem {
  id: number;
  name: string;
  section: string;
  semester?: number;
  department_id?: number;
}

interface FacultyItem {
  faculty_id: number | string;
  Name?: string;
  name?: string;
  email?: string;
  designation?: string;
  faculty_college_code?: string;
}

interface PeriodDisplay {
  id: number;
  label: string;
  time: string;
  isBreak?: boolean;
}

interface TimetableSlotData {
  day: string;
  period_number: number;
  subject_name?: string;
  subject_code?: string;
  faculty_name?: string;
  class_name?: string;
  room?: string;
  session_type?: string;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const STANDARD_PERIODS: PeriodDisplay[] = [
  { id: 1, label: 'I', time: '09:30 - 10:20' },
  { id: 2, label: 'II', time: '10:20 - 11:10' },
  { id: 3, label: 'III', time: '11:10 - 11:30' },
  { id: 4, label: 'IV', time: '11:30 - 12:25' },
  { id: 5, label: 'V', time: '12:25 - 13:10' },
  { id: 6, label: 'VI', time: '13:10 - 14:00' },
  { id: 7, label: 'VII', time: '14:00 - 14:50' },
  { id: 8, label: 'VIII', time: '14:50 - 15:15' },
  { id: 9, label: 'IX', time: '15:15 - 16:00' },
  { id: 10, label: 'X', time: '16:00 - 16:45' },
];

// Also the Super Admin's Timetable tab, inside that portal's own layout
export default function ExecutiveTimeTable({ Layout = AdminLayout, title = 'Executive Timetable', actions }: { Layout?: React.ComponentType<{ children: React.ReactNode }>; title?: string; actions?: (reload: () => void) => React.ReactNode }) {
  const [target, setTarget] = useState<'class' | 'faculty'>('class');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [selectedDepartment, setSelectedDepartment] = useState<string>('');

  // Class filter state
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');

  // Faculty filter state
  const [faculties, setFaculties] = useState<FacultyItem[]>([]);
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>('');

  const [loading, setLoading] = useState<boolean>(false);
  const [slots, setSlots] = useState<TimetableSlotData[]>([]);
  const [masterPeriods, setMasterPeriods] = useState<PeriodDisplay[]>([]);
  const [headerInfo, setHeaderInfo] = useState<{ title: string; subtitle: string }>({
    title: 'Executive Timetable View',
    subtitle: 'Select department, target, and class/faculty to view timetable'
  });

  const fetchMasterPeriods = async () => {
    try {
      const response = await fetch('/api/v1/timetable-display/period-slots');
      if (response.ok) {
        const result = await response.json();
        if (result.success && Array.isArray(result.data)) {
          setMasterPeriods(result.data.map((ps: any) => ({
            id: ps.id,
            label: ps.label,
            time: ps.startTime && ps.endTime ? `${ps.startTime} - ${ps.endTime}` : '',
            isBreak: ps.isBreak
          })));
        }
      }
    } catch (e) {
      console.warn('Error fetching master periods for ExecutiveTimetable:', e);
    }
  };

  const displayPeriods = masterPeriods.length > 0 ? masterPeriods : STANDARD_PERIODS;

  // Fetch departments & master periods on initial load
  useEffect(() => {
    fetchMasterPeriods();
    const fetchDepartments = async () => {
      try {
        const response = await fetch('/api/v1/departments');
        const result = await response.json();
        if (result.success && Array.isArray(result.data)) {
          setDepartments(result.data);
          if (result.data.length > 0) {
            setSelectedDepartment(result.data[0].id.toString());
          }
        }
      } catch (error) {
        console.error('Error fetching departments:', error);
      }
    };
    fetchDepartments();
  }, []);

  // When selected department changes, fetch relevant classes and faculties
  useEffect(() => {
    if (!selectedDepartment) return;

    // Fetch classes for selected department
    const fetchClassesForDept = async () => {
      try {
        const response = await fetch(`/api/v1/admin/classes?active_timetable=1&department_id=${selectedDepartment}`);
        if (response.ok) {
          const result = await response.json();
          if (result.success && Array.isArray(result.data)) {
            setClasses(result.data);
            if (result.data.length > 0) {
              setSelectedClassId(result.data[0].id.toString());
            } else {
              setSelectedClassId('');
            }
          }
        }
      } catch (error) {
        console.error('Error fetching classes:', error);
      }
    };

    // Fetch faculties for selected department with multi-stage fallback
    const fetchFacultiesForDept = async () => {
      try {
        let response = await fetch(`/api/v1/faculty?department=${selectedDepartment}`);
        let result = await response.json().catch(() => null);

        if (!result || !result.success || !Array.isArray(result.data) || result.data.length === 0) {
          response = await fetch(`/api/v1/faculty/department/${selectedDepartment}`);
          result = await response.json().catch(() => null);
        }

        if (!result || !result.success || !Array.isArray(result.data) || result.data.length === 0) {
          response = await fetch(`/api/v1/faculty?limit=500`);
          result = await response.json().catch(() => null);
          if (result && result.success && Array.isArray(result.data)) {
            const filtered = result.data.filter((f: any) => {
              const dId = String(f.department_id || f.departmentId || f.department?.id || '');
              return dId === String(selectedDepartment);
            });
            if (filtered.length > 0) {
              result.data = filtered;
            }
          }
        }

        if (result && result.success && Array.isArray(result.data)) {
          const normalizedFaculties: FacultyItem[] = result.data.map((f: any) => ({
            faculty_id: f.faculty_id || f.id,
            Name: f.Name || f.name || f.firstName || 'Faculty',
            email: f.email,
            designation: f.designation,
            faculty_college_code: f.faculty_college_code || f.collegeId
          }));
          setFaculties(normalizedFaculties);
          if (normalizedFaculties.length > 0) {
            setSelectedFacultyId(normalizedFaculties[0].faculty_id.toString());
          } else {
            setSelectedFacultyId('');
          }
        } else {
          setFaculties([]);
          setSelectedFacultyId('');
        }
      } catch (error) {
        console.error('Error fetching faculties:', error);
        setFaculties([]);
        setSelectedFacultyId('');
      }
    };

    fetchClassesForDept();
    fetchFacultiesForDept();
  }, [selectedDepartment]);

  // Load timetable slots whenever target, department, class, or faculty selection changes
  useEffect(() => {
    if (!selectedDepartment) return;
    loadTimetableData();
  }, [target, selectedDepartment, selectedClassId, selectedFacultyId]);

  const loadTimetableData = async () => {
    if (!selectedDepartment) {
      setSlots([]);
      return;
    }
    setLoading(true);
    const currentDeptObj = departments.find(d => d.id.toString() === selectedDepartment);
    const deptName = currentDeptObj ? (currentDeptObj.short_name || currentDeptObj.full_name) : 'Department';

    try {
      if (target === 'class') {
        const currentClassObj = classes.find(c => c.id.toString() === selectedClassId);
        const className = currentClassObj ? currentClassObj.name : 'Class';

        setHeaderInfo({
          title: `Class Timetable - ${deptName} ${className ? `(${className})` : ''}`,
          subtitle: `Showing schedule for ${className || 'selected class'} under ${currentDeptObj?.full_name || deptName}`
        });

        if (selectedClassId) {
          const response = await fetch(`/api/v1/timetable-display/class/${selectedClassId}`);
          if (response.ok) {
            const result = await response.json();
            const rawSlots = result.slots || (result.data && result.data.slots);
            if (result.success && Array.isArray(rawSlots) && rawSlots.length > 0) {
              const mappedSlots: TimetableSlotData[] = rawSlots.map((s: any) => ({
                day: s.day,
                period_number: s.period?.id || s.period_slot_id || s.hour || 1,
                subject_name: (!s.subject?.id && activityName(s.notes)?.name) || s.subject?.name || s.subject?.subject_name || 'Subject',
                subject_code: (!s.subject?.id && activityName(s.notes)?.code) || s.subject?.code || s.subject?.subject_code || '',
                faculty_name: s.faculty?.name || s.faculty?.Name || s.faculty_name || 'Faculty',
                room: s.room || '',
                session_type: s.sessionType || s.session_type || 'theory'
              }));
              setSlots(mappedSlots);
              setLoading(false);
              return;
            }
          }
        }

        // If no slots exist in database, clear slots (No fake/demo schedule)
        setSlots([]);
      } else {
        // Faculty Target
        const currentFacObj = faculties.find(f => f.faculty_id.toString() === selectedFacultyId);
        const facultyName = currentFacObj ? (currentFacObj.Name || currentFacObj.name) : 'Faculty Member';

        setHeaderInfo({
          title: `Faculty Timetable - ${facultyName}`,
          subtitle: `${currentFacObj?.designation || 'Faculty'} under ${currentDeptObj?.full_name || deptName}`
        });

        if (selectedFacultyId) {
          let response = await fetch(`/api/v1/timetable-display/faculty/${selectedFacultyId}`);
          let result = await response.json().catch(() => null);

          if (!response.ok || !result || !result.success) {
            response = await fetch(`/api/v1/timetable/faculty/${selectedFacultyId}`);
            result = await response.json().catch(() => null);
          }

          if (result && result.success) {
            const rawSlots = result.slots ||
              (result.data && result.data.slots) ||
              (result.data && Array.isArray(result.data) ? result.data : null) ||
              (result.timetables && result.timetables[0] && result.timetables[0].slots);

            if (Array.isArray(rawSlots) && rawSlots.length > 0) {
              const mappedSlots: TimetableSlotData[] = rawSlots.map((s: any) => ({
                day: s.day,
                period_number: s.period?.id || s.period_slot_id || s.hour || 1,
                subject_name: (!s.subject?.id && activityName(s.notes)?.name) || s.subject?.name || s.subject?.subject_name || (typeof s.subject === 'string' ? s.subject : 'Subject'),
                subject_code: (!s.subject?.id && activityName(s.notes)?.code) || s.subject?.code || s.subject?.subject_code || s.subject_code || '',
                class_name: s.class?.name || s.class_name || (s.section ? `${s.department || ''} (${s.section})` : 'Class'),
                room: s.room || '',
                session_type: s.sessionType || s.session_type || 'theory'
              }));
              setSlots(mappedSlots);
              setLoading(false);
              return;
            }
          }
        }

        // If no slots exist in database, clear slots (No fake/demo schedule)
        setSlots([]);
      }
    } catch (error) {
      console.error('Error loading timetable data:', error);
      setSlots([]);
    } finally {
      setLoading(false);
    }
  };

  const getSlot = (day: string, periodNumber: number) => {
    return slots.find(s => s.day.toLowerCase() === day.toLowerCase() && s.period_number === periodNumber);
  };

  return (
    <Layout>
      <div className="space-y-4 p-4 max-w-[100vw]">
        {/* Compact Page Header */}
        <div className="flex items-center justify-between gap-4 bg-card border rounded-lg p-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 text-primary rounded-lg">
              <CalendarIcon className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-foreground flex items-center gap-2">
                {title}
              </h1>
              <p className="text-xs text-muted-foreground">
                View class and faculty timetables across all departments
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
          {actions?.(loadTimetableData)}
          {(target === 'class' ? selectedClassId : selectedFacultyId) && (
            <TimetableDownload kind={target} id={target === 'class' ? selectedClassId : selectedFacultyId} />
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={loadTimetableData}
            disabled={loading}
            className="gap-1.5 h-8 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          </div>
        </div>

        {(target === 'class' ? selectedClassId : selectedFacultyId) && (
          <TimetableChanges kind={target} id={target === 'class' ? selectedClassId : selectedFacultyId} />
        )}

        {/* Compact Filter Controls Card */}
        <div className="bg-card border rounded-lg p-3 shadow-sm space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Target Filter (Class vs Faculty) */}
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                <GraduationCap className="h-3 w-3 text-primary" />
                Target View
              </Label>
              <Select value={target} onValueChange={(val) => setTarget(val as 'class' | 'faculty')}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select Target" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="class">Class Timetable</SelectItem>
                  <SelectItem value="faculty">Faculty Timetable</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Department Filter */}
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                <Building2 className="h-3 w-3 text-primary" />
                Department
              </Label>
              <Select value={selectedDepartment} onValueChange={setSelectedDepartment}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select Department" />
                </SelectTrigger>
                <SelectContent>
                  {departments.map((dept) => (
                    <SelectItem key={dept.id} value={dept.id.toString()}>
                      {dept.short_name || dept.full_name} ({dept.full_name})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* If Target is Class Timetable */}
            {target === 'class' && (
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                  <BookOpen className="h-3 w-3 text-primary" />
                  Year/Class
                </Label>
                <Select value={selectedClassId} onValueChange={setSelectedClassId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder={classes.length > 0 ? "Select Class" : "No classes found"} />
                  </SelectTrigger>
                  <SelectContent>
                    {classes.length > 0 ? (
                      classes.map((cls) => (
                        <SelectItem key={cls.id} value={cls.id.toString()}>
                          {cls.name} {cls.section ? `(${cls.section})` : ''}
                        </SelectItem>
                      ))
                    ) : (
                      <SelectItem value="none" disabled>No classes found</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* If Target is Faculty Timetable */}
            {target === 'faculty' && (
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                  <User className="h-3 w-3 text-primary" />
                  Faculty Member
                </Label>
                <Select value={selectedFacultyId} onValueChange={setSelectedFacultyId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder={faculties.length > 0 ? "Select Faculty Member" : "No faculty found"} />
                  </SelectTrigger>
                  <SelectContent>
                    {faculties.length > 0 ? (
                      faculties.map((fac) => (
                        <SelectItem key={fac.faculty_id} value={fac.faculty_id.toString()}>
                          {fac.Name || fac.name} {fac.designation ? `(${fac.designation})` : ''}
                        </SelectItem>
                      ))
                    ) : (
                      <SelectItem value="none" disabled>No faculty found for this department</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </div>

        {/* Compact Banner */}
        <div className="bg-primary/5 border border-primary/10 rounded-lg p-2 px-3 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 rounded-full bg-primary animate-pulse" />
            <span className="font-semibold text-foreground">{headerInfo.title}</span>
            <span className="text-muted-foreground hidden sm:inline">— {headerInfo.subtitle}</span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-blue-500/20 border border-blue-500 inline-block" />
              Theory
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-emerald-500/20 border border-emerald-500 inline-block" />
              Lab
            </span>
          </div>
        </div>

        {/* Timetable Display Area */}
        {loading ? (
          <div className="bg-card border rounded-lg p-12 flex flex-col items-center justify-center space-y-3">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
            <p className="text-xs text-muted-foreground">Loading schedule...</p>
          </div>
        ) : slots.length === 0 ? (
          /* Empty state when no timetable exists for the selected filters */
          <div className="bg-card border rounded-lg p-10 text-center flex flex-col items-center justify-center space-y-2">
            <div className="p-3 bg-muted/60 rounded-full text-muted-foreground">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">No Timetable Found</h3>
            <p className="text-xs text-muted-foreground max-w-sm">
              There is no timetable schedule configured for the selected {target === 'class' ? 'class' : 'faculty member'}.
            </p>
          </div>
        ) : (
          <div className="bg-card border rounded-lg shadow-sm p-2">
            <WeekGrid
              changesFor={{ kind: target, id: target === 'class' ? selectedClassId : selectedFacultyId }}
              days={DAYS}
              periods={displayPeriods.map((p) => {
                const semester = target === 'class' ? (classes.find((c) => c.id.toString() === selectedClassId) as { semester?: number } | undefined)?.semester : undefined;
                const [start, end] = (semester && scheduleFor(semester)[p.id]) || p.time.split(' - ');
                const here = slots.filter((x) => x.period_number === p.id);
                const isBreak = !here.some((x) => x.session_type !== 'break') && (p.isBreak || here.length > 0);
                return { id: p.id, label: p.label, start, end, isBreak };
              })}
              entries={(day, periodId) => slots
                .filter((x) => x.day.toLowerCase() === day.toLowerCase() && x.period_number === periodId && x.session_type !== 'break')
                .map((x) => ({
                  name: x.subject_name, code: x.subject_code, lab: x.session_type?.toLowerCase().includes('lab'),
                  details: [target === 'class' ? ['Faculty', x.faculty_name] : ['Class', x.class_name], ['Room', x.room], ['Type', x.session_type]],
                }))}
            />
          </div>
        )}
      </div>
    </Layout>
  );
}
