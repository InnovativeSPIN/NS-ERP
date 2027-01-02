import { ReactNode } from 'react';
import { MainLayout } from '../components/layout/MainLayout';
import GlobalSearch from '@/pages/admin/principal/GlobalSearch';
import { useAuth } from '@/contexts/AuthContext';

export const HodPage = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  return (
    <MainLayout>
      {/* the office and library heads have no students or staff to look up */}
      {!user?.office_only && (
        <div className="mb-5 flex justify-end">
          <GlobalSearch />
        </div>
      )}
      {children}
    </MainLayout>
  );
};
