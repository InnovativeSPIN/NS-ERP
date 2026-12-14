// Reading and writing the timetable bulk-upload CSV (HOD and timetable in-charge pages).

export interface CsvSubject { id: number; name: string; code: string; facultyIds?: number[] }
export interface CsvFaculty { faculty_id: number; college_code?: string | null }

const GROUPS = ['A', 'B', 'C', 'D'];
const clean = (s: string) => String(s ?? '').replace(/\s+/g, '').toUpperCase();
const parts = (s: string) => String(s ?? '').split('/').map((p) => p.trim()).filter(Boolean);

/** One CSV line into cells; quoted cells may contain commas ("Mr.X,AP"). */
export function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (line[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === ',') { cells.push(cell.trim()); cell = ''; }
    else cell += c;
  }
  cells.push(cell.trim());
  return cells;
}

const time = (value: string) => {
  if (!value) return null;
  const m = /^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(value);
  if (!m) throw new Error(`Invalid time "${value}". Use HH:MM`);
  return `${m[1].padStart(2, '0')}:${m[2]}:${m[3] || '00'}`;
};

export function parseTimetableCsv(
  text: string,
  { subjects, faculties, isBreak }: { subjects: CsvSubject[]; faculties: CsvFaculty[]; isBreak: (periodId: number) => boolean },
) {
  const lines = text.split(/\r?\n/);
  const headerOf = (line: string) => splitCsvLine(line).map((h) => h.toLowerCase().replace(/\*/g, '').trim());
  // instruction lines may sit above the header (and Excel may have quoted them), so look for the header itself
  const headerAt = lines.findIndex((l) => { const h = headerOf(l); return h.includes('day') && h.includes('period id'); });
  if (headerAt === -1) throw new Error("CSV must have 'Day' and 'Period ID' columns");
  const header = headerOf(lines[headerAt]);
  const column = (...names: string[]) => names.map((n) => header.indexOf(n)).find((i) => i !== -1) ?? -1;
  const at = {
    day: column('day'), period: column('period id'), subject: column('subject code', 'subject id'),
    faculty: column('faculty college code', 'faculty code', 'faculty id'), session: column('session type'),
    start: column('start time'), end: column('end time'), lab: column('is lab session'),
    pair: column('lab pair slot id'), group: column('lab group'), room: column('room'), notes: column('notes'),
  };

  const subjectId = (code: string) => {
    const found = subjects.find((s) => s.code && clean(s.code) === clean(code));
    if (found) return found.id;
    if (/^\d+$/.test(code)) return Number(code);
    throw new Error(`Subject code "${code}" is not allocated to this class`);
  };
  const facultyId = (code: string) => {
    const found = faculties.find((f) => f.college_code && clean(f.college_code) === clean(code));
    if (found) return found.faculty_id;
    const id = /^(?:ID:)?(\d+)$/.exec(clean(code))?.[1];
    if (id) return Number(id);
    throw new Error(`Faculty code "${code}" not found`);
  };

  const slots: Record<string, unknown>[] = [];
  const failed: { row: number; reason: string }[] = [];
  const unlinked = new Set<string>(); // activity codes saved by name only

  lines.slice(headerAt + 1).forEach((line, index) => {
    const cells = splitCsvLine(line);
    const get = (i: number) => (i === -1 ? '' : cells[i] ?? '');
    const day = get(at.day);
    if (!day || day.startsWith('#')) return;
    try {
      const period = Number(get(at.period));
      if (!Number.isInteger(period) || period < 1) throw new Error(`Period ID "${get(at.period)}" is not a number`);
      const codes = parts(get(at.subject));
      // an activity hour (NM, Placement...) is never refused: what is unknown about it is left out
      const session = get(at.session).toLowerCase();
      const activity = !codes.length || session === 'activity' || session === 'free';
      const staff = parts(get(at.faculty)).flatMap((code) => {
        try { return [facultyId(code)]; } catch (error) { if (!activity) throw error; return []; }
      });
      const groups = parts(get(at.group)).map((g) => g.toUpperCase()).filter((g) => GROUPS.includes(g));
      const split = codes.length > 1;
      const common = {
        day,
        period_slot_id: period,
        session_type: isBreak(period) ? 'break' : session || 'theory',
        room: get(at.room) || null,
        notes: get(at.notes).slice(0, 255) || null,
        start_time: time(get(at.start)),
        end_time: time(get(at.end)),
        is_lab_session: ['true', 'yes', '1'].includes(get(at.lab).toLowerCase()),
        lab_pair_slot_id: Number(get(at.pair)) || null,
      };
      const allottedTo = (id: number | null) => subjects.find((s) => s.id === id)?.facultyIds ?? [];
      if (!split) {
        let id: number | null = null;
        let { notes } = common;
        if (codes[0]) {
          try { id = subjectId(codes[0]); } catch (error) {
            if (!activity) throw error;
            unlinked.add(codes[0]);
            notes = notes || codes[0];
          }
        }
        // no faculty code: the one person this subject is allocated to
        const faculty = staff[0] ?? (allottedTo(id).length === 1 ? allottedTo(id)[0] : null);
        slots.push({ ...common, notes, subject_id: id, faculty_id: faculty, lab_group: groups.length === 1 ? groups[0] : null });
        return;
      }
      // "CS1/CS2" is a lab hour split in two batches: one slot each
      if (codes.length > GROUPS.length) throw new Error('At most 4 batches in one hour');
      const rows = codes.map((code, i) => {
        const id = subjectId(code);
        const allotted = allottedTo(id);
        const faculty = staff.length === codes.length ? staff[i] : staff.find((f) => allotted.includes(f)) ?? allotted[0] ?? null;
        return { ...common, subject_id: id, faculty_id: faculty, lab_group: groups[i] ?? GROUPS[i] };
      });
      slots.push(...rows);
    } catch (error) {
      failed.push({ row: headerAt + index + 2, reason: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  return { slots, failed, unlinked: [...unlinked] };
}

/** The CSV cells of one day and hour; lab batches are written as "CS1/CS2" so re-uploading keeps them. */
export function csvCells(cell: any[]): (string | number)[] {
  const rows = [...cell].sort((a, b) => String(a.lab_group ?? '').localeCompare(String(b.lab_group ?? '')));
  const join = (values: (string | undefined | null)[]) => values.filter(Boolean).join('/');
  const s = rows[0];
  return [
    s.day,
    s.period_slot_id,
    join(rows.map((r) => r.subject?.code || r.subject?.subject_code)),
    join(rows.map((r) => r.faculty?.college_code || r.faculty?.faculty_college_code || (r.faculty_id ? String(r.faculty_id) : ''))),
    s.session_type || 'theory',
    s.start_time || '',
    s.end_time || '',
    s.is_lab_session ? 'true' : 'false',
    s.lab_pair_slot_id || '',
    join(rows.map((r) => r.lab_group)),
    s.room || '',
    String(s.notes || '').replace(/"/g, '""'),
  ];
}
