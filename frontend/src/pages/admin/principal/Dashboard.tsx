// College-wide view: strength by gender, department, year and section, the day's attendance, and what is coming up
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { executiveTitle } from '@/utils/executiveTitle';
import { DataTable, Faculty, Loading, Panel, Select, Stat, Student, Title, YEARS, button, field, shownDate, today, useData, usePortal } from './shared';
import { DayAttendance, ClassDay, attendanceRows } from './Attendance';

type Events = { events: { event_date: string; title: string; category: string }[]; holidays: { date: string; name: string }[] };

const GROUPS = {
  'Department': ['programme', 'department'],
  'Department and year': ['programme', 'department', 'year'],
  'Department, year and section': ['programme', 'department', 'year', 'section'],
} as const;

// its own component so an HOD's page never asks for the college-wide list
function SupportStat({ onClick }: { onClick: () => void }) {
  const [support] = useData<{ status: string }[]>('/support-staff');
  return <Stat label="Support staff" value={support ? support.filter((s) => s.status === 'active').length : '…'} hint="Whole college" onClick={onClick} />;
}

export default function PrincipalDashboard() {
  const { hod, to } = usePortal();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [date, setDate] = useState(today());
  const [department, setDepartment] = useState('');
  const [group, setGroup] = useState<keyof typeof GROUPS>(hod ? 'Department, year and section' : 'Department');
  const [students] = useData<Student[]>('/principal/students');
  const [day] = useData<DayAttendance>(`/principal/attendance?date=${date}`);
  const [classes] = useData<{ yearSectionWise: ClassDay[] }>(`/principal/classes?date=${date}`);
  const [faculty] = useData<Faculty[]>('/principal/faculty');
  const [calendar] = useData<Events>('/principal/events');

  if (!students || !day) return <Loading />;

  const rows = attendanceRows(students, day).filter((r) => !department || r.department === department);
  const strength = students.filter((s) => s.status === 'active' && (!department || s.department === department));
  const count = <T,>(list: T[], test: (x: T) => boolean) => list.filter(test).length;
  const pending = (classes?.yearSectionWise || []).filter((c) => c.strength > 0 && c.pendingPeriods > 0 && (!department || c.department === department));

  const open = (path: string, query: Record<string, string>) =>
    navigate(`${to(path)}?${new URLSearchParams(Object.entries(query).filter(([, v]) => v))}`);

  const keys: readonly string[] = GROUPS[group];
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = keys.map((k) => (r as any)[k]).join('|');
    groups.set(key, [...(groups.get(key) || []), r]);
  }
  // an M.E. course shares its parent department's id; show the course itself
  const ME: Record<string, string> = { CSE: 'M.E. CSE', CIVIL: 'M.E. ST', ECE: 'M.E. EST', MECH: 'M.E. MFE' };
  const breakdown = [...groups.values()].map((list) => ({
    programme: list[0].programme, department: (list[0].programme === 'M.E.' && ME[list[0].department]) || list[0].department, year: list[0].year, section: list[0].section,
    total: list.length,
    boys: count(list, (r) => r.gender === 'Male'),
    girls: count(list, (r) => r.gender === 'Female'),
    unknown: count(list, (r) => r.gender === 'Not recorded'),
    ...(group === 'Department' ? Object.fromEntries(YEARS.map((y) => [y, count(list, (r) => r.year === y)])) : {}),
    present: count(list, (r) => r.status === 'Present'),
    absent: count(list, (r) => r.status === 'Absent'),
    od: count(list, (r) => r.status === 'OD'),
    ...(group === 'Department' ? { pending: count(pending, (c) => c.department === list[0].department) } : {}),
  })).sort((a, b) => a.programme.localeCompare(b.programme) || a.department.localeCompare(b.department) || YEARS.indexOf(a.year) - YEARS.indexOf(b.year) || a.section.localeCompare(b.section));

  const columns = [
    ['programme', 'Programme'], ['department', 'Department'], ...(keys.includes('year') ? [['year', 'Year']] : []), ...(keys.includes('section') ? [['section', 'Section']] : []),
    ['total', 'Total'], ['boys', 'Boys'], ['girls', 'Girls'],
    ...(group === 'Department' ? YEARS.map((y) => [y, `${y} Year`]) : []),
    ['present', 'Present'], ['absent', 'Absent'], ['od', 'OD'], ...(group === 'Department' ? [['pending', 'Classes not submitted']] : []),
  ] as [keyof (typeof breakdown)[number], string][];

  const byYear = YEARS.map((y) => {
    const list = strength.filter((s) => s.year === y);
    return { year: `${y} Year`, total: list.length, boys: count(list, (s) => s.gender === 'Male'), girls: count(list, (s) => s.gender === 'Female'), unknown: count(list, (s) => s.gender === 'Not recorded') };
  });

  const upcoming = [
    ...(calendar?.events || []).map((e) => ({ date: e.event_date, activity: e.title, category: e.category })),
    ...(calendar?.holidays || []).map((h) => ({ date: h.date, activity: h.name, category: 'Holidays' })),
  ].filter((e) => e.date >= today()).sort((a, b) => a.date.localeCompare(b.date));
  const week = new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-CA');
  const thisWeek = upcoming.filter((e) => e.date <= week).length;
  const marked = count(rows, (r) => r.status !== 'Not marked');

  return (
    <div className="space-y-5">
      <Title title={hod ? 'Department Overview' : `${executiveTitle(user)} Dashboard`} about={`Welcome, ${user?.name}. Academic year 2026-27.`}>
        {!hod && <Select label="Department" value={department} options={[...new Set(students.map((s) => s.department))].sort()} onChange={setDepartment} />}
        <label className="text-xs font-semibold text-gray-600">
          Date
          <input type="date" className={`${field} mt-1 block`} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </label>
        {day.lastMarked && day.lastMarked !== date && <button className={button} onClick={() => setDate(day.lastMarked!)}>Last marked day ({shownDate(day.lastMarked)})</button>}
      </Title>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Total students" value={strength.length} hint="Active" onClick={() => open('nominal-roll', { department })} />
        <Stat label="Boys" value={count(strength, (s) => s.gender === 'Male')} onClick={() => open('nominal-roll', { department, gender: 'Male' })} />
        <Stat label="Girls" value={count(strength, (s) => s.gender === 'Female')} onClick={() => open('nominal-roll', { department, gender: 'Female' })} />
        <Stat label="Present" value={count(rows, (r) => r.status === 'Present')} hint={shownDate(date)} onClick={() => open('attendance', { date, department, status: 'Present' })} />
        <Stat label="Absent" value={count(rows, (r) => r.status === 'Absent')} hint={shownDate(date)} onClick={() => open('attendance', { date, department, status: 'Absent' })} />
        <Stat label="On duty (OD)" value={count(rows, (r) => r.status === 'OD')} hint={shownDate(date)} onClick={() => open('attendance', { date, department, status: 'OD' })} />
        <Stat label="Classes not submitted" value={pending.length} hint={shownDate(date)} onClick={() => open('attendance', { date, department })} />
        <Stat label="Teaching staff" value={faculty ? count(faculty, (f) => f.status !== 'Inactive' && f.type === 'Teaching' && (!department || f.department === department)) : '…'} onClick={() => open('faculty', { department, type: 'Teaching' })} />
        {!hod && <SupportStat onClick={() => navigate(to('support-staff'))} />}
        <Stat label="Attendance marked for" value={marked} hint="students" />
        <Stat label="Events this week" value={thisWeek} onClick={() => navigate(to('planner'))} />
      </div>

      <Panel
        title="Students and attendance"
        action={(
          <select aria-label="Group by" className={field} value={group} onChange={(e) => setGroup(e.target.value as keyof typeof GROUPS)}>
            {Object.keys(GROUPS).map((g) => <option key={g} value={g}>By {g.toLowerCase()}</option>)}
          </select>
        )}
      >
        <DataTable
          name="Student strength and attendance" columns={columns} rows={breakdown} search={false}
          onRow={(r) => open('attendance', { date, department: r.department, ...(keys.includes('year') ? { year: r.year } : {}), ...(keys.includes('section') ? { section: r.section } : {}) })}
        />
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Year-wise strength">
          <DataTable name="Year-wise strength" rows={byYear} search={false} exports={false} columns={[['year', 'Year'], ['total', 'Total'], ['boys', 'Boys'], ['girls', 'Girls']]} />
        </Panel>
        <Panel title="Examination snapshot">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="IA1 pass rate" value="Coming soon" onClick={() => navigate(to('ia-results'))} />
            <Stat label="Semester pass rate" value="Coming soon" onClick={() => navigate(to('semester-results'))} />
          </div>
          <p className="mt-3 text-sm text-gray-500">Marks will come from MarkHub once it is connected.</p>
        </Panel>
        <Panel title="Calendar – upcoming" action={<button className={button} onClick={() => navigate(to('planner'))}>Open planner</button>}>
          <DataTable name="Upcoming activities" rows={upcoming.slice(0, 6).map((e) => ({ ...e, date: shownDate(e.date) }))} search={false} exports={false} empty="No upcoming activities." columns={[['date', 'Date'], ['activity', 'Activity'], ['category', 'Category']]} />
        </Panel>
        <Panel title="Alerts">
          <ul className="list-disc space-y-2 pl-5 text-sm text-gray-700">
            {pending.length > 0 && <li>Attendance submission is pending in {pending.length} classes.</li>}
            {marked === 0 && <li>No attendance is marked for {shownDate(date)}.</li>}
            {thisWeek > 0 && <li>{thisWeek} upcoming activities in the next 7 days.</li>}
            {!pending.length && marked > 0 && !thisWeek && <li>Nothing needs attention.</li>}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
