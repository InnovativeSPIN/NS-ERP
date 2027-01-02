import { AdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import { useLiveData } from '@/hooks/useLiveData';

interface Feedback { id: number; name: string; user_role: string; department: string | null; rating: number; message: string; platform: string; createdAt: string }

const FACES = ['😡', '🙁', '😐', '🙂', '😍'];

export default function Feedback() {
  const [rows] = useLiveData<Feedback[]>('/ispin/feedback', []);
  return (
    <AdminLayout>
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Feedback</h1>
          <p className="text-muted-foreground">What people told ispin, newest first.</p>
        </div>
        {!rows.length && <p className="rounded-xl border bg-white p-6 text-center text-muted-foreground">No feedback yet.</p>}
        {rows.map((f) => (
          <article key={f.id} className="flex gap-3 rounded-xl border bg-white p-4 shadow-sm">
            <span className="text-3xl" aria-label={`${f.rating} out of 5`}>{FACES[f.rating - 1]}</span>
            <div className="min-w-0">
              <p className="font-semibold text-gray-900">{f.name} <span className="text-xs font-normal text-gray-500">{[f.user_role, f.department, f.platform].filter(Boolean).join(' · ')}</span></p>
              {f.message && <p className="whitespace-pre-wrap break-words text-sm text-gray-700">{f.message}</p>}
              <p className="text-xs text-gray-500">{new Date(f.createdAt).toLocaleString()}</p>
            </div>
          </article>
        ))}
      </div>
    </AdminLayout>
  );
}
