import { lazy, Suspense, useEffect, useState } from 'react';
import AccountProfile from '@/components/common/AccountProfile';
import { AdminLayout } from '@/pages/admin/executive/components/layout/AdminLayout';

const StaffProfile = lazy(() => import('@/pages/admin/executive/Profile'));

/** Someone with a staff record (Principal, Vice Principal) gets the staff profile; an office login gets the account one. */
export default function OwnProfile() {
  const [isStaff, setIsStaff] = useState<boolean | null>(null);
  useEffect(() => {
    fetch('/api/v1/faculty/me/profile')
      .then((r) => r.json())
      .then((r) => setIsStaff(!!r?.data?.faculty_id))
      .catch(() => setIsStaff(false));
  }, []);
  if (isStaff === null) return null;
  return isStaff ? <Suspense fallback={null}><StaffProfile /></Suspense> : <AdminLayout><AccountProfile /></AdminLayout>;
}
