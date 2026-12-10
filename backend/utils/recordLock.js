// After a promotion, the attendance and marks of the finished semesters are view-only for everyone.
// The rule lives in database triggers, so no screen, API or script can get around it.
// Undoing the promotion unlocks the records again.
//
// New university results can still be added (they are often published after the promotion, and a
// cleared arrear is a new result); a result that is already recorded cannot be changed or removed.
import { Op, literal } from 'sequelize';
import ErrorResponse from './errorResponse.js';
import { models, sequelize } from '../models/index.js';

export const LOCK_MESSAGE = 'View only: the student was promoted, so records of that semester cannot be changed.';

export const isLockError = (err) => String(err?.message || '').includes(LOCK_MESSAGE)
  || String(err?.original?.sqlMessage || '').includes(LOCK_MESSAGE);

const locked = (student, semester) => `EXISTS (SELECT 1 FROM student_semester_history h WHERE h.studentId = ${student}
  AND h.undoneAt IS NULL AND h.outcome <> 'detained' AND h.fromSemester >= ${semester})`;

const TABLES = [
  { table: 'student_attendance', student: 'student_id', events: ['INSERT', 'UPDATE', 'DELETE'] },
  { table: 'student_internal_marks', student: 'studentId', events: ['INSERT', 'UPDATE', 'DELETE'] },
  { table: 'student_marks', student: 'studentId', events: ['UPDATE', 'DELETE'] },
];

/** Creates the lock triggers if they are missing. */
export async function ensureRecordLock() {
  const rows = await sequelize.query('SELECT trigger_name AS name FROM information_schema.triggers WHERE trigger_schema = DATABASE()',
    { type: sequelize.QueryTypes.SELECT });
  const existing = new Set(rows.map((r) => r.name));
  for (const { table, student, events } of TABLES) {
    for (const event of events) {
      const name = `lock_${table}_${event.toLowerCase()}`;
      if (existing.has(name)) continue;
      const checks = [];
      if (event !== 'INSERT') checks.push(locked(`OLD.${student}`, 'OLD.semester'));
      if (event !== 'DELETE') checks.push(locked(`NEW.${student}`, 'NEW.semester'));
      // @cn_restore is set only by the full-backup restore, which puts old records back as they were
      await sequelize.query(`CREATE TRIGGER ${name} BEFORE ${event} ON ${table} FOR EACH ROW
        IF @cn_restore IS NULL AND (${checks.join(' OR ')}) THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '${LOCK_MESSAGE}';
        END IF`);
    }
  }
}

// The two checks below refuse a request before it writes anything, where one request makes several writes.
const refuse = () => { throw new ErrorResponse(LOCK_MESSAGE, 403); };

export async function assertUnlocked(studentIds, semester) {
  if (!studentIds.length) return;
  const count = await models.StudentSemesterHistory.count({
    where: { studentId: studentIds, undoneAt: null, outcome: { [Op.ne]: 'detained' }, fromSemester: { [Op.gte]: Number(semester) } },
  });
  if (count) refuse();
}

export async function assertSessionUnlocked(session) {
  const alias = `\`${models.StudentAttendance.name}\``;
  const found = await models.StudentAttendance.findOne({
    where: { ...session, [Op.and]: [literal(locked(`${alias}.student_id`, `${alias}.semester`))] },
    attributes: ['id'],
  });
  if (found) refuse();
}
