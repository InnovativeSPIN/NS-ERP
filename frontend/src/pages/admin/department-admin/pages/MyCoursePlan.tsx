import { MainLayout } from '@/pages/admin/department-admin/components/layout/MainLayout';
import MyCoursePlans from '@/components/coursePlan/MyCoursePlans';

export default function MyCoursePlan() {
  return (
    <MainLayout>
      <div className="p-4 md:p-6 bg-gray-50 min-h-screen">
        <MyCoursePlans />
      </div>
    </MainLayout>
  );
}
