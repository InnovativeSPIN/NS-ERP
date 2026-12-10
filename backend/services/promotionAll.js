// Promote many groups (department, batch, semester) in one step. All of them or none.
// A student is promotable when still studying (batch 2023-2027 counts until June 2027), at the same
// semester as most of the batch, and not already promoted in the last 30 days.
// Each group is an ordinary promotion with its own history entry, so single undo keeps working.
import { Op } from 'sequelize';
import ErrorResponse from '../utils/errorResponse.js';
import { models, sequelize } from '../models/index.js';
import { preview, promote, undo, labelsFrom } from './promotion.js';
import { writeBackup } from './backup.js';

const BULK_KEY = 'promotion_bulk_last';
const RECENT_DAYS = 30;
const labelOf = (g, departments) => `${departments.get(Number(g.departmentId)) || 'Department'} ${g.batch} semester ${g.semester}`;

/** False once the course is over: after June of the batch's last year. */
export const isCurrentBatch = (batch, now = new Date()) => {
  const end = Number(/^\d{4}-(\d{4})$/.exec(batch || '')?.[1]);
  return Boolean(end) && now < new Date(end, 6, 1);
};

/** Splits current students into the promotable groups and the ones left alone, with the reason. */
async function eligibility(transaction) {
  const since = new Date(Date.now() - RECENT_DAYS * 86400000);
  const [students, history, departments] = await Promise.all([
    models.Student.findAll({
      where: { status: 'active' }, attributes: ['id', 'departmentId', 'batch', 'semester'], raw: true,
      ...(transaction && { transaction, lock: transaction.LOCK.UPDATE }),
    }),
    models.StudentSemesterHistory.findAll({
      where: { undoneAt: null, createdAt: { [Op.gt]: since } }, attributes: ['studentId', 'fromSemester'], order: [['id', 'ASC']], raw: true, transaction,
    }),
    models.Department.findAll({ raw: true, transaction }),
  ]);
  const name = labelsFrom(departments);
  const recent = new Map(history.map((h) => [h.studentId, h.fromSemester]));
  const current = students.filter((x) => isCurrentBatch(x.batch));

  // the batch's semester: where most of it is (counting someone just promoted where they came from,
  // so promoting department by department does not shift the answer)
  const counts = new Map();
  for (const x of current) {
    const semester = recent.get(x.id) ?? x.semester;
    const batch = counts.get(x.batch) || counts.set(x.batch, new Map()).get(x.batch);
    batch.set(semester, (batch.get(semester) || 0) + 1);
  }
  const main = new Map([...counts].map(([batch, list]) => [batch, [...list].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]]));

  const groups = new Map();
  const left = new Map();
  for (const x of current) {
    const reason = recent.has(x.id) ? 'promoted' : x.semester !== main.get(x.batch) ? 'semester' : null;
    const key = `${x.departmentId}|${x.batch}|${x.semester}|${reason}`;
    const into = reason ? left : groups;
    const entry = into.get(key) || into.set(key, {
      departmentId: x.departmentId, department: name(x.departmentId, x.batch), batch: x.batch, semester: x.semester,
      students: 0, ids: [], ...(reason && { reason, batchSemester: main.get(x.batch) }),
    }).get(key);
    entry.students += 1;
    entry.ids.push(x.id);
  }
  const order = (a, b) => a.batch.localeCompare(b.batch) || a.department.localeCompare(b.department) || a.semester - b.semester;
  return { groups: [...groups.values()].sort(order), left: [...left.values()].sort(order) };
}

/** What the screen shows: promotable groups with what is still open, and who is left alone. */
export async function allGroups() {
  const { groups, left } = await eligibility();
  const result = [];
  for (const { ids, ...g } of groups) {
    const p = await preview(g);
    const mine = new Set(ids);
    const students = p.students.filter((x) => mine.has(x.id));
    result.push({
      ...g, toSemester: p.toSemester, graduating: p.graduating,
      unpublishedMarks: students.reduce((t, x) => t + x.unpublishedMarks, 0),
      pendingLeaves: students.reduce((t, x) => t + x.pendingLeaves, 0),
    });
  }
  return { groups: result, left: left.map(({ ids, ...g }) => g) };
}

