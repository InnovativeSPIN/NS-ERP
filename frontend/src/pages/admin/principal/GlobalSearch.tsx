// Search box in the top bar: students, faculty and support staff
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePortal } from './shared';
import { api } from '@/hooks/useLiveData';

type Hit = { kind: 'Student' | 'Faculty' | 'Support staff'; id: number; name: string; detail: string };

export default function GlobalSearch() {
  const navigate = useNavigate();
  const { to } = usePortal();
  const [text, setText] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);

  useEffect(() => {
    if (text.trim().length < 2) { setHits(null); return; }
    let current = true;
    const timer = setTimeout(() => {
      api(`/principal/search?q=${encodeURIComponent(text.trim())}`).then((r) => current && setHits(r.data)).catch(() => current && setHits([]));
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [text]);

  const go = (h: Hit) => {
    setText('');
    navigate(to(h.kind === 'Student' ? `students/${h.id}` : h.kind === 'Faculty' ? `faculty/${h.id}` : 'support-staff'));
  };

  return (
    <div className="relative min-w-0 flex-1 max-w-md" onKeyDown={(e) => e.key === 'Escape' && setText('')}>
      <input aria-label="Search the college" placeholder="Search name, roll number, phone…" value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm" />
      {hits && (
        <ul className="absolute left-0 right-0 top-full z-50 mt-1 max-h-96 overflow-y-auto rounded-md border bg-white shadow-xl">
          {hits.map((h) => (
            <li key={`${h.kind}-${h.id}`}>
              <button className="block w-full px-3 py-2 text-left text-sm hover:bg-rose-50" onClick={() => go(h)}>
                <span className="font-medium">{h.name}</span>
                <span className="ml-2 text-gray-500">{h.kind} · {h.detail}</span>
              </button>
            </li>
          ))}
          {!hits.length && <li className="px-3 py-2 text-sm text-gray-500">Nothing found.</li>}
        </ul>
      )}
    </div>
  );
}
