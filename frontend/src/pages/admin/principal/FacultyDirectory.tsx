import { useNavigate } from 'react-router-dom';
import { DataTable, Faculty, Loading, Stat, Title, useData, useFilters, usePortal } from './shared';

export default function FacultyDirectory() {
  const navigate = useNavigate();
  const { to } = usePortal();
  const [faculty] = useData<Faculty[]>('/principal/faculty');
  const { filtered, bar } = useFilters(faculty || [], [
    ['department', 'Department'], ['designation', 'Designation'], ['qualification', 'Qualification'], ['status', 'Employment status'], ['type', 'Type'], ['gender', 'Gender'],
  ]);
  if (!faculty) return <Loading />;
  return (
    <div className="space-y-5">
      <Title title="Faculty Directory" about="Open a row to see the full profile." />
      <div className="flex flex-wrap items-end gap-2">{bar}</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Total faculty" value={filtered.length} />
        <Stat label="Departments" value={new Set(filtered.map((f) => f.department)).size} />
        <Stat label="Active faculty" value={filtered.filter((f) => f.status !== 'Inactive').length} />
        <Stat label="Inactive faculty" value={filtered.filter((f) => f.status === 'Inactive').length} />
      </div>
      <DataTable
        name="Faculty directory" rows={filtered} onRow={(f) => navigate(to(`faculty/${f.id}`))}
        columns={[['code', 'Faculty ID'], ['name', 'Faculty Name'], ['department', 'Department'], ['designation', 'Designation'], ['qualification', 'Qualification'], ['phone', 'Phone'], ['email', 'Email'], ['status', 'Status']]}
      />
    </div>
  );
}
