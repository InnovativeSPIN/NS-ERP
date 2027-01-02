import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

/** The server's notice (the ERP is closed today), on the pages seen before signing in. */
export default function LockNotice() {
  const { pathname } = useLocation();
  const [message, setMessage] = useState('');
  const shown = ['/', '/login', '/forgot-password'].includes(pathname);

  useEffect(() => {
    if (shown) fetch('/api/v1/app/notice').then((r) => r.json()).then((b) => setMessage(b.message || '')).catch(() => setMessage(''));
  }, [shown]);

  if (!shown || !message) return null;
  return <div role="alert" className="fixed inset-x-0 top-0 z-40 bg-amber-300 px-4 py-3 text-center text-sm font-semibold text-gray-900 shadow">{message}</div>;
}
