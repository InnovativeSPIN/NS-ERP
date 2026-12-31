// Loads the college's signed class timetables (data/timetables-2026-even.json) once, at server start.
// Nothing is deleted: the class's present timetable is switched to inactive and a new active one is made.
import fs from 'fs';
import { sequelize } from '../models/index.js';
import { usualBreakIds } from './hourLabels.js';

const DATA = new URL('../data/timetables-2026-even.json', import.meta.url);
const YEAR = '2026-2027';
// a timetable that starts on or after this and already has hours was uploaded by the college itself
const THIS_TERM = '2026-12-20';

const code = (s) => String(s || '').replace(/\s+/g, '').toUpperCase();
const person = (s) => String(s || '').replace(/^\s*(dr|mr|mrs|ms)\b\.?/i, '').toLowerCase().replace(/[^a-z]/g, '');

async function importSheet(sheet, t) {
  const run = async (sql, replacements = {}) => (await sequelize.query(sql, { replacements, transaction: t }))[0];
  const add = async (sql, replacements) => (await sequelize.query(sql, { replacements, transaction: t }))[0];

  const [cls] = await run(`SELECT c.id, c.semester, c.batch, c.department_id FROM classes c JOIN departments d ON d.id = c.department_id
    WHERE d.short_name = :d AND c.status = 'active' AND UPPER(TRIM(c.name)) = :n LIMIT 1`, { d: sheet.department, n: sheet.class.toUpperCase() });
  if (!cls?.semester) return { skipped: 'class not found', retry: true };

  const old = await run(`SELECT m.id, DATE_FORMAT(m.effective_from, '%Y-%m-%d') eff, m.class_coordinator_id, m.asst_coordinator_id, m.timetable_incharge_id,
      (SELECT COUNT(*) FROM timetable_master_slots s WHERE s.master_id = m.id) hours
    FROM timetable_master m WHERE m.class_id = :c AND m.semester = :s AND m.status <> 'inactive'
      AND m.id NOT IN (SELECT master_id FROM deleted_timetables) ORDER BY m.status = 'active' DESC, m.id DESC`, { c: cls.id, s: cls.semester });
  if (old.some((m) => m.hours > 0 && m.eff >= THIS_TERM)) return { skipped: 'a timetable for this term is already there' };

  const staff = await run("SELECT faculty_id id, faculty_college_code code, Name name, role_id, department_id FROM faculty_profiles WHERE status <> 'retired'");
  const missing = new Set();
  const facultyId = (f) => {
    if (!f) return null;
    // a code counts only when the name agrees with it: the same code can belong to someone else
    const want = person(f.name);
    const same = (s) => { const has = person(s.name); return !want || !has || has.includes(want) || want.includes(has); };
    const found = staff.find((s) => f.code && code(s.code) === code(f.code) && same(s)) || staff.find((s) => want && person(s.name) === want);
    if (!found && f.name) missing.add(f.name);
    return found?.id ?? null;
  };
  const hod = staff.find((s) => s.role_id === 7 && s.department_id === cls.department_id);
  if (!hod) return { skipped: 'the department has no HOD', retry: true };

  const subjectIds = {};
  for (const [key, s] of Object.entries(sheet.subjects)) {
    // the one already allocated to this class, then the department's own, else a new one
    const rows = await run(`SELECT id, class_id, department_id,
        (EXISTS (SELECT 1 FROM faculty_subject_assignments a WHERE a.subject_id = s.id AND a.class_id = :c AND a.status = 'active')
          OR EXISTS (SELECT 1 FROM subject_class_mappings x WHERE x.subject_id = s.id AND x.class_id = :c AND x.status = 'active')) allotted
      FROM subjects s WHERE REPLACE(UPPER(subject_code), ' ', '') = :code AND status = 'active'
        AND (semester IS NULL OR semester = :sem OR class_id = :c)`, { c: cls.id, code: code(key), sem: cls.semester });
    let id = (rows.find((r) => r.allotted) || rows.find((r) => r.class_id === cls.id) || rows.find((r) => r.department_id === cls.department_id && !r.class_id))?.id;
    if (!id) {
      id = await add(`INSERT INTO subjects (subject_name, subject_code, department_id, semester, sem_type, type, is_laboratory, subject_category, status, class_id, programme, created_at, updated_at)
        VALUES (:name, :code, :d, :sem, :half, :type, :lab, :cat, 'active', :c, :prog, NOW(), NOW())`,
      { name: s.name, code: key, d: cls.department_id, sem: cls.semester, half: cls.semester % 2 ? 'odd' : 'even', c: cls.id,
        type: s.lab ? 'Practical' : /project/i.test(s.name) ? 'Project' : 'Theory', lab: s.lab ? 1 : 0,
        cat: /^library/i.test(s.name) ? 'library' : /^placement/i.test(s.name) ? 'placement' : 'academic', prog: /M\.E\./i.test(sheet.class) ? 'PG' : 'UG' });
    }
    subjectIds[key] = id;
    const faculty = facultyId(s.faculty);
    if (faculty) {
      const [taken] = await run("SELECT id FROM faculty_subject_assignments WHERE class_id = :c AND subject_id = :s AND status = 'active' LIMIT 1", { c: cls.id, s: id });
      if (!taken) await run(`INSERT IGNORE INTO faculty_subject_assignments (faculty_id, class_id, subject_id, academic_year, semester, assigned_by, assigned_at, status)
        VALUES (:f, :c, :s, :y, :sem, :by, NOW(), 'active')`, { f: faculty, c: cls.id, s: id, y: YEAR, sem: cls.semester, by: hod.id });
    }
  }

  // a class new from a promotion takes its in-charges from the batch's last timetable
  const before = old[0] || (await run(`SELECT m.class_coordinator_id, m.asst_coordinator_id, m.timetable_incharge_id FROM timetable_master m
    JOIN classes c ON c.id = m.class_id WHERE c.department_id = :d AND c.batch = :b AND m.timetable_incharge_id IS NOT NULL ORDER BY m.id DESC LIMIT 1`,
  { d: cls.department_id, b: cls.batch }))[0];
  if (old.length) await run("UPDATE timetable_master SET status = 'inactive' WHERE id IN (:ids)", { ids: old.map((m) => m.id) });
  const master = await add(`INSERT INTO timetable_master (class_id, department_id, academic_year, semester, semester_type, batch, room_no, effective_from, status,
      class_coordinator_id, asst_coordinator_id, timetable_incharge_id, hod_id, created_by, break_period_ids, created_at, updated_at)
    VALUES (:c, :d, :y, :sem, :half, :batch, :room, :eff, 'active', :coord, :asst, :inc, :hod, :hod, :breaks, NOW(), NOW())`,
  { c: cls.id, d: cls.department_id, y: YEAR, sem: cls.semester, half: cls.semester % 2 ? 'odd' : 'even', batch: cls.batch || '', room: sheet.room, eff: sheet.effective_from,
    coord: facultyId(sheet.coordinator) || before?.class_coordinator_id || null, asst: before?.asst_coordinator_id || null,
    inc: before?.timetable_incharge_id || null, hod: hod.id, breaks: JSON.stringify(sheet.breaks.length ? sheet.breaks : usualBreakIds(cls.semester)) });

  for (const x of sheet.slots) {
    await run(`INSERT INTO timetable_master_slots (master_id, day, period_slot_id, subject_id, faculty_id, session_type, is_lab_session, lab_group, room, notes, created_at, updated_at)
      VALUES (:m, :day, :p, :s, :f, :type, :lab, :grp, :room, :notes, NOW(), NOW())`,
    { m: master, day: x.day, p: x.period, s: x.subject ? subjectIds[x.subject] : null, f: facultyId(x.faculty), type: x.session, lab: x.lab ? 1 : 0, grp: x.group, room: x.room, notes: x.notes });
  }
  return { hours: sheet.slots.length, missing: [...missing] };
}

export async function importTimetables() {
  await sequelize.query('CREATE TABLE IF NOT EXISTS timetable_imports (name VARCHAR(100) PRIMARY KEY, result TEXT, imported_at DATETIME NOT NULL)');
  const [done] = await sequelize.query('SELECT name FROM timetable_imports');
  const seen = new Set(done.map((r) => r.name));
  for (const sheet of JSON.parse(fs.readFileSync(DATA, 'utf8'))) {
    if (seen.has(sheet.key)) continue;
    try {
      await sequelize.transaction(async (t) => {
        const result = await importSheet(sheet, t);
        console.log(`Timetable ${sheet.class}: ${result.skipped || `${result.hours} hours loaded`}${result.missing?.length ? `; staff not found: ${result.missing.join(', ')}` : ''}`);
        if (!result.retry) await sequelize.query('INSERT INTO timetable_imports VALUES (:n, :r, NOW())', { replacements: { n: sheet.key, r: JSON.stringify(result) }, transaction: t });
      });
    } catch (error) {
      console.error(`Timetable ${sheet.class} was not loaded:`, error.original?.sqlMessage || error.message);
    }
  }
}
