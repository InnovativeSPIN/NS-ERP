// Which classes are running right now (own class for a student, the department's for staff).
import { poll } from '@/utils/poll';
import { useEffect } from 'react';
import { useLiveData } from '@/hooks/useLiveData';
import { formatPeriodTime } from '@/utils/periodTime';

interface Live { classId: number; className: string; subject: string | null; code: string | null; faculty: string | null; room: string | null; start: string; end: string }

export function LiveClasses({ className = '' }: { className?: string }) {
  const [classes, reload] = useLiveData<Live[] | null>('/timetable-display/live', null);
  useEffect(() => {
    return poll(reload, 60000);
  }, [reload]);
  if (!classes) return null;
  return (
    <section aria-label="Live classes" className={`rounded-2xl border bg-white p-4 shadow-sm ${className}`}>
      <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900">
        <span className={`h-2.5 w-2.5 rounded-full ${classes.length ? 'animate-pulse bg-green-500' : 'bg-gray-300'}`} />
        Live classes now
      </h2>
      {!classes.length ? (
        <p className="mt-2 text-sm text-gray-500">No class is running right now.</p>
      ) : (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {classes.map((c, i) => (
            <li key={i} className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm">
              <p className="font-semibold text-gray-900">{c.className}</p>
              <p className="text-gray-800">{c.subject || c.code}</p>
              <p className="text-xs text-gray-600">
                {[c.faculty && `Staff: ${c.faculty}`, c.room, `${formatPeriodTime(c.start)} – ${formatPeriodTime(c.end)}`].filter(Boolean).join(' · ')}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
