import { scheduleFor } from '@/utils/periodTimes';
import { TimetableDownload } from "@/components/TimetableDownload";
import { TimetableChanges, type TimetableTarget } from '@/components/TimetableChanges';
import { WeekGrid, activityName } from '@/components/WeekGrid';
import { useClassBranch } from '@/components/BranchSelect';
import { useState, useEffect } from "react";
import { MainLayout } from "@/pages/admin/department-admin/components/layout/MainLayout";
import { motion } from "framer-motion";
import { Loader2, Calendar as CalendarIcon, RefreshCw } from "lucide-react";
import { toast } from "@/pages/admin/department-admin/components/ui/sonner";
import { useAuth } from "@/contexts/AuthContext";
import { formatPeriodTime } from "@/utils/periodTime";
import { dayColumns, breakIdList } from "@/utils/periodColumns";

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Formats a 24-hour time range (e.g. "09:30 - 10:20") into a 12-hour AM/PM format.
 */
const formatRangeTo12h = (rangeStr: string | null | undefined): string => {
  if (!rangeStr) return "";
  const parts = rangeStr.split(" - ");
  if (parts.length === 2) {
    return `${formatPeriodTime(parts[0])} - ${formatPeriodTime(parts[1])}`;
  }
  return rangeStr;
};

interface PeriodDisplay {
  id: number;
  label: string;
  time: string;
  isBreak: boolean;
}

// With breakIds: one class's day, column by period. Without: a teacher's day across classes, whose
// breaks may differ, so the columns are hour numbers with the usual breaks.
const getDynamicPeriods = (slots: any[], basePeriods: PeriodDisplay[] = [], breakIds?: number[], semester?: number): PeriodDisplay[] => {
  const merged = breakIds === undefined;
  const keyOf = (s: any): number => (merged && s.hourNo) || parseInt(s.hour || s.period_slot_id || s.period?.id, 10);
  const ids = new Set<number>(merged ? [] : basePeriods.map((p) => p.id));
  if (merged || !breakIds.length) [1, 2, 3, 4, 5, 6, 7].forEach((id) => ids.add(id));
  const used = new Set<number>(slots.map(keyOf).filter(Boolean));
  used.forEach((id) => ids.add(id));

  const periods = [...ids].sort((a, b) => a - b).map((id) => {
    const times = [...new Set(slots.filter((s) => keyOf(s) === id)
      .map((s) => [s.period?.startTime || s.start_time, s.period?.endTime || s.end_time])
      .filter(([start, end]) => start && end)
      .map(([start, end]) => `${start.substring(0, 5)} - ${end.substring(0, 5)}`))];
    // classes that meet at different times in the same hour: show no time rather than a wrong one
    const time = times.length === 1 ? times[0] : times.length || merged ? "" : (semester && scheduleFor(semester)[id]?.join(" - ")) || basePeriods.find((p) => p.id === id)?.time || "";
    const [startTime, endTime] = time.split(" - ");
    return { id, startTime, endTime };
  });

  const breakNames: Record<number, string> = {};
  slots.filter((s) => s.sessionType === "break" || s.session_type === "break").forEach((s) => { breakNames[keyOf(s)] = s.notes; });

  // a teacher's slots carry the year of study, whose later semester decides the same layout
  const semesters = semester ? [semester] : slots.map((s) => Number(s.year) * 2).filter(Boolean);

  return dayColumns(periods, breakIds || [], breakNames, used, semesters).map((column, index) => ({
    id: column.periodId ?? -(index + 1),
    label: column.label,
    time: column.startTime && column.endTime ? `${column.startTime} - ${column.endTime}` : "",
    isBreak: column.isBreak,
  }));
};

interface ClassSlot {
  id: number | string;
  subject: string;
  subject_code?: string;
  section: string;
  department: string;
  year: string | number;
  academicYear: string;
  faculty?: string;
  sessionType?: string;
  notes?: string;
  start_time?: string;
  end_time?: string;
  period_label?: string;
  room?: string;
  // Alteration overlay fields
  isAlteration?: boolean;
  originalFaculty?: string;
  substituteFaculty?: string;
  alterationEndDate?: string;
  leaveId?: number;
}

