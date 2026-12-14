import { MainLayout } from '@/pages/faculty/components/layout/MainLayout';
import MyCoursePlans from '@/components/coursePlan/MyCoursePlans';
import { CourseTemplates } from '@/components/common/CourseTemplates';

export default function CoursePlan() {
  return (
    <MainLayout>
      <CourseTemplates />
      <MyCoursePlans />
    </MainLayout>
  );
}
