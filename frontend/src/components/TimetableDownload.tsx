import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';

type Kind = 'class' | 'faculty';

export function TimetableDownload({ kind, id, label = 'Download timetable' }: { kind: Kind; id: string | number; label?: string }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/timetable-display/report/${kind}/${id}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || body.message || 'The timetable could not be downloaded');
      // the Word library is loaded only when someone downloads
      await (await import('@/utils/timetableReport')).downloadTimetable(kind, body.data);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'The timetable could not be downloaded');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={download} disabled={busy}
      className="inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-card px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/5 disabled:opacity-60">
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
      {label}
    </button>
  );
}