interface Faculty {
  faculty_id: number;
  Name: string;
}

interface Class {
  id: number;
  name: string;
  section: string;
}

type TimetableData = {
  [day: string]: {
    [hour: number]: ClassSlot[];
  };
};

const getSessionColor = (sessionType: string) => {
  switch (sessionType?.toLowerCase()) {
    case 'lab':
    case 'lab/practical':
      return 'bg-green-50 border-l-3 border-green-500 text-green-900';
    case 'project':
      return 'bg-purple-50 border-l-3 border-purple-500 text-purple-900';
    case 'tutorial':
      return 'bg-amber-50 border-l-3 border-amber-400 text-amber-900';
    case 'activity':
      return 'bg-yellow-50 border-l-3 border-yellow-500 text-yellow-900';
    case 'break':
      return 'bg-gray-50 border-l-3 border-gray-500 text-gray-900';
    case 'theory':
    default:
      return 'bg-blue-50 border-l-3 border-blue-500 text-blue-900';
  }
};

const TimetableTable = ({
  data,
  rawSlots = [],
  basePeriods = [],
  breakIds,
  semester,
  loading,
  error,
  onRefresh,
  showBreak = true,
  changesFor
}: {
  data: TimetableData;
  rawSlots?: any[];
  basePeriods?: PeriodDisplay[];
  breakIds?: number[];
  semester?: number;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  showBreak?: boolean;
  changesFor?: TimetableTarget;
}) => {
  let displayPeriods = getDynamicPeriods(rawSlots, basePeriods, breakIds, semester);
  
  if (!showBreak) {
    displayPeriods = displayPeriods.filter(period => {
      const lbl = (period.label || '').toLowerCase();
      return !period.isBreak && lbl !== 'lunch' && lbl !== 'break';
    });
  }

  const hasTimetableData = days.some((day) =>
    displayPeriods.some((period) => data[day]?.[period.id]?.length > 0)
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <span className="ml-3 text-muted-foreground">Loading timetable...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-12 text-center">
        <CalendarIcon className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
        <p className="text-muted-foreground text-lg">{error}</p>
        <button
          onClick={onRefresh}
          className="mt-4 inline-flex items-center gap-2 text-primary hover:underline text-sm"
        >
          <RefreshCw className="w-4 h-4" />
          Try Again
        </button>
      </div>
    );
  }

  if (!hasTimetableData) {
    return (
      <div className="py-12 text-center">
        <CalendarIcon className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
        <p className="text-muted-foreground text-lg">No timetable data available.</p>
      </div>
    );
  }

  const named = (x: { subject?: string }) => !!x.subject && x.subject !== 'Unknown';
  const shown = (x: any) => x.sessionType !== 'break' && (named(x) || !!x.notes);

  return (
    <WeekGrid
      changesFor={changesFor}
      days={days}
      periods={displayPeriods.map((p) => {
        const [start, end] = (p.time || '').split(' - ');
        const busy = days.some((day) => (data[day]?.[p.id] || []).some(shown));
        return { id: p.id, label: p.label, start, end, isBreak: p.isBreak && !busy };
      })}
      entries={(day, periodId) => (data[day]?.[periodId] || [])
        .filter(shown)
        .map((x) => ({
          ...(named(x) ? { name: x.subject, code: x.subject_code } : activityName(x.notes)), lab: x.sessionType?.toLowerCase().includes('lab'),
          details: [
            ['Faculty', x.faculty], ['Substitute', x.substituteFaculty], ['Instead of', x.originalFaculty],
            ['Class', [x.year && `Year ${x.year}`, x.section].filter(Boolean).join(' ')], ['Department', x.department],
            ['Room', x.room], ['Type', x.sessionType], ['Notes', x.notes],
          ],
        }))}
    />
  );
};

