import { useAuth } from '@/contexts/AuthContext';
import { HourAlterationPanel } from './HourAlterationPanel';

export default function HourAlterationPage() {
  const { authToken, user } = useAuth();
  return (
    <div className="space-y-4">
      <h1 className="font-serif text-2xl font-bold text-gray-900">Hour Alteration</h1>
      <HourAlterationPanel authToken={authToken} currentFacultyId={(user as any)?.faculty_id || Number(user?.id)} />
    </div>
  );
}
