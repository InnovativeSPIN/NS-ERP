import { StaffLeaveOverview } from '@/components/staffLeave/StaffLeave';
// The first page of the executive panel: the Principal dashboard; the Secretary keeps the earlier one
import { lazy, Suspense } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { AdminLayout } from './components/layout/AdminLayout';
import PrincipalDashboard from '@/pages/admin/principal/Dashboard';

const SecretaryDashboard = lazy(() => import('./Dashboard'));

export default function PrincipalHome() {
  const { user } = useAuth();
  if (user?.role === 'secretary') return <Suspense fallback={null}><SecretaryDashboard /></Suspense>;
  return <AdminLayout><PrincipalDashboard /><StaffLeaveOverview /></AdminLayout>;
}
