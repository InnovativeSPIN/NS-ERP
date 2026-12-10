import { AdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import TimetableView from '@/pages/admin/executive/TimeTable';
import TimetableEntry from './components/TimetableEntry';

// The Principal's view of Timetable Master, plus adding and bulk upload
export default function SuperAdminTimeTable() {
  return <TimetableView Layout={AdminLayout} title="Timetable" actions={(reload) => <TimetableEntry onSaved={reload} />} />;
}
