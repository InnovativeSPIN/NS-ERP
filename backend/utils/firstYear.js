// First years (semesters 1 and 2) belong to Science and Humanities, whatever their branch.
// The branch is kept in branch_department_id so they can move to that department in semester 3.
import { models } from '../models/index.js';
import ErrorResponse from './errorResponse.js';
import { pgDepartments, isPgClass } from './pgDepartments.js';

export const BRANCHES = ['CSE', 'AI&DS', 'IT', 'EEE', 'ECE', 'MECH', 'CIVIL'];

export async function shDepartments(transaction) {
  const rows = await models.Department.findAll({ raw: true, transaction });
  return {
    sh: rows.find((d) => d.short_name === 'S&H')?.id,
    branches: new Set(rows.filter((d) => BRANCHES.includes(d.short_name)).map((d) => d.id)),
  };
}

const isFirstYearUG = (klass, pg) => {
  const [from, to] = String(klass.batch || '').split('-').map(Number);
  return [1, 2].includes(Number(klass.semester)) && to - from !== 2 && !isPgClass(klass, pg);
};

/** Where a class being saved belongs: a first-year UG class of a branch is S&H's, with the branch kept. */
export async function placeClass(klass) {
  const [{ sh, branches }, pg] = [await shDepartments(), await pgDepartments()];
  const department = Number(klass.department_id);
  return sh && branches.has(department) && isFirstYearUG(klass, pg) ? { department_id: sh, branch_department_id: department } : {};
}

/**
 * Moves first-year classes still filed under a branch department to S&H, with their timetables, subject mappings
 * and the subjects taught only to them, so only the S&H HOD sees and manages them. Safe to run on every start.
 */
export async function firstYearToSH() {
  const { Class, Subject, TimetableMaster, SubjectClassMapping } = models;
  const { sh, branches } = await shDepartments();
  if (!sh) return;
  const pg = await pgDepartments();
  await Class.sequelize.transaction(async (transaction) => {
    const options = { transaction, hooks: false };
    for (const klass of await Class.findAll({ where: { department_id: [...branches], semester: [1, 2] }, transaction })) {
      if (!isFirstYearUG(klass, pg)) continue;
      console.log(`[first-year] ${klass.name} (class ${klass.id}) moved from department ${klass.department_id} to S&H`);
      await klass.update({ department_id: sh, branch_department_id: klass.department_id }, options);
    }
    const classes = await Class.findAll({ where: { department_id: sh, semester: [1, 2] }, attributes: ['id', 'branch_department_id'], raw: true, transaction });
    if (!classes.length) return;
    const ids = classes.map((c) => c.id);
    await TimetableMaster.update({ department_id: sh }, { ...options, where: { class_id: ids } });
    await SubjectClassMapping.update({ department_id: sh }, { ...options, where: { class_id: ids } });
    const mappings = await SubjectClassMapping.findAll({ attributes: ['subject_id', 'class_id'], raw: true, transaction });
    const first = new Set(ids);
    const elsewhere = new Set(mappings.filter((m) => !first.has(m.class_id)).map((m) => m.subject_id));
    const only = [...new Set(mappings.filter((m) => first.has(m.class_id)).map((m) => m.subject_id))].filter((id) => !elsewhere.has(id));
    if (only.length) await Subject.update({ department_id: sh }, { ...options, where: { id: only, department_id: [...branches], programme: 'UG' } });
  });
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
