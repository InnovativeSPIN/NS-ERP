import { useEffect, useState } from 'react';
import { AdminLayout } from '@/pages/admin/superadmin/components/layout/AdminLayout';
import { api, useLiveData } from '@/hooks/useLiveData';

interface Group { departmentId: number; department: string; batch: string; semester: number; students: number }
interface Candidate { id: number; rollNumber: string; name: string; className: string | null; attendance: number | null; minimumAttendance?: number; arrears: number; unpublishedMarks: number; pendingLeaves: number }
interface Preview { departmentId: number; department: string; batch: string; semester: number; toSemester: number; toYear: number; graduating: boolean; academicYear: string; students: Candidate[] }
interface Run { id: number; department: string; batch: string; fromSemester: number; toSemester: number; status: 'done' | 'undone'; performedBy: string; createdAt: string; undoneBy: string | null; promoted: number; graduated: number; detained: number; undoneStudents: number }
interface RunStudent { id: number; rollNumber: string; name: string; outcome: string; undoneAt: string | null }
interface PendingUndo { run: Run; student?: RunStudent; warnings?: string[] }
// several groups at once: what may be promoted, who is left alone, and the latest such promotion
interface BulkGroup extends Group { toSemester: number; graduating: boolean; unpublishedMarks: number; pendingLeaves: number }
interface Left extends Group { reason: 'promoted' | 'semester'; batchSemester: number }
interface Bulk { groups: BulkGroup[]; left: Left[] }
interface LastBulk { at: string; by: string; groups: number }

const button = 'rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50';
const primary = `${button} bg-primary text-primary-foreground`;
const secondary = `${button} border bg-white text-gray-800`;
const keyOf = (g: Group) => `${g.departmentId}|${g.batch}|${g.semester}`;
const yearOf = (semester: number) => Math.ceil(semester / 2);
const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];
// Anna University regulations by the year a batch started
const REGULATIONS = [[2025, 'R2025'], [2021, 'R2021'], [2017, 'R2017'], [2013, 'R2013']] as const;
const regulationOf = (batch: string) => REGULATIONS.find(([from]) => Number(batch.slice(0, 4)) >= from)?.[1] ?? 'Earlier';
// a two-year batch is an M.E. batch
const programmeOf = (batch: string) => { const [a, b] = batch.split('-').map(Number); return b - a === 2 ? 'PG' : 'UG'; };
const filterClass = 'mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2';

