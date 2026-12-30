import { useEffect, useRef, useState } from 'react';
import { PenLine, Upload, Trash2 } from 'lucide-react';
import { ask } from '@/utils/dialog';

const URL_ = '/api/v1/staff-leave/signature';

// shrink the photo to signature size before it is sent
const toDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const src = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(1, 600 / img.width, 300 / img.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(src);
    resolve(canvas.toDataURL('image/png'));
  };
  img.onerror = () => { URL.revokeObjectURL(src); reject(new Error('That file is not a picture')); };
  img.src = src;
});

/** The digital signature of an HOD, Vice Principal or Principal; hidden for everyone else. */
export function SignatureCard() {
  const [image, setImage] = useState<string | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch(URL_).then((r) => r.json()).then((r) => { setImage(r?.data?.image || null); setAllowed(!!r?.data?.allowed); }).catch(() => {});
  }, []);

  const send = async (method: 'PUT' | 'DELETE', file?: File) => {
    setBusy(true);
    setMessage('');
    try {
      const body = file ? JSON.stringify({ image: await toDataUrl(file) }) : undefined;
      const res = await fetch(URL_, { method, body, headers: { 'Content-Type': 'application/json' } });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || json.message || 'Could not save the signature');
      setImage(json.data?.image || null);
      setMessage(file ? 'Signature saved.' : 'Signature removed.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not save the signature');
    } finally {
      setBusy(false);
    }
  };

  if (!allowed) return null;

  return (
    <section className="mt-6 rounded-2xl border bg-white p-5 shadow-sm text-gray-900">
      <h3 className="flex items-center gap-2 text-lg font-serif font-bold"><PenLine className="w-5 h-5" /> Digital Signature</h3>
      <p className="text-sm text-gray-500 mt-1">Sign on white paper, take a clear photo and upload it (PNG or JPG). It is printed on your forms.</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <div className="h-24 w-56 rounded-lg border border-dashed flex items-center justify-center bg-gray-50 overflow-hidden">
          {image ? <img src={image} alt="Your signature" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-gray-400">No signature yet</span>}
        </div>
        <div className="flex flex-col gap-2">
          <button type="button" disabled={busy} onClick={() => input.current?.click()} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#511414] text-white text-sm font-semibold disabled:opacity-50">
            <Upload className="w-4 h-4" /> {image ? 'Change signature' : 'Upload signature'}
          </button>
          {image && (
            <button type="button" disabled={busy} onClick={async () => await ask('Remove your signature?') && send('DELETE')} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-sm text-red-600 disabled:opacity-50">
              <Trash2 className="w-4 h-4" /> Remove
            </button>
          )}
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) send('PUT', f); }} />
      </div>
      {message && <p className="text-sm mt-2" role="status">{message}</p>}
    </section>
  );
}
