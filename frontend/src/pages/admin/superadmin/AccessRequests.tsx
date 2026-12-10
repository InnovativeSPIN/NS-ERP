import { useState } from 'react';
import { AdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import { api, useLiveData } from '@/hooks/useLiveData';

interface Request {
  id: number; hod: string; department: string; reason: string;
  status: string; createdAt: string; decidedBy: string | null; expiresAt: string | null;
}

export default function AccessRequests() {
  const [requests, reload] = useLiveData<Request[]>('/past-access', []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const decide = async (id: number, action: 'approve' | 'reject') => {
    setBusy(true);
    setError('');
    try {
      await api(`/past-access/${id}`, { method: 'PUT', body: JSON.stringify({ action }) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the decision');
    } finally {
      reload();
      setBusy(false);
    }
  };

  const waiting = requests.filter((r) => r.status === 'pending');
  const decided = requests.filter((r) => r.status !== 'pending');
  const title = (r: Request) => `${r.hod} (${r.department} HOD) → past semesters of all ${r.department} students`;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Access Requests</h1>
            <p className="text-muted-foreground">HODs asking to view past semesters of their department's students. An approval lasts 24 hours.</p>
          </div>
          <button type="button" onClick={reload} className="rounded-lg border bg-white px-4 py-2 text-sm font-medium text-gray-800">Refresh</button>
        </div>

        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <section className="space-y-3 rounded-xl border bg-white p-4 shadow-sm">
          <h2 className="font-bold text-gray-900">Waiting ({waiting.length})</h2>
          {!waiting.length && <p className="text-sm text-gray-500">No requests are waiting.</p>}
          {waiting.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <div>
                <p className="font-semibold text-gray-900">{title(r)}</p>
                <p className="text-gray-500">{r.reason} · {new Date(r.createdAt).toLocaleString()}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => decide(r.id, 'approve')} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-50">Approve for 1 day</button>
                <button type="button" disabled={busy} onClick={() => decide(r.id, 'reject')} className="rounded-lg border bg-white px-4 py-2 font-medium text-red-600 disabled:opacity-50">Reject</button>
              </div>
            </div>
          ))}
        </section>

        <section className="space-y-3 rounded-xl border bg-white p-4 shadow-sm">
          <h2 className="font-bold text-gray-900">Decided</h2>
          {!decided.length && <p className="text-sm text-gray-500">Nothing decided yet.</p>}
          {decided.map((r) => (
            <div key={r.id} className="rounded-lg border p-3 text-sm">
              <p className="font-semibold text-gray-900">{title(r)}</p>
              <p className="text-gray-500">
                {r.status}{r.decidedBy && ` · by ${r.decidedBy}`}
                {r.status === 'approved' && r.expiresAt && ` · open until ${new Date(r.expiresAt).toLocaleString()}`} · {r.reason}
              </p>
            </div>
          ))}
        </section>
      </div>
    </AdminLayout>
  );
}
