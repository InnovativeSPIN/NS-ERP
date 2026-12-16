// M.E. programmes are departments of their own that share the staff and head of a UG department
// (departments.parent_id). Their students, classes and subjects stay under the parent's id, so every
// staff and HOD screen keeps working, and carry the M.E. department in branch_department_id.
import { models } from '../models/index.js';

// An M.E. class: linked to its M.E. department, or named as one (classes made before the link existed)
export const isPgClass = (klass, pg) => pg.byId.has(klass.branch_department_id) || /\bM\.\s?(E|Tech)\b/i.test(klass.name || '');

// The class a subject is taught to decides UG or PG; subjects uploaded before the UG/PG choice are all saved as UG
export const programmeOf = (row, pg) => (row.class ? (isPgClass(row.class, pg) ? 'PG' : 'UG') : row.subject.programme || 'UG');

export async function pgDepartments(transaction) {
  const rows = (await models.Department.findAll({ raw: true, transaction })).filter((d) => d.parent_id);
  return {
    byId: new Map(rows.map((d) => [d.id, d])),
    childOf: new Map(rows.map((d) => [d.parent_id, d])),
  };
}
