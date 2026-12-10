import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';

const normalize = (role: unknown) =>
  String((role as any)?.role_name ?? role ?? '').toLowerCase().replace(/[-_ ]/g, '');

/** Shows a page only to the listed roles. The server enforces the same rules on the data. */
export default function RequireRole({ roles, children }: { roles?: string[]; children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  // /login sends an already signed-in person to their own home page
  if (!isAuthenticated || !user || (roles && !roles.map(normalize).includes(normalize(user.role)))) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}
