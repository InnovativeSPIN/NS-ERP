import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { AdminLayout } from '@/pages/admin/executive/components/layout/AdminLayout';

export default function SecretaryAccount() {
  const { user } = useAuth();
  const rows = [['Name', user?.name], ['Email', user?.email], ['Role', user?.role === 'vice-principal' ? 'Vice Principal' : 'Secretary']];
  return (
    <AdminLayout>
      <div className="max-w-xl space-y-6">
        <h1 className="text-2xl font-bold text-foreground">Profile</h1>
        <dl className="rounded-xl border bg-card p-6 space-y-4">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-medium text-foreground break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <Link to="/admin/change-password" className="inline-block rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
          Change Password
        </Link>
      </div>
    </AdminLayout>
  );
}
