import { useState } from 'react';
import { api } from '@/hooks/useLiveData';

export interface PastAccess { granted: boolean; status: 'pending' | 'approved' | 'rejected' | 'expired' | null; expiresAt: string | null }

/** Shown to a department head: ask for one day's view of earlier semesters of the department's students. */
export default function PastAccessPanel({ access, onRequested }: { access: PastAccess; onRequested?: () => void }) {
  const [status, setStatus] = useState(access.status);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (access.granted) {
    return (
      <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
        Past semesters of all your department's students are open to view until {new Date(access.expiresAt as string).toLocaleString()}.
      </p>
    );
  }

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await api('/past-access', { method: 'POST', body: JSON.stringify({ reason }) });
      setStatus('pending');
      setAsking(false);
      onRequested?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-gray-800">
      <p>
        Only current semesters are shown.{' '}
        {status === 'pending' ? 'Your request is waiting for the Super Admin.'
          : status === 'rejected' ? 'Your last request was rejected.'
          : status === 'expired' ? 'Your last one-day permission has ended.'
          : 'Viewing past semesters needs the Super Admin\'s permission, which covers your department for one day.'}
      </p>
      {status !== 'pending' && !asking && (
        <button type="button" onClick={() => setAsking(true)} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground">
          Request past semester access
        </button>
      )}
      {asking && (
        <div className="space-y-2">
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} aria-label="Reason for the request"
            placeholder="Why do you need to see the past semesters?" className="block w-full rounded-md border border-gray-300 bg-white px-3 py-2" />
          <div className="flex gap-2">
            <button type="button" disabled={busy || !reason.trim()} onClick={send} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-50">
              {busy ? 'Sending…' : 'Send request'}
            </button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className="rounded-lg border bg-white px-4 py-2 font-medium">Cancel</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-red-600">{error}</p>}
    </div>
  );
}
