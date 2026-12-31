import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { notify } from '@/utils/dialog';

interface Member { rollNumber: string | null; lab_group: string | null }

/** "1-30, 35" from the roll numbers at the end of the register numbers of one batch; other roll numbers in full. */
function ranges(members: Member[]) {
  const rolls = members.map((m) => String(m.rollNumber ?? '').trim()).filter(Boolean);
  const all = [...new Set(rolls.filter((r) => /^\d+$/.test(r)).map((r) => Number(r.slice(-3))))].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < all.length; i++) {
    const from = all[i];
    while (all[i + 1] === all[i] + 1) i++;
    out.push(from === all[i] ? `${from}` : `${from}-${all[i]}`);
  }
  return [...out, ...rolls.filter((r) => !/^\d+$/.test(r))].join(', ');
}

/** The two batches of a class whose hour has two subjects, typed as roll numbers. */
export function BatchSplit({ classId, open, onClose }: { classId: number; open: boolean; onClose: () => void }) {
  const [batchA, setBatchA] = useState('');
  const [batchB, setBatchB] = useState('');
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !classId) return;
    setError('');
    fetch(`/api/v1/attendance/lab-batches/${classId}`).then((r) => r.json()).then((body) => {
      const members: Member[] = body.data ?? [];
      setTotal(members.length);
      setBatchA(ranges(members.filter((m) => m.lab_group === 'A')));
      setBatchB(ranges(members.filter((m) => m.lab_group === 'B')));
      if (!body.success) setError(body.error || body.message || 'Could not read the students');
    }).catch(() => setError('Could not read the students'));
  }, [open, classId]);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/v1/attendance/lab-batches', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ classId, batchA, batchB }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || body.message || 'Could not save the batches');
      onClose();
      await notify(body.message);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save the batches'); } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Batch split</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">
          This class has two subjects in one hour. Type the roll numbers of each batch ({total} students), for example 1-30 and 31-60.
          Each staff member marks attendance only for their own batch.
        </p>
        {([['First batch (first subject)', batchA, setBatchA, '1-30'], ['Second batch (second subject)', batchB, setBatchB, '31-60']] as const).map(([label, value, set, hint]) => (
          <label key={label} className="block text-sm font-medium">
            {label}
            <input value={value} onChange={(e) => set(e.target.value)} placeholder={hint} className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
          </label>
        ))}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Later</Button>
          <Button onClick={save} disabled={busy || !batchA.trim() || !batchB.trim()}>Save batches</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
