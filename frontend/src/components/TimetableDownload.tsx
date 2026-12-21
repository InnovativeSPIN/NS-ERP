import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { notify } from '@/utils/dialog';

type Kind = 'class' | 'faculty';
type Format = 'pdf' | 'docx' | 'xlsx';

const OPTIONS: { format: Format; label: string; Icon: typeof FileText }[] = [
  { format: 'pdf', label: 'PDF', Icon: FileText },
  { format: 'docx', label: 'Word', Icon: FileText },
  { format: 'xlsx', label: 'Excel', Icon: FileSpreadsheet },
];

const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` });

const save = (blob: Blob, name: string) => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

/** One Download button: the college timetable sheet as PDF, Word or Excel. */
export function TimetableDownload({ kind, id, label = 'Download timetable' }: { kind: Kind; id: string | number; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const download = async (format: Format) => {
    setOpen(false);
    setBusy(true);
    try {
      const base = `/api/v1/timetable-display/report/${kind}/${id}`;
      if (format === 'pdf') {
        const res = await fetch(`${base}/sheet`, { headers: headers() });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || body.message || 'The timetable could not be downloaded');
        const { sheetPdf } = await import('@/utils/timetableSheetPdf');
        const doc = await sheetPdf(body.data);
        doc.save(`${String(body.data.fileName).replace(/[^\w .()-]+/g, '_')}.pdf`);
      } else {
        const res = await fetch(`${base}/file?format=${format}`, { headers: headers() });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'The timetable could not be downloaded');
        const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || `timetable.${format}`;
        save(await res.blob(), name);
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'The timetable could not be downloaded');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={box} className="relative inline-block">
      <button type="button" onClick={() => setOpen((v) => !v)} disabled={busy} aria-haspopup="menu" aria-expanded={open}
        className="inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-card px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/5 disabled:opacity-60">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        {label}
        <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 z-50 mt-1 w-40 overflow-hidden rounded-lg border bg-card shadow-lg">
          {OPTIONS.map(({ format, label: name, Icon }) => (
            <button key={format} type="button" role="menuitem" onClick={() => download(format)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-primary/5">
              <Icon className="h-4 w-4 text-primary" /> {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