export default function Promotion() {
  const [groups, reloadGroups] = useLiveData<Group[]>('/promotions/groups', []);
  const [runs, reloadRuns] = useLiveData<Run[]>('/promotions', []);
  const [choice, setChoice] = useState('');
  const [regulation, setRegulation] = useState('');
  const [semester, setSemester] = useState('');
  const [programme, setProgramme] = useState('');
  const [year, setYear] = useState('');
  const [department, setDepartment] = useState('');
  const [bulk, reloadBulk] = useLiveData<Bulk | null>('/promotions/all', null);
  const [lastBulk, reloadLastBulk] = useLiveData<LastBulk | null>('/promotions/all/last', null);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [undoAsk, setUndoAsk] = useState<string[] | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [runStudents, setRunStudents] = useState<RunStudent[]>([]);
  const [pending, setPending] = useState<PendingUndo | null>(null);

  const loadPreview = (key: string) => {
    setPreview(null);
    setConfirming(false);
    if (!key) return;
    const [departmentId, batch, semester] = key.split('|');
    api(`/promotions/preview?departmentId=${departmentId}&batch=${batch}&semester=${semester}`)
      .then((r) => { setPreview(r.data); setSelected(new Set(r.data.students.map((s: Candidate) => s.id))); })
      .catch((e) => setMessage({ ok: false, text: e.message }));
  };
  useEffect(() => loadPreview(choice), [choice]);

  const refresh = () => { reloadGroups(); reloadRuns(); reloadBulk(); reloadLastBulk(); setExpanded(null); };

  const promote = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const { data } = await api('/promotions', { method: 'POST', body: JSON.stringify({ departmentId: preview.departmentId, batch: preview.batch, semester: preview.semester, promoteIds: [...selected] }) });
      setMessage({ ok: true, text: `${data.promoted} student(s) ${preview.graduating ? 'graduated' : 'promoted'}, ${data.detained} stayed. You can undo this below.` });
      setChoice(''); // clears the list: those students have moved
      refresh();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Promotion failed' });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  // The first request stops with warnings if anything was recorded since; the second one carries confirm: true
  const undo = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/promotions/${pending.run.id}/undo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentIds: pending.student ? [pending.student.id] : undefined, confirm: Boolean(pending.warnings) }),
      });
      const body = await res.json();
      if (res.status === 409) { setPending({ ...pending, warnings: body.warnings }); return; }
      if (!body.success) throw new Error(body.error || 'Undo failed');
      setMessage({ ok: true, text: `Undone: ${body.data.restored} student(s) restored.` });
      setPending(null);
      loadPreview(choice); // restored students show up in the open list again
      refresh();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Undo failed' });
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  const promoteAll = async () => {
    setBusy(true);
    try {
      const { data } = await api('/promotions/all', {
        method: 'POST',
        body: JSON.stringify({ groups: chosen.map(({ departmentId, batch, semester, students }) => ({ departmentId, batch, semester, students })) }),
      });
      setMessage({ ok: true, text: `${data.promoted} student(s) promoted and ${data.graduated} graduated, in ${data.groups} group(s). You can undo this below.` });
      setRegulation(''); // nobody may be left under these filters
      setProgramme('');
      setYear('');
      setDepartment('');
      setSemester('');
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Promotion failed' });
    } finally {
      refresh();
      setBusy(false);
      setConfirmingAll(false);
    }
  };

  const undoLast = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/promotions/all/undo', {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: Boolean(undoAsk?.length) }),
      });
      const body = await res.json();
      if (res.status === 409 && body.warnings) { setUndoAsk(body.warnings); return; }
      if (!body.success) throw new Error(body.error || 'Undo failed');
      setUndoAsk(null);
      setMessage({ ok: true, text: `Undone: ${body.data.restored} student(s) restored.` });
      loadPreview(choice);
      refresh();
    } catch (e) {
      setUndoAsk(null);
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Undo failed' });
    } finally {
      setBusy(false);
    }
  };

  const showStudents = async (runId: number) => {
    if (expanded === runId) return setExpanded(null);
    const { data } = await api(`/promotions/${runId}/students`);
    setRunStudents(data);
    setExpanded(runId);
  };

  const toggle = (id: number) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
    setConfirming(false);
  };
  const matches = (g: Group) => (!regulation || regulationOf(g.batch) === regulation)
    && (!department || g.department === department) && (!semester || g.semester === Number(semester))
    && (!programme || programmeOf(g.batch) === programme) && (!year || yearOf(g.semester) === Number(year));
  // "overall" promotion needs at least one of these, so a stray click cannot move the whole college
  const picked = Boolean(regulation || programme || year);
  const chosenLabel = [regulation, programme, year && `Year ${year}`].filter(Boolean).join(' · ');
  const statusOf = (g: Group) => {
    if (bulk?.groups.some((x) => keyOf(x) === keyOf(g))) return 'Ready to promote';
    const held = bulk?.left.find((x) => keyOf(x) === keyOf(g));
    if (!bulk) return '…';
    if (!held) return 'Course finished';
    return held.reason === 'promoted' ? 'Already promoted in the last 30 days' : `Check: most of the batch is in semester ${held.batchSemester}`;
  };
  const shownGroups = groups.filter(matches);
  const departments = [...new Set(groups.map((g) => g.department))].sort();
  // every regulation with students studying; the table below says who can move
  const regulations = [...new Set(groups.map((g) => regulationOf(g.batch)))].sort();
  const chosen = picked ? (bulk?.groups || []).filter(matches) : [];
  const left = picked ? (bulk?.left || []).filter(matches) : [];
  const sum = (list: Group[]) => list.reduce((t, g) => t + g.students, 0);
  const graduating = sum(chosen.filter((g) => g.graduating));
  const unpublished = chosen.reduce((t, g) => t + g.unpublishedMarks, 0);
  const leaves = chosen.reduce((t, g) => t + g.pendingLeaves, 0);
  // changing a filter closes the open list, so nobody is promoted from a hidden group
  const filter = (set: (value: string) => void, value: string) => { set(value); setMessage(null); setChoice(''); setConfirmingAll(false); };
  const staying = preview ? preview.students.length - selected.size : 0;
  const move = preview && (preview.graduating
    ? `semester ${preview.semester} → graduated`
    : `semester ${preview.semester} → ${preview.toSemester}, year ${yearOf(preview.semester)} → ${preview.toYear}`);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Student Promotion</h1>
          <p className="text-muted-foreground">Promote a batch when its semester has actually ended. Every promotion can be undone.</p>
        </div>

        {message && (
          <p role="status" className={`rounded-lg border p-3 text-sm ${message.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{message.text}</p>
        )}

        <section className="space-y-3 rounded-xl border bg-white p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <label className="block text-sm font-medium text-gray-700">
              Programme
              <select value={programme} onChange={(e) => filter(setProgramme, e.target.value)} className={filterClass}>
                <option value="">UG and PG</option>
                <option value="UG">UG (B.E. / B.Tech)</option>
                <option value="PG">PG (M.E.)</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Year
              <select value={year} onChange={(e) => filter(setYear, e.target.value)} className={filterClass}>
                <option value="">All years</option>
                {[1, 2, 3, 4].map((y) => <option key={y} value={y}>Year {y}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Regulation
              <select value={regulation} onChange={(e) => filter(setRegulation, e.target.value)} className={filterClass}>
                <option value="">All regulations</option>
                {regulations.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Department
              <select value={department} onChange={(e) => filter(setDepartment, e.target.value)} className={filterClass}>
                <option value="">All departments</option>
                {departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Semester
              <select value={semester} onChange={(e) => filter(setSemester, e.target.value)} className={filterClass}>
                <option value="">All semesters</option>
                {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
              </select>
            </label>
          </div>

          <label className="block text-sm font-medium text-gray-700">
            One group only (optional, to keep some students back)
            <select value={choice} onChange={(e) => { setMessage(null); setConfirmingAll(false); setChoice(e.target.value); }} className="mt-1 block w-full max-w-md rounded-md border border-gray-300 bg-white px-3 py-2">
              <option value="">All groups matching the filters</option>
              {shownGroups.map((g) => <option key={keyOf(g)} value={keyOf(g)}>{g.department} · {g.batch} ({regulationOf(g.batch)}) · Semester {g.semester} ({g.students} students)</option>)}
            </select>
          </label>
          {groups.length > 0 && !shownGroups.length && <p className="text-sm text-gray-500">No active students match these filters.</p>}

          {!choice && shownGroups.length > 0 && (
            <div className="max-h-96 overflow-auto rounded-lg border">
              <table className="w-full min-w-[640px] whitespace-nowrap text-left text-sm">
                <thead className="sticky top-0 bg-gray-50 text-xs text-gray-500">
                  <tr>{['S.No', 'Department', 'Programme', 'Batch', 'Regulation', 'Year', 'Semester', 'Students', 'Status'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {[...shownGroups].sort((a, b) => b.batch.localeCompare(a.batch) || a.department.localeCompare(b.department)).map((g, i) => (
                    <tr key={keyOf(g)} className="border-t">
                      <td className="px-3 py-2">{i + 1}</td>
                      <td className="px-3 py-2">{g.department}</td>
                      <td className="px-3 py-2">{programmeOf(g.batch)}</td>
                      <td className="px-3 py-2">{g.batch}</td>
                      <td className="px-3 py-2">{regulationOf(g.batch)}</td>
                      <td className="px-3 py-2">{yearOf(g.semester)}</td>
                      <td className="px-3 py-2">{g.semester}</td>
                      <td className="px-3 py-2">{g.students}</td>
                      <td className={`px-3 py-2 ${statusOf(g) === 'Ready to promote' ? 'font-semibold text-green-700' : 'text-gray-500'}`}>{statusOf(g)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!choice && (
            <div className="space-y-3 border-t pt-4">
              {confirmingAll && chosen.length > 0 ? (
                <div role="alertdialog" aria-label="Confirm promotion" className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-gray-800">
                  <p className="text-center"><strong>{chosenLabel}: {sum(chosen)} student(s)</strong>: {sum(chosen) - graduating} move to the next semester{graduating > 0 && <>, <strong>{graduating} graduate</strong></>}.</p>
                  <div className="max-h-64 overflow-auto rounded-lg border bg-white">
                    <table className="w-full min-w-[480px] whitespace-nowrap text-left text-sm">
                      <thead className="sticky top-0 bg-gray-50 text-xs text-gray-500">
                        <tr>{['Department', 'Batch', 'Semester', 'Students'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
                      </thead>
                      <tbody>
                        {chosen.map((g) => (
                          <tr key={keyOf(g)} className="border-t">
                            <td className="px-3 py-2">{g.department}</td>
                            <td className="px-3 py-2">{g.batch}</td>
                            <td className="px-3 py-2">{g.semester} → {g.graduating ? 'graduate' : g.toSemester}</td>
                            <td className="px-3 py-2">{g.students}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {left.length > 0 && (
                    <details>
                      <summary className="cursor-pointer font-medium">Not promoted: {sum(left)} student(s)</summary>
                      <ul className="mt-2 max-h-40 list-disc overflow-auto pl-5">
                        {left.map((g) => (
                          <li key={`${keyOf(g)}|${g.reason}`}>
                            {g.department} · {g.batch} · semester {g.semester}: {g.students} student(s), {g.reason === 'promoted'
                              ? 'already promoted in the last 30 days'
                              : `the rest of the batch is in semester ${g.batchSemester}`}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <p className="text-center">Attendance and marks of the finished semesters become view-only.
                    {(unpublished > 0 || leaves > 0) && <strong className="text-amber-800"> Still open: {unpublished} unpublished mark(s), {leaves} pending leave(s).</strong>}
                  </p>
                  <div className="flex justify-center gap-3">
                    <button type="button" className={primary} disabled={busy} onClick={promoteAll}>{busy ? 'Promoting…' : 'Confirm'}</button>
                    <button type="button" className={secondary} disabled={busy} onClick={() => setConfirmingAll(false)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <button type="button" className={`${primary} min-w-[220px] py-3`} disabled={busy || !chosen.length} onClick={() => { setMessage(null); setConfirmingAll(true); }}>
                    {chosen.length ? `Promote ${sum(chosen)} student(s)` : 'Promote'}
                  </button>
                  <p className="text-center text-sm text-gray-500">
                    {!bulk ? 'Checking who can be promoted…'
                      : !picked ? 'Choose a regulation, programme or year to promote them together.'
                      : !chosen.length ? 'Nobody can be promoted with these filters.'
                      : 'You will be asked to confirm.'}
                  </p>
                </div>
              )}
            </div>
          )}

          {preview && (
            <>
              <p className="text-sm text-gray-600">
                Closing semester {preview.semester} of {preview.academicYear}. Untick anyone who is detained.
                {preview.graduating && <strong className="text-amber-700"> This is the final semester: ticked students graduate.</strong>}
              </p>
              <div className="max-h-96 overflow-auto rounded-lg border">
                <table className="w-full min-w-[640px] whitespace-nowrap text-left text-sm">
                  <thead className="sticky top-0 bg-gray-50 text-xs text-gray-500">
                    <tr>
                      <th className="px-3 py-2">
                        <input type="checkbox" aria-label="Select all students" checked={staying === 0 && selected.size > 0}
                          onChange={(e) => { setSelected(new Set(e.target.checked ? preview.students.map((s) => s.id) : [])); setConfirming(false); }} />
                      </th>
                      {['Roll number', 'Name', 'Class', 'Attendance', 'Arrears', 'Unpublished marks', 'Pending leaves'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.students.map((s) => (
                      <tr key={s.id} className={`border-t ${selected.has(s.id) ? '' : 'bg-amber-50'}`}>
                        <td className="px-3 py-2"><input type="checkbox" aria-label={`Promote ${s.name}`} checked={selected.has(s.id)} onChange={() => toggle(s.id)} /></td>
                        <td className="px-3 py-2">{s.rollNumber}</td>
                        <td className="px-3 py-2">{s.name}</td>
                        <td className="px-3 py-2">{s.className || '—'}</td>
                        <td className={`px-3 py-2 ${s.attendance !== null && s.attendance < (s.minimumAttendance || 80) ? 'font-semibold text-red-600' : ''}`}>{s.attendance === null ? '—' : `${s.attendance}%`}</td>
                        <td className={`px-3 py-2 ${s.arrears ? 'font-semibold text-red-600' : ''}`}>{s.arrears}</td>
                        <td className="px-3 py-2">{s.unpublishedMarks}</td>
                        <td className="px-3 py-2">{s.pendingLeaves}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {confirming ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
                  <p className="text-sm text-gray-800"><strong>{selected.size} student(s)</strong>: {move}. {staying} stay in semester {preview.semester}. Attendance and marks of semester {preview.semester} and earlier become view-only for the students moved.</p>
                  <button type="button" className={primary} disabled={busy} onClick={promote}>{busy ? 'Promoting…' : 'Confirm'}</button>
                  <button type="button" className={secondary} disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
                </div>
              ) : (
                <button type="button" className={primary} disabled={!selected.size} onClick={() => setConfirming(true)}>
                  {preview.graduating ? 'Graduate' : 'Promote'} {selected.size} student(s)
                </button>
              )}
            </>
          )}
        </section>

        <section className="space-y-3 rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-gray-900">Promotion history</h2>
            {lastBulk && !undoAsk && (
              <button type="button" className={`${secondary} text-red-600`} disabled={busy} onClick={() => { setMessage(null); setUndoAsk([]); }}>
                Undo last promotion ({lastBulk.groups} group(s))
              </button>
            )}
          </div>
          {lastBulk && undoAsk && (
            <div role="alertdialog" aria-label="Confirm undo" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-gray-800">
              <p>Undo all {lastBulk.groups} group(s) promoted on {new Date(lastBulk.at).toLocaleString()}? Semester, year, class and status go back.</p>
              {undoAsk.length > 0 && <ul className="max-h-40 list-disc overflow-auto pl-5 font-medium text-amber-800">{undoAsk.map((w) => <li key={w}>{w}</li>)}</ul>}
              <div className="flex gap-2">
                <button type="button" className={primary} disabled={busy} onClick={undoLast}>{busy ? 'Undoing…' : undoAsk.length ? 'Undo anyway' : 'Undo'}</button>
                <button type="button" className={secondary} disabled={busy} onClick={() => setUndoAsk(null)}>Cancel</button>
              </div>
            </div>
          )}
          {!runs.length && <p className="text-sm text-gray-500">No promotions yet.</p>}
          {runs.map((run) => (
            <div key={run.id} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm">
                  <p className="font-semibold text-gray-900">
                    {run.department} · {run.batch} · {run.graduated ? `Semester ${run.fromSemester} → graduated` : `Semester ${run.fromSemester} → ${run.toSemester}`}
                    {run.status === 'undone' && <span className="ml-2 rounded-full bg-gray-200 px-2 py-0.5 text-xs">Undone</span>}
                  </p>
                  <p className="text-gray-500">
                    {run.promoted + run.graduated} moved, {run.detained} stayed · {run.performedBy} · {new Date(run.createdAt).toLocaleString()}
                    {run.undoneBy && ` · ${run.status === 'undone' ? 'undone' : `${run.undoneStudents} undone`} by ${run.undoneBy}`}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className={secondary} onClick={() => showStudents(run.id)}>{expanded === run.id ? 'Hide students' : 'View students'}</button>
                  {run.status === 'done' && <button type="button" className={`${secondary} text-red-600`} onClick={() => { setMessage(null); setPending({ run }); }}>Undo all</button>}
                </div>
              </div>

              {pending?.run.id === run.id && (
                <div role="alertdialog" aria-label="Confirm undo" className="mt-3 space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-gray-800">
                  <p>Undo for <strong>{pending.student ? pending.student.name : `all students in this promotion`}</strong>? Semester, year, class and status go back.</p>
                  {pending.warnings && (
                    <ul className="list-disc pl-5 font-medium text-amber-800">{pending.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                  )}
                  <div className="flex gap-2">
                    <button type="button" className={primary} disabled={busy} onClick={undo}>{pending.warnings ? 'Undo anyway' : 'Undo'}</button>
                    <button type="button" className={secondary} disabled={busy} onClick={() => setPending(null)}>Cancel</button>
                  </div>
                </div>
              )}

              {expanded === run.id && (
                <ul className="mt-3 max-h-72 divide-y overflow-auto rounded-lg border text-sm">
                  {runStudents.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span>{s.rollNumber} · {s.name} <span className="text-gray-500">({s.undoneAt ? 'undone' : s.outcome})</span></span>
                      {!s.undoneAt && s.outcome !== 'detained' && (
                        <button type="button" className="text-sm font-medium text-red-600" onClick={() => { setMessage(null); setPending({ run, student: s }); }}>Undo</button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      </div>
    </AdminLayout>
  );
}
