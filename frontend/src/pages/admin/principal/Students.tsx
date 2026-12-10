// Overall nominal roll and the student profile browser: the same list, laid out two ways
import { useNavigate } from 'react-router-dom';
import { DataTable, Loading, Stat, Student, Title, useData, useFilters, usePortal } from './shared';

export function NominalRoll() {
  const navigate = useNavigate();
  const { hod, to } = usePortal();
  const [students] = useData<Student[]>('/principal/students');
  const { filtered, bar } = useFilters(students || [], [
    ['programme', 'Programme'], ['department', 'Department'], ['branch', 'Branch'], ['batch', 'Batch'], ['year', 'Year'],
    ['semester', 'Semester'], ['section', 'Section'], ['gender', 'Gender'], ['status', 'Status'],
  ]);
  if (!students) return <Loading />;
  return (
    <div className="space-y-5">
      <Title title={hod ? 'Department Nominal Roll' : 'Overall Student Nominal Roll'} about="Academic year 2026-27" />
      <div className="flex flex-wrap items-end gap-2">{bar}</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Total students" value={filtered.length} />
        <Stat label="UG students" value={filtered.filter((s) => s.programme !== 'M.E.').length} />
        <Stat label="PG students" value={filtered.filter((s) => s.programme === 'M.E.').length} />
        <Stat label="Active students" value={filtered.filter((s) => s.status === 'active').length} />
      </div>
      <DataTable
        name="Student nominal roll" rows={filtered} onRow={(s) => navigate(to(`students/${s.id}`))}
        columns={[['regNo', 'Register No.'], ['name', 'Student Name'], ['gender', 'Gender'], ['programme', 'Programme'], ['department', 'Department'], ['branch', 'Branch'], ['year', 'Year'], ['section', 'Section'], ['batch', 'Batch'], ['phone', 'Phone'], ['email', 'Email'], ['status', 'Status']]}
      />
    </div>
  );
}

export function StudentProfiles() {
  const navigate = useNavigate();
  const { to } = usePortal();
  const [students] = useData<Student[]>('/principal/students');
  const { filtered, bar, picked, setPicked } = useFilters(students || [], [['programme', 'Programme'], ['department', 'Department'], ['branch', 'Branch'], ['year', 'Year'], ['section', 'Section'], ['gender', 'Gender']]);
  if (!students) return <Loading />;
  const departments = [...new Set(students.map((s) => s.department))].sort();
  return (
    <div className="space-y-5">
      <Title title="Student Profiles" about="Choose a department, or search by name or roll number, then open a student." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
        {departments.map((d) => (
          <Stat key={d} label={d} value={students.filter((s) => s.department === d).length} active={picked.department === d}
            onClick={() => setPicked((p) => ({ ...p, department: p.department === d ? '' : d, branch: '', section: '' }))} />
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">{bar}</div>
      <DataTable
        name="Students" rows={filtered} onRow={(s) => navigate(to(`students/${s.id}`))}
        columns={[['rollNo', 'Roll No.'], ['name', 'Name'], ['department', 'Department'], ['branch', 'Branch'], ['year', 'Year'], ['section', 'Section'], ['gender', 'Gender'], ['phone', 'Phone']]}
      />
    </div>
  );
}
