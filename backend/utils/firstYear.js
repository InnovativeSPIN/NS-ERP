// First years (semesters 1 and 2) belong to Science and Humanities, whatever their branch.
// The branch is kept in branch_department_id so they can move to that department in semester 3.
import { models } from '../models/index.js';
import ErrorResponse from './errorResponse.js';
import { pgDepartments } from './pgDepartments.js';

export const BRANCHES = ['CSE', 'AI&DS', 'IT', 'EEE', 'ECE', 'MECH', 'CIVIL'];

export async function shDepartments(transaction) {
  const rows = await models.Department.findAll({ raw: true, transaction });
  return {
    sh: rows.find((d) => d.short_name === 'S&H')?.id,
    branches: new Set(rows.filter((d) => BRANCHES.includes(d.short_name)).map((d) => d.id)),
  };
}

/** Puts a student being saved under the right department and class. Changes `values`; `current` is the stored row. */
export async function placeByYear(values, current = {}) {
  const next = { ...current, ...values };
  const pg = await pgDepartments();
  const chosen = pg.byId.get(Number(next.departmentId));
  if (chosen) Object.assign(values, { departmentId: chosen.parent_id, branch_department_id: chosen.id });
  // two-year M.E. batches (2026-2028) stay in their parent department; only four-year courses start in S&H
  const [from, to] = String(next.batch || '').split('-').map(Number);
  if (to - from === 2) {
    const child = chosen || pg.childOf.get(Number(next.departmentId));
    if (child) values.branch_department_id = child.id;
    return;
  }
  const { sh, branches } = await shDepartments();
  if (!sh) return;
  const semester = Number(next.semester);
  const department = Number(next.departmentId);
  const branch = branches.has(department) ? department : Number(next.branch_department_id);
  const firstYear = semester >= 1 && semester <= 2;
  if (firstYear && (department === sh || branches.has(department))) {
    if (!branches.has(branch)) throw new ErrorResponse('Choose the branch for this first-year student', 400);
    Object.assign(values, { departmentId: sh, branch_department_id: branch, year: '1' });
  } else if (!firstYear && department === sh && branches.has(branch)) {
    values.departmentId = branch;
  } else {
    return;
  }
  const classes = await models.Class.findAll({
    where: {
      department_id: values.departmentId, semester, batch: next.batch || null, status: 'active',
      ...(values.departmentId === sh && { branch_department_id: branch }),
    },
    order: [['section', 'ASC'], ['id', 'ASC']],
  });
  values.classId = (classes.find((c) => c.id === Number(next.classId)) || classes[0])?.id ?? null;
}
