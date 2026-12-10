// Changes to who holds which post: head of department, relieving and handing work over.
import { sequelize } from '../config/db.js';
import { models } from '../models/index.js';
import ErrorResponse from './errorResponse.js';

const { Faculty } = models;

export const HOD_ROLE = 7; // faculty_profiles.role_id of a head of department
export const STAFF_ROLE = 5;

// Makes facultyId the only head of the department (null leaves the post vacant).
// Rows are saved one at a time so the sign-out hook in sessions.js runs for each.
export async function setHeadOfDepartment(departmentId, facultyId) {
  const next = facultyId ? await Faculty.findByPk(facultyId) : null;
  if (facultyId && !next) throw new ErrorResponse('Staff member not found', 404);
  if (next && next.status !== 'active') throw new ErrorResponse('Only an active staff member can be head of department', 400);
  if (next && Number(next.department_id) !== Number(departmentId)) {
    throw new ErrorResponse('Move this staff member into the department before making them its head', 400);
  }

  return sequelize.transaction(async (transaction) => {
    const current = await Faculty.findAll({ where: { department_id: departmentId, role_id: HOD_ROLE }, transaction });
    for (const person of current) {
      if (person.faculty_id !== next?.faculty_id) await person.update({ role_id: STAFF_ROLE }, { transaction });
    }
    if (next) await next.update({ role_id: HOD_ROLE }, { transaction });
    return next;
  });
}

// Work that is still ahead of a staff member. Past attendance and history are never moved.
const HANDOVER = [
  { table: 'timetable_master_slots', column: 'faculty_id' },
  { table: 'timetable_details', column: 'faculty_id' },
  { table: 'timetable_slots', column: 'faculty_id' },
  { table: 'timetable_slot_assignments', column: 'faculty_id' },
  { table: 'timetable_master', column: 'class_coordinator_id' },
  { table: 'faculty_subject_assignments', column: 'faculty_id' },
  { table: 'class_incharges', column: 'faculty_id' },
  { table: 'mentor_allocations', column: 'faculty_id' },
];

const existingColumns = async () => {
  const [rows] = await sequelize.query(
    'SELECT TABLE_NAME t, COLUMN_NAME c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()',
  );
  const have = new Set(rows.map((r) => `${r.t}.${r.c}`));
  return HANDOVER.filter(({ table, column }) => have.has(`${table}.${column}`));
};

export async function pendingWork(facultyId) {
  let total = 0;
  for (const { table, column } of await existingColumns()) {
    const [[row]] = await sequelize.query(`SELECT COUNT(*) n FROM \`${table}\` WHERE \`${column}\` = :facultyId`, { replacements: { facultyId } });
    total += Number(row.n);
  }
  return total;
}

// Marks the person relieved, frees the HOD post and, if asked, moves their work to a colleague
export async function relieveStaff(facultyId, handoverId) {
  const person = await Faculty.findByPk(facultyId);
  if (!person) throw new ErrorResponse('Staff member not found', 404);

  let successor = null;
  if (handoverId) {
    successor = await Faculty.findByPk(handoverId);
    if (!successor || successor.status !== 'active' || successor.faculty_id === person.faculty_id) {
      throw new ErrorResponse('Choose another active staff member to take over the work', 400);
    }
  }

  const tables = await existingColumns();
  const wasHod = Number(person.role_id) === HOD_ROLE;
  let moved = 0;
  await sequelize.transaction(async (transaction) => {
    if (successor) {
      for (const { table, column } of tables) {
        // IGNORE: where the successor already holds the same entry, the old row stays as it is
        const [result] = await sequelize.query(
          `UPDATE IGNORE \`${table}\` SET \`${column}\` = :to WHERE \`${column}\` = :from`,
          { replacements: { to: successor.faculty_id, from: person.faculty_id }, transaction },
        );
        moved += result.affectedRows || 0;
      }
    }
    await person.update({ status: 'retired', ...(wasHod ? { role_id: STAFF_ROLE } : {}) }, { transaction });
  });

  return { wasHod, moved, left: await pendingWork(person.faculty_id) };
}
