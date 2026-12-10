// Daily attendance: counts, class summary, hour-by-hour, and the names of who was present, absent or on duty.
// No percentages anywhere on this page (requirement of the approved layout).
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DataTable, Loading, Panel, Select, Stat, Student, Title, YEARS, button, field, shownDate, today, useData, useFilters, usePortal } from './shared';

export interface DayAttendance {
  date: string;
  lastMarked: string | null;
  students: Record<string, { status: string; classId: number; department: string; className: string; section: string; year: string }>;
}
export interface ClassDay { classId: number; department: string; strength: number; pendingPeriods: number; scheduledPeriods: number; firstHourStatus: string }

/** Every active student with the day's status; a marked student shows the class the hours were marked in. */
export const attendanceRows = (students: Student[], day: DayAttendance) => students
  .filter((s) => s.status === 'active' || day.students[s.id])
  .map((s) => ({ ...s, ...day.students[s.id], status: day.students[s.id]?.status || 'Not marked' }));

const FIRST_HOUR: Record<string, string> = { marked: 'Marked', pending: 'Pending', no_class: 'No first hour', no_schedule: '-' };

type Hour = { hour: number; code: string; subject: string; faculty: string; present: string | null; absent: string | null; od: string | null };

function Hours({ classId, date, name }: { classId: number; date: string; name: string }) {
  const [hours] = useData<Hour[]>(`/principal/attendance/hours?classId=${classId}&date=${date}`);
  return (
    <Panel title={`${name} – hour-wise`}>
      {!hours ? <Loading /> : (
        <DataTable
          name={`Hour-wise ${name}`} search={false} empty="Nothing is timetabled or marked for this class on this day."
          rows={hours.map((h) => ({ ...h, present: h.present ?? '-', absent: h.absent ?? '-', od: h.od ?? '-', state: h.present == null ? 'Not submitted' : 'Submitted' }))}
          columns={[['hour', 'Hour'], ['code', 'Code'], ['subject', 'Subject'], ['faculty', 'Faculty'], ['present', 'Present'], ['absent', 'Absent'], ['od', 'OD'], ['state', 'Status']]}
        />
      )}
    </Panel>
  );
}

export default function PrincipalAttendance() {
  const navigate = useNavigate();
  const { to } = usePortal();
  const [params] = useSearchParams();
  const [date, setDate] = useState(params.get('date') || today());
  const [type, setType] = useState('');
  const [status, setStatus] = useState(params.get('status') || '');
  const [selected, setSelected] = useState<number | null>(null);
  const [students] = useData<Student[]>('/principal/students');
  const [day] = useData<DayAttendance>(`/principal/attendance?date=${date}${type ? `&type=${type}` : ''}`);
  const [classes] = useData<{ yearSectionWise: ClassDay[] }>(`/principal/classes?date=${date}`);

  const rows = students && day ? attendanceRows(students, day) : [];
  const { filtered, bar } = useFilters(rows, [['programme', 'Programme'], ['department', 'Department'], ['branch', 'Branch'], ['year', 'Year'], ['section', 'Section'], ['gender', 'Gender']]);
  if (!students || !day) return <Loading />;

  const byClass = new Map<number, typeof rows>();
  for (const r of filtered) byClass.set(r.classId, [...(byClass.get(r.classId) || []), r]);
  const timetable = new Map((classes?.yearSectionWise || []).map((c) => [c.classId, c]));
  const summary = [...byClass].map(([classId, list]) => {
    const n = (s: string) => list.filter((r) => r.status === s).length;
    const t = timetable.get(classId);
    return {
      classId, programme: list[0].programme, department: list[0].department, year: list[0].year, section: list[0].section, total: list.length,
      present: n('Present'), absent: n('Absent'), od: n('OD'), notMarked: n('Not marked'),
      pending: t?.pendingPeriods ?? 0, firstHour: FIRST_HOUR[t?.firstHourStatus || 'no_schedule'],
    };
  }).sort((a, b) => (b.total - b.notMarked > 0 ? 1 : 0) - (a.total - a.notMarked > 0 ? 1 : 0)
    || a.department.localeCompare(b.department) || YEARS.indexOf(a.year) - YEARS.indexOf(b.year));

  const picked = summary.find((c) => c.classId === selected);
  const list = filtered.filter((r) => (!status || r.status === status) && (!selected || r.classId === selected));
  const n = (s: string) => filtered.filter((r) => r.status === s).length;
  const card = (label: string, value: string) => (
    <Stat label={label} value={n(value)} active={status === value} onClick={() => setStatus(status === value ? '' : value)} />
  );

  return (
    <div className="space-y-5">
      <Title title="Daily Attendance Monitoring" about={shownDate(date)} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-semibold text-gray-600">
          Date
          <input type="date" className={`${field} mt-1 block`} value={date} onChange={(e) => { if (e.target.value) { setDate(e.target.value); setSelected(null); } }} />
        </label>
        <Select label="Theory / Lab" value={type} options={['theory', 'lab']} onChange={setType} />
        {bar}
        {day.lastMarked && day.lastMarked !== date && <button className={button} onClick={() => setDate(day.lastMarked!)}>Last marked day ({shownDate(day.lastMarked)})</button>}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat label="Total students" value={filtered.length} onClick={() => setStatus('')} active={!status} />
        {card('Present', 'Present')}
        {card('Absent', 'Absent')}
        {card('OD', 'OD')}
        {card('Not marked', 'Not marked')}
        <Stat label="Classes not submitted" value={summary.filter((c) => c.pending > 0).length} />
      </div>

      <Panel title="Department / year / section summary – select a row to drill down">
        <DataTable
          name="Class attendance summary" rows={summary} search={false}
          onRow={(c) => setSelected(selected === c.classId ? null : c.classId)} selected={(c) => c.classId === selected}
          columns={[['programme', 'Programme'], ['department', 'Department'], ['year', 'Year'], ['section', 'Section'], ['total', 'Total'], ['present', 'Present'], ['absent', 'Absent'], ['od', 'OD'], ['notMarked', 'Not marked'], ['pending', 'Hours not submitted'], ['firstHour', 'First hour']]}
        />
      </Panel>

      {picked && <Hours classId={picked.classId} date={date} name={`${picked.department} – ${picked.year} Year${picked.section === '-' ? '' : ` – ${picked.section}`}`} />}

      <Panel
        title={`${status || 'All'} students${picked ? ` in ${picked.department} ${picked.year} Year` : ''} (${list.length})`}
        action={(
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Attendance status">
            {['', 'Present', 'Absent', 'OD', 'Not marked'].map((s) => (
              <button key={s} role="tab" aria-selected={status === s} className={status === s ? 'rounded-md bg-[#511414] px-3 py-1.5 text-sm text-white' : 'rounded-md border px-3 py-1.5 text-sm'} onClick={() => setStatus(s)}>{s || 'All'}</button>
            ))}
          </div>
        )}
      >
        <DataTable
          key={`${status}-${selected}`} name={`Attendance ${status || 'all'} ${date}`} rows={list}
          onRow={(r) => navigate(to(`students/${r.id}`))}
          columns={[['rollNo', 'Roll No.'], ['name', 'Name'], ['gender', 'Gender'], ['programme', 'Programme'], ['department', 'Department'], ['branch', 'Branch'], ['year', 'Year'], ['section', 'Section'], ['phone', 'Phone'], ['status', 'Status']]}
        />
      </Panel>
    </div>
  );
}