export async function promoteAll(body, performedBy) {
  const chosen = Array.isArray(body.groups) ? body.groups : [];
  if (!chosen.length) throw new ErrorResponse('Select at least one group to promote', 400);
  const keys = chosen.map((g) => `${Number(g.departmentId)}|${g.batch}|${Number(g.semester)}`);
  if (new Set(keys).size !== keys.length) throw new ErrorResponse('A group is listed twice', 400);
  const finished = chosen.find((g) => !isCurrentBatch(g.batch));
  if (finished) throw new ErrorResponse(`Batch ${finished.batch} has finished college and cannot be promoted`, 400);
  const keyOf = (g) => `${Number(g.departmentId)}|${g.batch}|${Number(g.semester)}`;
  const departments = new Map((await models.Department.findAll({ raw: true })).map((d) => [d.id, d.short_name]));

  // a copy of what promotions change, taken once before the first write
  await writeBackup('Pre-promotion', ['student_profile', 'classes', 'class_incharges'], performedBy);

  return sequelize.transaction(async (transaction) => {
    // decided again here, with the students locked: who is promotable right now
    const eligible = new Map((await eligibility(transaction)).groups.map((g) => [keyOf(g), g]));
    // highest semester first, so nobody moved up in this step is picked up again
    const ordered = [...chosen].sort((a, b) => Number(b.semester) - Number(a.semester));
    const runIds = [];
    const total = { groups: 0, promoted: 0, graduated: 0 };
    for (const g of ordered) {
      const now = eligible.get(keyOf(g));
      // the count the admin saw: stops a double click or an out-of-date list
      if (!now || now.students !== Number(g.students)) {
        throw new ErrorResponse(`${labelOf(g, departments)} is not promotable or has changed since the list was loaded. Nothing was promoted; reload the list.`, 409);
      }
      let done;
      try {
        done = await promote({ ...g, promoteIds: now.ids }, performedBy, transaction);
      } catch (error) {
        if (error.statusCode) throw new ErrorResponse(`${labelOf(g, departments)}: ${error.message}. Nothing was promoted.`, error.statusCode);
        throw error;
      }
      runIds.push(done.runId);
      total.groups += 1;
      total.graduated += done.graduated;
      total.promoted += done.promoted - done.graduated;
    }
    const record = { runIds, by: performedBy, at: new Date().toISOString() };
    await models.SystemSetting.upsert({ key: BULK_KEY, value: [...(await records(transaction)).slice(-19), record] }, { transaction });
    return total;
  });
}

// each "promote all" is remembered, so they can be undone one after another, newest first
const records = async (transaction) => {
  let value = (await models.SystemSetting.findByPk(BULK_KEY, { transaction }))?.value;
  if (typeof value === 'string') value = JSON.parse(value);
  return Array.isArray(value) ? value : value ? [value] : [];
};

const latestOpen = async () => {
  for (const record of (await records()).reverse()) {
    const runs = await models.PromotionRun.findAll({ where: { id: record.runIds, status: 'done' }, order: [['id', 'DESC']], raw: true });
    if (runs.length) return { record, runs };
  }
  return null;
};

/** The latest "promote all" that can still be undone. */
export async function lastBulk() {
  const found = await latestOpen();
  return found ? { at: found.record.at, by: found.record.by, groups: found.runs.length } : null;
}

export async function undoAll({ confirm }, undoneBy) {
  const runs = (await latestOpen())?.runs || [];
  if (!runs.length) throw new ErrorResponse('There is nothing to undo', 400);

  const ask = new Error('confirmation needed');
  const warnings = [];
  let restored = 0;
  try {
    await sequelize.transaction(async (transaction) => {
      const departments = new Map((await models.Department.findAll({ raw: true, transaction })).map((d) => [d.id, d.short_name]));
      for (const run of runs) {
        const label = labelOf({ ...run, semester: run.fromSemester }, departments);
        let result;
        try {
          result = await undo(run.id, { confirm }, undoneBy, transaction);
        } catch (error) {
          if (!error.statusCode) throw error;
          throw new ErrorResponse(`${label}: ${error.message} Nothing was undone.`, error.statusCode);
        }
        if (result.needsConfirmation) warnings.push(...result.warnings.map((w) => `${label}: ${w}`));
        else restored += result.restored;
      }
      if (warnings.length && confirm !== true) throw ask; // roll back what was undone so far
    });
  } catch (error) {
    if (error !== ask) throw error;
    return { needsConfirmation: true, warnings };
  }
  return { restored };
}
