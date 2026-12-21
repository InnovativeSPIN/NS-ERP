import { useCallback, useEffect, useState } from 'react';
import { ask } from '@/utils/dialog';

type Row = {
  id: number; register_no: string; name: string; department: string | null; class_name: string | null; semester: number | null;
  batch: string | null; reason: string | null; tc_date: string; issued_by: string; issued_by_role: string | null;
};

const token = () => localStorage.getItem('authToken');
const th = 'px-3 py-2 font-semibold text-left whitespace-nowrap';
const td = 'px-3 py-2 align-top';

// Students who left with a Transfer Certificate: they are off every roster, and this list keeps who they were.
export default function TransferCertificates() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [canIssue, setCanIssue] = useState(false);
  const [error, setError] = useState('');
  const [registerNo, setRegisterNo] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/v1/transfer-certificates', { headers: { Authorization: `Bearer ${token()}` } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) return setError(json.error || 'Could not load the list');
    setRows(json.data);
    setCanIssue(Boolean(json.canIssue));
  }, []);
  useEffect(() => { load(); }, [load]);

  const issue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!await ask(`Issue a Transfer Certificate to ${registerNo.trim()}? The student leaves every list and can no longer sign in.`)) return;
    setBusy(true);
    setError('');
    const res = await fetch('/api/v1/transfer-certificates', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      body: JSON.stringify({ registerNo: registerNo.trim(), reason }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !json.success) return setError(json.error || 'Could not issue the certificate');
    setRegisterNo('');
    setReason('');
    load();
  };

  return (
    <div className="p-4 md:p-6 space-y-4">
      <h1 className="text-xl font-bold">Transfer Certificates</h1>
      {canIssue && (
        <form onSubmit={issue} className="flex flex-wrap items-end gap-2 rounded-lg border bg-white p-3">
          <label className="text-sm">Register number
            <input required value={registerNo} onChange={(e) => setRegisterNo(e.target.value)} className="mt-1 block w-52 rounded-md border px-2 py-1.5" />
          </label>
          <label className="text-sm flex-1 min-w-48">Reason (optional)
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className="mt-1 block w-full rounded-md border px-2 py-1.5" />
          </label>
          <button disabled={busy} className="rounded-lg bg-[#511414] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Issue TC</button>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {rows === null ? <p className="text-sm text-gray-500">Loading...</p> : rows.length === 0 ? <p className="text-sm text-gray-500">No Transfer Certificates yet.</p> : (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50"><tr>
              {['Date', 'Register no.', 'Name', 'Department', 'Class', 'Batch', 'Reason', 'Issued by'].map((h) => <th key={h} className={th}>{h}</th>)}
            </tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className={td}>{new Date(r.tc_date).toLocaleDateString('en-IN')}</td>
                <td className={td}>{r.register_no}</td><td className={td}>{r.name}</td><td className={td}>{r.department}</td>
                <td className={td}>{r.class_name}{r.semester ? ` (Sem ${r.semester})` : ''}</td><td className={td}>{r.batch}</td>
                <td className={td}>{r.reason}</td><td className={td}>{r.issued_by}</td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
