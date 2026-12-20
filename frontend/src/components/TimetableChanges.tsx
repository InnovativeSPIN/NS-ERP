import { useEffect, useState } from 'react';

export type TimetableTarget = { kind: 'class' | 'faculty'; id: string | number };
export type Change = { date: string; periodSlotId: number; periodLabel: string; className: string; subject: string; original: string; substitute: string; mine: boolean };

/** Approved leave cover still to come. It appears on approval and goes when the leave is cancelled. */
export function useTimetableChanges(target?: TimetableTarget) {
  const { kind, id } = target || {};
  const [rows, setRows] = useState<Change[]>([]);
  useEffect(() => {
    let live = true;
    setRows([]);
    if (!id) return;
    fetch(`/api/v1/timetable-display/changes/${kind}/${id}`, { headers: { Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` } })
      .then((res) => res.json())
      .then((json) => { if (live && Array.isArray(json.data)) setRows(json.data); })
      .catch(() => {});
    return () => { live = false; };
  }, [kind, id]);
  return rows;
}

export function TimetableChanges({ kind, id }: TimetableTarget) {
  const rows = useTimetableChanges({ kind, id });
  if (!rows.length) return null;
  return (
    <section className="w-full rounded-lg border border-amber-300 bg-amber-50 p-3">
      <h3 className="text-sm font-bold text-amber-900">Changes for approved leave</h3>
      <ul className="mt-1 space-y-1 text-sm text-gray-800">
        {rows.map((r, i) => (
          <li key={i}>
            <span className="font-semibold">{new Date(`${r.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, period {r.periodLabel}</span>
            {' · '}{r.className} · {r.subject}: {r.mine ? <>you take it for {r.original}</> : <>{r.substitute} takes it for {r.original}</>}
          </li>
        ))}
      </ul>
    </section>
  );
}