export default function Timetable() {
  const { inBranch, branchFilter } = useClassBranch();
  const { user, authToken } = useAuth();

  // My Timetable state
  const [myTimetable, setMyTimetable] = useState<TimetableData>({});
  const [myRawSlots, setMyRawSlots] = useState<any[]>([]);

  // Faculty Timetable state
  const [facultyTimetable, setFacultyTimetable] = useState<TimetableData>({});
  const [facultyRawSlots, setFacultyRawSlots] = useState<any[]>([]);
  const [facultyList, setFacultyList] = useState<Faculty[]>([]);
  const [selectedFaculty, setSelectedFaculty] = useState<string>("");

  // Class Timetable state
  const [classTimetable, setClassTimetable] = useState<TimetableData>({});
  const [classRawSlots, setClassRawSlots] = useState<any[]>([]);
  const [classBreakIds, setClassBreakIds] = useState<number[]>([]);
  const [classSemester, setClassSemester] = useState<number>();
  const [classList, setClassList] = useState<Class[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>("");

  // General state
  const [activeTab, setActiveTab] = useState<"my" | "faculty" | "class">("my");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Base Master Period Slots state (fetched real-time from backend database)
  const [basePeriods, setBasePeriods] = useState<PeriodDisplay[]>([]);

  const token = authToken || localStorage.getItem("authToken");

  const fetchMasterPeriodSlots = async () => {
    try {
      const response = await fetch("/api/v1/timetable-display/period-slots", {
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
          "Content-Type": "application/json",
        },
      });
      if (response.ok) {
        const resData = await response.json();
        if (resData.success && Array.isArray(resData.data) && resData.data.length > 0) {
          const fetched: PeriodDisplay[] = resData.data.map((ps: any) => ({
            id: ps.id,
            label: ps.label,
            time: ps.startTime && ps.endTime ? `${ps.startTime} - ${ps.endTime}` : "",
            isBreak: !!ps.isBreak,
          }));
          setBasePeriods(fetched);
        }
      }
    } catch (err) {
      console.error("Error fetching master period slots:", err);
    }
  };
  const deptDisplay = user?.department
    ? typeof user.department === "object"
      ? (user.department as any).short_name || user.department
      : user.department
    : "";

  // Format timetable data from API response dynamically (legacy flat-array format)
  const formatTimetableData = (apiData: any[]): TimetableData => {
    const formatted: TimetableData = {};
    days.forEach((day) => {
      formatted[day] = {};
    });

    apiData.forEach((slot: any) => {
      const dayKey = slot.day ? slot.day.trim() : "";
      const hourKey = parseInt(slot.hourNo || slot.hour || slot.period_slot_id || slot.period?.id, 10);
      const day = days.find((d) => d === dayKey);

      if (day && !isNaN(hourKey)) {
        if (!formatted[day][hourKey]) {
          formatted[day][hourKey] = [];
        }
        // Support both legacy flat format and new enriched format
        const subjectObj = slot.subject;
        const facultyObj = slot.faculty;
        const alteration = slot.alteration;

        formatted[day][hourKey].push({
          id: slot.id || Math.random(),
          subject: (typeof subjectObj === 'object' ? subjectObj?.name : subjectObj) || slot.subject_name || "Unknown",
          subject_code: (typeof subjectObj === 'object' ? subjectObj?.code : slot.subject_code) || "N/A",
          section: slot.section || "",
          department: slot.department || "",
          year: slot.year || "",
          academicYear: slot.academicYear || "",
          faculty: (typeof facultyObj === 'object' ? facultyObj?.name : facultyObj) || slot.faculty_name || "",
          sessionType: slot.sessionType || slot.session_type || "",
          notes: slot.notes || "",
          start_time: slot.period?.startTime || slot.start_time || "",
          end_time: slot.period?.endTime || slot.end_time || "",
          period_label: slot.period?.label || slot.period_label || "",
          room: slot.room || "",
          isAlteration: slot.isAlteration || false,
          originalFaculty: alteration?.originalFacultyName || "",
          substituteFaculty: alteration?.substituteFacultyName || "",
          alterationEndDate: alteration?.leaveEndDate || "",
          leaveId: alteration?.leaveId || undefined,
        });
      }
    });
    return formatted;
  };

  // Fetch My Timetable (Department Admin's personal timetable if they're faculty)
  const fetchMyTimetable = async () => {
    try {
      console.log("[TIMETABLE] Fetching my timetable...");
      const response = await fetch("/api/v1/timetable-display/my-timetable", {
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
          "Content-Type": "application/json",
        },
      });

      console.log("[TIMETABLE] My timetable response status:", response.status);

      // Handle 304 Not Modified - server is returning empty body
      if (response.status === 304) {
        console.log("[TIMETABLE] Got 304 Not Modified for my timetable - clearing cache issue");
        setMyRawSlots([]);
        setMyTimetable({});
        return;
      }

      const data = await response.json();
      console.log("[TIMETABLE] My timetable data - success:", data.success, "slots:", data.timetable?.length || 0);

      if (data.success && data.timetable && data.timetable.length > 0) {
        console.log("[TIMETABLE] Found my timetable with", data.timetable.length, "slots");
        setMyRawSlots(data.timetable);
        setMyTimetable(formatTimetableData(data.timetable));
      } else {
        // Fallback: If user is faculty/department-admin, try fetching by their faculty ID
        if (user?.id && (user?.role === 'faculty' || user?.role === 'department-admin')) {
          console.log("[TIMETABLE] Trying fallback fetch using faculty ID:", user.id);
          try {
            const fallbackResponse = await fetch(`/api/v1/timetable/admin/faculty-timetable/${user.id}`, {
              headers: {
                Authorization: token ? `Bearer ${token}` : "",
                "Content-Type": "application/json",
              },
            });

            if (fallbackResponse.ok) {
              const fallbackData = await fallbackResponse.json();
              console.log("[TIMETABLE] Fallback faculty timetable received, slots:", fallbackData.timetable?.length || 0);

              if (fallbackData.success && fallbackData.timetable && fallbackData.timetable.length > 0) {
                console.log("[TIMETABLE] Found timetable via fallback with", fallbackData.timetable.length, "slots");
                setMyRawSlots(fallbackData.timetable);
                setMyTimetable(formatTimetableData(fallbackData.timetable));
              } else {
                console.log("[TIMETABLE] No timetable found in fallback");
                setMyRawSlots([]);
                setMyTimetable({});
              }
            }
          } catch (fallbackErr) {
            console.error("[TIMETABLE] Fallback fetch error:", fallbackErr);
            setMyRawSlots([]);
            setMyTimetable({});
          }
        } else {
          console.log("[TIMETABLE] No personal timetable found (not a faculty)");
          setMyRawSlots([]);
          setMyTimetable({});
        }
      }
    } catch (err) {
      console.error("Error fetching my timetable:", err);
      setMyRawSlots([]);
      setMyTimetable({});
    }
  };

  // Fetch Faculty List
  const fetchFacultyList = async () => {
    try {
      // Get department ID from auth context - try multiple field names
      const departmentId = user?.department_id || user?.departmentId;

      console.log("[TIMETABLE] User full object keys:", Object.keys(user || {}));
      console.log("[TIMETABLE] Fetching faculty list for department_id:", departmentId);

      // Build URL with department filter - only active faculty
      let url = "/api/v1/faculty?limit=1000&status=active";
      if (departmentId) {
        url += `&department=${departmentId}`;
        console.log("[TIMETABLE] Filtering by department_id");
      } else {
        console.log("[TIMETABLE] No department_id found - will show all faculty from institution");
      }

      console.log("[TIMETABLE] Faculty list URL:", url);

      const response = await fetch(url, {
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
          "Content-Type": "application/json",
        },
      });

      console.log("[TIMETABLE] Faculty list response status:", response.status);

      // Handle 304 Not Modified
      if (response.status === 304) {
        console.log("[TIMETABLE] Got 304 Not Modified for faculty list");
        setFacultyList([]);
        return;
      }

      const data = await response.json();
      console.log("[TIMETABLE] Faculty list data received, count:", data.data?.length || 0);

      if (data.success && Array.isArray(data.data)) {
        // Filter out the current logged-in user from the faculty list
        const filteredFaculty = data.data.filter(
          (faculty: any) => faculty.faculty_id !== user?.id
        );
        console.log("[TIMETABLE] After filtering current user, count:", filteredFaculty.length);

        console.log("[TIMETABLE] Setting faculty list with", filteredFaculty.length, "faculty members");
        setFacultyList(filteredFaculty);

        // Auto-select first faculty if list is not empty
        if (filteredFaculty.length > 0 && !selectedFaculty) {
          setSelectedFaculty(String(filteredFaculty[0].faculty_id));
          console.log("[TIMETABLE] Auto-selected first faculty:", filteredFaculty[0].faculty_id);
        } else if (filteredFaculty.length === 0) {
          console.log("[TIMETABLE] No other faculty available in department");
          setSelectedFaculty("");
        }
      } else {
        console.warn("[TIMETABLE] No valid faculty data received");
        setFacultyList([]);
      }
    } catch (err) {
      console.error("Error fetching faculty list:", err);
      setFacultyList([]);
    }
  };

  // Fetch Faculty Timetable
  const fetchFacultyTimetable = async (facultyId: string) => {
    if (!facultyId) {
      setFacultyRawSlots([]);
      setFacultyTimetable({});
      return;
    }
    try {
      const response = await fetch(`/api/v1/timetable/admin/faculty-timetable/${facultyId}`, {
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
          "Content-Type": "application/json",
        },
      });
      const data = await response.json();
      if (data.success && data.timetable) {
        setFacultyRawSlots(data.timetable);
        setFacultyTimetable(formatTimetableData(data.timetable));
      } else {
        setFacultyRawSlots([]);
        setFacultyTimetable({});
      }
    } catch (err) {
      console.error("Error fetching faculty timetable:", err);
      setFacultyRawSlots([]);
      setFacultyTimetable({});
    }
  };

  // Fetch Class List
  const fetchClassList = async () => {
    try {
      const departmentId = user?.department_id || user?.departmentId;
      let url = "/api/v1/classes?active_timetable=1";
      if (departmentId) {
        url += `&department_id=${departmentId}`;
      }

      const response = await fetch(url, {
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
          "Content-Type": "application/json",
        },
      });

      // Handle 304 Not Modified
      if (response.status === 304) {
        console.log("[TIMETABLE] Got 304 Not Modified for class list");
        setClassList([]);
        return;
      }

      const data = await response.json();
      if (data.success && Array.isArray(data.data)) {
        setClassList(data.data);
        if (data.data.length > 0 && !selectedClass) {
          setSelectedClass(String(data.data[0].id));
        }
      }
    } catch (err) {
      console.error("Error fetching class list:", err);
    }
  };

  // Fetch Class Timetable — uses the new /view/:classId endpoint with alteration overlay
  const fetchClassTimetable = async (classId: string) => {
    if (!classId) {
      setClassRawSlots([]);
      setClassTimetable({});
      return;
    }
    try {
      const today = new Date().toISOString().split('T')[0];
      const response = await fetch(`/api/v1/timetable-display/view/${classId}?date=${today}`, {
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
          "Content-Type": "application/json",
        },
      });
      const data = await response.json();
      if (data.success && Array.isArray(data.slots) && data.slots.length > 0) {
        // New enriched format: data.slots has period/faculty/subject as objects
        setClassRawSlots(data.slots.map((s: any) => ({
          ...s,
          period_slot_id: s.period?.id,
          start_time: s.period?.startTime,
          end_time: s.period?.endTime,
          period_label: s.period?.label,
          slot_type: s.period?.slotType,
        })));
        setClassTimetable(formatTimetableData(data.slots));
        setClassBreakIds(breakIdList(data.timetableMaster?.breakPeriodIds));
        setClassSemester(Number(data.timetableMaster?.semester) || undefined);
      } else {
        setClassRawSlots([]);
        setClassTimetable({});
      }
    } catch (err) {
      console.error("Error fetching class timetable:", err);
      setClassRawSlots([]);
      setClassTimetable({});
    }
  };

  // Load initial data
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        setLoading(true);
        setError(null);
        await Promise.all([
          fetchMasterPeriodSlots(),
          fetchMyTimetable(),
          fetchFacultyList(),
          fetchClassList()
        ]);
      } catch (err) {
        console.error("Error loading data:", err);
        setError("Failed to load timetable data");
        toast.error("Failed to load timetable data");
      } finally {
        setLoading(false);
      }
    };
    loadInitialData();
  }, []);

  // Handle faculty selection change
  useEffect(() => {
    if (selectedFaculty && activeTab === "faculty") {
      fetchFacultyTimetable(selectedFaculty);
    }
  }, [selectedFaculty, activeTab]);

  // Handle class selection change
  useEffect(() => {
    if (selectedClass && activeTab === "class") {
      fetchClassTimetable(selectedClass);
    }
  }, [selectedClass, activeTab]);

  const handleTabChange = (tab: "my" | "faculty" | "class") => {
    setActiveTab(tab);
    if (tab === "faculty" && selectedFaculty) {
      fetchFacultyTimetable(selectedFaculty);
    } else if (tab === "class" && selectedClass) {
      fetchClassTimetable(selectedClass);
    }
  };

  return (
    <MainLayout>
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-6"
      >
        <div>
          <h1 className="page-header font-serif">Department Timetable</h1>
          {deptDisplay && (
            <p className="text-muted-foreground -mt-4">
              Department: {deptDisplay}
            </p>
          )}
        </div>
      </motion.div>

      {/* Tab Navigation */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="mb-6"
      >
        <div className="flex gap-2 border-b border-border">
          <button
            onClick={() => handleTabChange("my")}
            className={`px-4 py-2 font-medium transition-colors ${activeTab === "my"
              ? "text-primary border-b-2 border-primary -mb-0.5"
              : "text-muted-foreground hover:text-foreground"
              }`}
          >
            My Timetable
          </button>
          <button
            onClick={() => handleTabChange("faculty")}
            className={`px-4 py-2 font-medium transition-colors ${activeTab === "faculty"
              ? "text-primary border-b-2 border-primary -mb-0.5"
              : "text-muted-foreground hover:text-foreground"
              }`}
          >
            Faculty Timetable
          </button>
          <button
            onClick={() => handleTabChange("class")}
            className={`px-4 py-2 font-medium transition-colors ${activeTab === "class"
              ? "text-primary border-b-2 border-primary -mb-0.5"
              : "text-muted-foreground hover:text-foreground"
              }`}
          >
            Class Timetable
          </button>
        </div>
      </motion.div>

      {/* Tab Content */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="bg-card border border-border rounded-lg p-6 shadow-sm"
      >
        {/* My Timetable */}
        {activeTab === "my" && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="text-lg font-semibold">My Personal Timetable</h2>
              <TimetableDownload kind="faculty" id="me" />
              <TimetableChanges kind="faculty" id="me" />
            </div>
            {Object.keys(myTimetable).length === 0 || !days.some((day) =>
              Object.keys(myTimetable[day] || {}).some((hour) => myTimetable[day]?.[parseInt(hour)]?.length > 0)
            ) ? (
              <div className="py-12 text-center">
                <CalendarIcon className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground text-lg mb-2">
                  {user?.role === "department-admin"
                    ? "You are a Department Admin without a faculty record."
                    : "No personal timetable found."}
                </p>
                {user?.role === "department-admin" && (
                  <p className="text-muted-foreground text-sm">
                    View faculty or class timetables using the tabs above.
                  </p>
                )}
              </div>
            ) : (
              <TimetableTable
                changesFor={{ kind: 'faculty', id: 'me' }}
                data={myTimetable}
                rawSlots={myRawSlots}
                basePeriods={basePeriods}
                loading={loading}
                error={error}
                onRefresh={fetchMyTimetable}
                showBreak={true}
              />
            )}
          </div>
        )}

        {/* Faculty Timetable */}
        {activeTab === "faculty" && (
          <div>
            <h2 className="text-lg font-semibold mb-4">
              Faculty Timetable
              {selectedFaculty && facultyList.length > 0 && (
                <span className="ml-2 text-base font-normal text-muted-foreground">
                  - {facultyList.find(f => String(f.faculty_id) === selectedFaculty)?.Name || ""}
                </span>
              )}
            </h2>

            {/* Faculty Filter */}
            <div className="mb-6">
              <label className="block text-sm font-medium mb-2">Select Faculty</label>
              <select
                value={selectedFaculty}
                onChange={(e) => setSelectedFaculty(e.target.value)}
                className="w-full max-w-xs border border-border rounded-lg px-3 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">Select a faculty...</option>
                {facultyList.map((faculty) => (
                  <option key={faculty.faculty_id} value={faculty.faculty_id}>
                    {faculty.Name}
                  </option>
                ))}
              </select>
            </div>

            {selectedFaculty && <div className="mb-4 space-y-3"><TimetableDownload kind="faculty" id={selectedFaculty} /><TimetableChanges kind="faculty" id={selectedFaculty} /></div>}

            {selectedFaculty ? (
              <TimetableTable
                changesFor={{ kind: 'faculty', id: selectedFaculty }}
                data={facultyTimetable}
                rawSlots={facultyRawSlots}
                basePeriods={basePeriods}
                loading={loading}
                error={error}
                onRefresh={() => fetchFacultyTimetable(selectedFaculty)}
                showBreak={true}
              />
            ) : (
              <div className="py-12 text-center">
                <CalendarIcon className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground">
                  {facultyList.length === 0
                    ? "No other faculty members in your department"
                    : "Please select a faculty to view their timetable"}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Class Timetable */}
        {activeTab === "class" && (
          <div>
            <h2 className="text-lg font-semibold mb-4">Class Timetable</h2>

            {/* Class Filter */}
            <div className="mb-6">
              <label className="block text-sm font-medium mb-2">Select Class</label>
              <div className="mb-2">{branchFilter}</div>
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="w-full max-w-xs border border-border rounded-lg px-3 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">Select a class...</option>
                {classList.filter((c) => inBranch(c.id)).map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}{cls.section ? ` - ${cls.section}` : ""}
                  </option>
                ))}
              </select>
            </div>

            {selectedClass && <div className="mb-4 space-y-3"><TimetableDownload kind="class" id={selectedClass} /><TimetableChanges kind="class" id={selectedClass} /></div>}

            {selectedClass ? (
              <TimetableTable
                changesFor={{ kind: 'class', id: selectedClass }}
                data={classTimetable}
                rawSlots={classRawSlots}
                basePeriods={basePeriods}
                breakIds={classBreakIds}
                semester={classSemester}
                loading={loading}
                error={error}
                onRefresh={() => fetchClassTimetable(selectedClass)}
                showBreak={true}
              />
            ) : (
              <div className="py-12 text-center">
                <CalendarIcon className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground">
                  {classList.length ? "Please select a class to view their timetable" : "No timetable is activated. Activate one in Timetable Master and it will show here."}
                </p>
              </div>
            )}
          </div>
        )}
      </motion.div>
    </MainLayout>
  );
}


