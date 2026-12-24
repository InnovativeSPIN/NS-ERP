import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { notify } from '@/utils/dialog';

const MAX_MB = 5;

/** A file box that shows the document being read, then being uploaded when `progress` is given (0 to 100). */
export function FileField({ file, onPick, progress, required, accept, className }: {
  file: File | null; onPick: (file: File | null) => void; progress: number | null; required?: boolean; accept: string; className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [read, setRead] = useState(0);
  useEffect(() => {
    if (!file) { if (input.current) input.current.value = ''; return; }
    let current = true;
    setRead(0);
    // the bar moves with the file, and never so fast that it cannot be seen
    Promise.all([file.arrayBuffer(), new Promise((r) => setTimeout(r, 50))]).then(() => { if (current) setRead(90); return new Promise((r) => setTimeout(r, 700)); })
      .then(() => { if (current) setRead(100); })
      .catch(() => { if (current) { onPick(null); void notify('The file could not be read. Choose it again.'); } });
    return () => { current = false; };
  }, [file]); // eslint-disable-line react-hooks/exhaustive-deps
  const sending = progress !== null;
  const percent = sending ? progress : read;
  const ready = !sending && read === 100;
  const size = file && (file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`);
  return (
    <div>
      <input ref={input} type="file" required={required} accept={accept} disabled={sending} className={className}
        onChange={(e) => {
          const picked = e.target.files?.[0] || null;
          if (picked && picked.size > MAX_MB * 1024 * 1024) { e.target.value = ''; onPick(null); void notify(`The file must be ${MAX_MB} MB or less.`); return; }
          onPick(picked);
        }} />
      {file && (
        <div className="mt-2 rounded-lg border bg-gray-50 p-2 text-xs text-gray-700" role="status">
          <p className="flex items-center gap-2">
            {ready ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-700" /> : <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#511414]" />}
            <span className="min-w-0 flex-1 truncate font-semibold">{file.name} ({size})</span>
            <span>{ready ? 'Attached' : sending ? (percent === 100 ? 'Uploaded, saving...' : `Uploading ${percent}%`) : 'Loading...'}</span>
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-label="Document upload" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div className={`h-full rounded-full transition-all duration-700 ${ready ? 'bg-green-600' : 'bg-[#511414]'}`} style={{ width: `${percent}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}
