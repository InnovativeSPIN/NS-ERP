import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { normalizeImageUrl } from '@/utils/imageUrl';
import { Button } from '@/pages/admin/superadmin/components/ui/button';

export const initials = (name?: string) =>
  (name || '?').replace(/^\s*((mr|mrs|ms|dr|prof)(\.|\s)\s*)+/i, '').split(/[\s.]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');

/** The signed-in person's photo, or null. A missing file counts as no photo. */
export function useOwnPhoto() {
  const { user } = useAuth();
  const url = normalizeImageUrl(user?.avatar);
  const [broken, setBroken] = useState<string | null>(null);
  const src = url && !url.endsWith('default-student.png') && url !== broken ? url : null;
  return { src, onError: () => setBroken(url), name: user?.name };
}

/** Shows the own profile photo with buttons to add, change and remove it. */
export default function ProfilePhotoControl() {
  const { updateUserData } = useAuth();
  const { src, onError, name } = useOwnPhoto();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  useEffect(() => setMessage(null), [name]);

  const save = async (init: RequestInit, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch('/api/v1/auth/avatar', init);
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) throw new Error(result?.error || result?.message || 'Could not save the photo');
      updateUserData({ avatar: result.data || '' });
      setMessage({ text: done, failed: false });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Could not save the photo', failed: true });
    } finally {
      setBusy(false);
    }
  };

  const upload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // the same file can be picked again after removing it
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    save({ method: 'POST', body }, 'Photo saved');
  };

  return (
    <div className="flex flex-col items-center gap-3 mb-4">
      <div className="w-32 h-32 rounded-full bg-gradient-to-br from-primary to-secondary flex items-center justify-center overflow-hidden border-4 border-white shadow-lg">
        {src
          ? <img src={src} alt="Profile photo" onError={onError} className="w-full h-full object-cover" />
          : <span className="text-3xl font-bold text-white">{initials(name)}</span>}
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={upload} className="hidden" aria-label="Choose profile photo" />
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
          <Upload className="w-4 h-4 mr-1" /> {src ? 'Change photo' : 'Add photo'}
        </Button>
        {src && (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => save({ method: 'DELETE' }, 'Photo removed')}>
            <Trash2 className="w-4 h-4 mr-1" /> Remove
          </Button>
        )}
      </div>
      {message && <p role="status" className={`text-xs ${message.failed ? 'text-destructive' : 'text-muted-foreground'}`}>{message.text}</p>}
    </div>
  );
}
