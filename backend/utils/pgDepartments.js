// M.E. programmes are departments of their own that share the staff and head of a UG department
// (departments.parent_id). Their students, classes and subjects stay under the parent's id, so every
// staff and HOD screen keeps working, and carry the M.E. department in branch_department_id.
import { models } from '../models/index.js';

export async function pgDepartments(transaction) {
  const rows = (await models.Department.findAll({ raw: true, transaction })).filter((d) => d.parent_id);
  return {
    byId: new Map(rows.map((d) => [d.id, d])),
    childOf: new Map(rows.map((d) => [d.parent_id, d])),
  };
}
