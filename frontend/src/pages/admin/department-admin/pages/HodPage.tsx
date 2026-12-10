import { ReactNode } from 'react';
import { MainLayout } from '../components/layout/MainLayout';
import GlobalSearch from '@/pages/admin/principal/GlobalSearch';

export const HodPage = ({ children }: { children: ReactNode }) => (
  <MainLayout>
    <div className="mb-5 flex justify-end">
      <GlobalSearch />
    </div>
    {children}
  </MainLayout>
);
