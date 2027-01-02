import { hodSignature, officerSignature } from '../../utils/signatures.js';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models, sequelize } from '../../models/index.js';
import { firstOpenDay, TOO_LATE } from '../../utils/expireLeaves.js';
import { StaffLeaveForm, StaffLeaveAdjustment, StaffLeaveProof, Signature } from '../../models/StaffLeaveForm.model.js';
import { STAFF_RECORD_OF } from '../../utils/teachingView.js';
import { summarise, workingDates, clLeft, splitCl, passedSlots, SLOTS, DEAD, IN_FORCE } from '../../utils/staffLeaveRules.js';
import { todayLocal } from '../../utils/dates.js';
import { periodsFor, staffFor, canCover } from '../../utils/leaveSubstitutes.js';
import { hourNames } from '../../utils/hourLabels.js';
import { staffRecipient } from '../../utils/attendanceHours.js';
import { applyToTimetable } from './hourAlteration.controller.js';
import { readProof, appendProof, insertProofs } from '../../utils/leaveProof.js';
import { Op } from 'sequelize';
import { isFcseHead } from '../../utils/fcse.js';

const select = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const today = () => {
  const d = todayLocal();
  return typeof d === 'string' ? d.slice(0, 10) : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
};
const role = (req) => String(req.user.role).toLowerCase().replace(/-/g, '');
const isFinal = (req) => ['executiveadmin', 'viceprincipal', 'principal'].includes(role(req));
// substitutes -> pending (HOD) -> hod_approved (Vice Principal) -> vp_approved (Principal) -> approved
const stageOf = (req) => (isHod(req) ? ['pending', 'hod_approved'] : role(req) === 'viceprincipal' ? ['hod_approved', 'vp_approved'] : isFinal(req) ? ['vp_approved', 'approved'] : null);
const seesAll = (req) => isFinal(req) || ['secretary', 'leaveadmin', 'superadmin'].includes(role(req));
const isHod = (req) => role(req) === 'departmentadmin';
const staffId = (req) => (['faculty', 'departmentadmin'].includes(role(req)) ? req.user.faculty_id : null);

const owner = (req) => {
  if (req.user.constructor === models.Student) return { owner_type: 'student', owner_id: req.user.id };
  if (req.user.constructor === models.User) return { owner_type: 'user', owner_id: req.user.id };
  return { owner_type: 'faculty', owner_id: req.user.faculty_id };
};

/** The Principal's and the Vice Principal's names, for forms approved under an office login. */
async function officerNames() {
  const [principal] = await select("SELECT Name name FROM faculty_profiles WHERE role_id = 4 AND status = 'active' LIMIT 1");
  let vice = null;
  for (const record of Object.values(STAFF_RECORD_OF)) {
    const [f] = await select('SELECT Name name FROM faculty_profiles WHERE email = :record', { record });
    vice = vice || f?.name || null;
  }
  return { principal: principal?.name || null, vice };
}

// ---------- digital signatures (HOD, Vice Principal, Principal) ----------
const signs = async (req) => ['departmentadmin', 'viceprincipal', 'principal', 'executiveadmin'].includes(role(req))
  || (role(req) === 'faculty' && (await firstStage(req.user.faculty_id)) !== 'pending' && (await isOfficer(req.user.faculty_id)));
const isOfficer = async (id) => {
  const [f] = await select('SELECT role_id, email FROM faculty_profiles WHERE faculty_id = :id', { id });
  return [4, 7].includes(Number(f?.role_id)) || Object.values(STAFF_RECORD_OF).includes(String(f?.email).toLowerCase());
};

export const getSignature = asyncHandler(async (req, res) => {
  const allowed = await signs(req);
  const row = allowed ? await Signature.findOne({ where: owner(req) }) : null;
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: { image: row?.image || null, allowed } });
});

export const saveSignature = asyncHandler(async (req, res, next) => {
  if (!(await signs(req))) return next(new ErrorResponse('Only the HOD, Vice Principal and Principal have a digital signature', 403));
  const image = String(req.body?.image || '');
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(image)) return next(new ErrorResponse('Choose a PNG or JPG picture of your signature', 400));
  if (image.length > 700_000) return next(new ErrorResponse('That picture is too large. Choose a smaller one.', 400));
  await Signature.upsert({ ...owner(req), image });
  res.json({ success: true, data: { image } });
});

export const deleteSignature = asyncHandler(async (req, res) => {
  await Signature.destroy({ where: owner(req) });
  res.json({ success: true, data: {} });
});

// ---------- balances ----------
export async function entriesOf(ids, { pendingToo = false } = {}) {
  const out = new Map(ids.map((id) => [Number(id), []]));
  if (!ids.length) return out;
  const forms = await StaffLeaveForm.findAll({ where: { faculty_id: ids, status: pendingToo ? { [Op.notIn]: DEAD } : IN_FORCE }, raw: true });
  for (const f of forms) {
    const details = typeof f.details === 'string' ? JSON.parse(f.details) : f.details || {};
    const kind = f.kind === 'cl' ? { CL: 'cl', LOP: 'lop' }[details.leaveType] : f.kind;
    if (kind) out.get(f.faculty_id)?.push({ kind, from: f.from_date, to: f.to_date, half: details.half, form: f.id });
  }
  // leave already approved through Leave Application counts too
  const leaves = await select(
    `SELECT applicantId id, leaveType type, DATE_FORMAT(startDate, '%Y-%m-%d') \`from\`, DATE_FORMAT(endDate, '%Y-%m-%d') \`to\` FROM leaves
      WHERE applicantType = 'faculty' AND applicantId IN (:ids) AND leaveType IN ('Casual', 'Personal', 'On-Duty')
        AND ${pendingToo ? "status NOT IN ('rejected', 'cancelled')" : "(status = 'approved' OR overall_status IN ('approved', 'executive_approved'))"}`, { ids });
  for (const l of leaves) out.get(l.id)?.push({ kind: l.type === 'On-Duty' ? 'od' : 'cl', from: l.from, to: l.to });
  return out;
}

export async function adjustmentsOf(ids) {
  const rows = ids.length ? await StaffLeaveAdjustment.findAll({ where: { faculty_id: ids }, order: [['id', 'ASC']], raw: true }) : [];
  return new Map(ids.map((id) => [Number(id), rows.filter((r) => r.faculty_id === Number(id))]));
}

export const balanceOf = async (id) => summarise((await entriesOf([id])).get(Number(id)) || [], today(), (await adjustmentsOf([id])).get(Number(id)));

/** Casual leave still free in each month the dates touch, counting requests not yet decided. */
async function clMonths(id, from, to) {
  const entries = (await entriesOf([id], { pendingToo: true })).get(Number(id)) || [];
  const adjustments = (await adjustmentsOf([id])).get(Number(id));
  return [...new Set(workingDates(from, to).map((d) => d.slice(0, 7)))].map((month) => ({ month, left: clLeft(entries, month, adjustments) }));
}

const monthName = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
// used up only when no month the dates touch has any casual leave left; otherwise the days are split
const clUsed = (months) => (months.every((m) => m.left <= 0) ? months.map((m) => monthName(m.month)).join(', ') : '');
const leftByMonth = (entries, adjustments, dates) => Object.fromEntries(dates.map((d) => [d.slice(0, 7), clLeft(entries, d.slice(0, 7), adjustments)]));

/** CL / loss of pay days of each casual leave form. A form gets the CL that the forms before it did not take. */
async function splitsOf(forms) {
  const mine = forms.filter((f) => f.kind === 'cl' && ['CL', 'LOP'].includes(f.details.leaveType));
  const ids = [...new Set(mine.map((f) => f.faculty_id))];
  const entries = await entriesOf(ids, { pendingToo: true });
  const adjustments = await adjustmentsOf(ids);
  return new Map(mine.map((f) => {
    const dates = workingDates(f.from_date, f.to_date);
    const before = (entries.get(f.faculty_id) || []).filter((e) => !(e.form >= f.id));
    const left = f.details.leaveType === 'CL' ? leftByMonth(before, adjustments.get(f.faculty_id), dates) : {};
    return [f.id, splitCl(dates, f.details.half, left)];
  }));
}

export const getMine = asyncHandler(async (req, res, next) => {
  const id = staffId(req);
  if (!id) return next(new ErrorResponse('Leave forms are for staff logins', 403));
  const [me] = await select(
    `SELECT f.faculty_college_code code, f.Name name, f.designation, COALESCE(d.short_name, d.full_name) department, f.phone_number phone
       FROM faculty_profiles f LEFT JOIN departments d ON d.id = f.department_id WHERE f.faculty_id = :id`, { id });
  const forms = await withHours(await StaffLeaveForm.findAll({ where: { faculty_id: id }, order: [['id', 'DESC']], raw: true }));
  res.set('Cache-Control', 'no-store');
  const older = await select(
    `SELECT id, leaveType, status, reason, DATE_FORMAT(startDate, '%Y-%m-%d') \`from\`, DATE_FORMAT(endDate, '%Y-%m-%d') \`to\` FROM leaves
      WHERE applicantType = 'faculty' AND applicantId = :id AND leaveType IN ('Casual', 'Personal', 'On-Duty') AND status NOT IN ('rejected', 'cancelled')
      ORDER BY id DESC`, { id });
  // this month's casual leave, waiting requests included: the form turns the CL choice off
  // the month's first week, not today: a Sunday has no working date to find the month by
  const month = today().slice(0, 7);
  const clTaken = clUsed(await clMonths(id, `${month}-01`, `${month}-07`)) || null;
  // the applicant sees what they applied for at once, approved or not yet; next month too, as most leave is asked ahead
  const entries = (await entriesOf([id], { pendingToo: true })).get(Number(id)) || [];
  const adjustments = (await adjustmentsOf([id])).get(Number(id));
  const summary = summarise(entries, today(), adjustments);
  const [y, m] = today().split('-').map(Number);
  summary.next = summarise(entries, new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10), adjustments);
  res.json({ success: true, data: { byPrincipal: await isPrincipal(id), me, today: today(), clUsed: clTaken, summary, forms, older } });
});

export const getOverview = asyncHandler(async (req, res, next) => {
  if (!seesAll(req) && !isHod(req)) return next(new ErrorResponse('Not authorized to access this route', 403));
  const staff = await select(
    `SELECT f.faculty_id id, f.faculty_college_code code, f.Name name, f.designation, COALESCE(d.short_name, d.full_name) department
       FROM faculty_profiles f LEFT JOIN departments d ON d.id = f.department_id
      WHERE f.status = 'active' ${isHod(req) ? 'AND f.department_id = :dept' : ''} ORDER BY department, f.Name`, { dept: req.user.department_id || 0 });
  const entries = await entriesOf(staff.map((s) => s.id));
  const adjustments = await adjustmentsOf(staff.map((s) => s.id));
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: staff.map((s) => ({ ...s, ...summarise(entries.get(s.id) || [], today(), adjustments.get(s.id)) })) });
});

// ---------- forms ----------
const text = (value, max) => String(value ?? '').trim().slice(0, max);
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** Each form with the class hours it handed over and what each colleague answered. */
async function withHours(forms) {
  const rows = forms.length ? await select(
    `SELECT h.id, h.form_id, DATE_FORMAT(h.alteration_date, '%Y-%m-%d') date, h.period_slot_id periodSlotId, h.master_id masterId,
            h.substitute_faculty_id substituteId, h.class_id classId, h.substitute_status status, f.Name substitute,
            CONCAT_WS(' ', c.name, c.section) className, s.subject_name subject
       FROM hour_alterations h JOIN faculty_profiles f ON f.faculty_id = h.substitute_faculty_id
       JOIN classes c ON c.id = h.class_id JOIN subjects s ON s.id = h.subject_id
      WHERE h.form_id IN (:ids) ORDER BY h.alteration_date, h.period_slot_id`, { ids: forms.map((f) => f.id) }) : [];
  const proofs = forms.length ? await StaffLeaveProof.findAll({ where: { form_id: forms.map((f) => f.id) }, attributes: ['form_id'], raw: true }) : [];
  const proved = new Set(proofs.map((p) => p.form_id));
  const names = await hourNames();
  const parsed = forms.map((f) => ({ ...f, details: detailsOf(f) }));
  const splits = await splitsOf(parsed);
  // forms now with the FCSE head rather than the department's HOD
  const atFcse = new Set();
  for (const f of parsed) if (f.status === 'pending' && await pendingSeat(f.faculty_id, f.details) === 'fcse') atFcse.add(f.id);
  return parsed.map((f) => ({
    ...f,
    ...(atFcse.has(f.id) && { atFcse: true }),
    ...(splits.has(f.id) ? { split: splits.get(f.id) } : {}),
    hasProof: proved.has(f.id),
    hours: rows.filter((r) => r.form_id === f.id).map((r) => ({ ...r, periodLabel: names.ofMaster(r.masterId, r.periodSlotId) })),
  }));
}

/** The part of the day a form covers, from what was typed. */
const windowOf = (kind, q) => {
  const from = String(q.from || '');
  const to = kind === 'permission' ? from : String(q.to || from);
  return {
    from, to,
    half: kind === 'cl' && from === to && ['morning', 'afternoon'].includes(q.half) ? q.half : undefined,
    slot: kind === 'permission' && Object.hasOwn(SLOTS, q.slot) ? q.slot : undefined,
  };
};

// the clock in India, as HH:MM
const nowHM = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

export const getPeriods = asyncHandler(async (req, res, next) => {
  const id = staffId(req);
  if (!id) return next(new ErrorResponse('Leave forms are for staff logins', 403));
  const window = windowOf(req.query.kind, req.query);
  if (!isDate(window.from) || !isDate(window.to) || window.to < window.from) return next(new ErrorResponse('Choose valid dates', 400));
  if (workingDates(window.from, window.to).length > 120) return next(new ErrorResponse('That is too many days for one form', 400));
  const months = req.query.kind === 'cl' ? await clMonths(id, window.from, window.to) : [];
  const split = months.length ? splitCl(workingDates(window.from, window.to), window.half, Object.fromEntries(months.map((m) => [m.month, m.left]))) : null;
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: { ...(await periodsFor(id, window)), clUsed: (months.length && clUsed(months)) || null, split, slotsPassed: req.query.kind === 'permission' ? passedSlots(window.from, today(), nowHM()) : [] } });
});

const tell = (values) => models.PushNotification.create({ category: 'hour_alteration', ...values }).catch((e) => console.warn('Notification failed:', e.message));

const requestsPage = async (facultyId) => ((await select('SELECT role_id FROM faculty_profiles WHERE faculty_id = :facultyId', { facultyId }))[0]?.role_id === 7
  ? '/admin/department-admin/leave?tab=approvals' : '/faculty/leave-management?tab=approvals');

const PRINCIPAL_ROLE = 4;
const isPrincipal = async (facultyId) => (await select('SELECT role_id FROM faculty_profiles WHERE faculty_id = :facultyId', { facultyId }))[0]?.role_id === PRINCIPAL_ROLE;

/** A form is approved: only now does the timetable change, for that one day. */
async function applyHours(hours, facultyId, transaction) {
  for (const alt of hours) {
    const overlayId = await applyToTimetable(alt, facultyId, transaction);
    await alt.update({ hod_status: 'approved', reviewed_at: new Date(), overlay_id: overlayId }, { transaction });
  }
}

/** Where a form starts: the Principal's own needs no approval, an HOD's goes to the Vice Principal, the Vice Principal's to the Principal. */
async function firstStage(facultyId) {
  // IT and AI&DS teaching staff, their HODs too, are also approved by the FCSE head
  if (await needsFcse(facultyId)) return 'pending';
  const [me] = await select('SELECT role_id, email, department_id, staff_type, designation FROM faculty_profiles WHERE faculty_id = :facultyId', { facultyId });
  if (Object.values(STAFF_RECORD_OF).includes(String(me?.email).toLowerCase())) return 'vp_approved';
  if (me?.role_id === PRINCIPAL_ROLE) return 'approved';
  // electricians answer to the Vice Principal and the Principal, with no head of department before them
  if (me?.staff_type === 'non_teaching' && /electrician/i.test(me?.designation || '')) return 'hod_approved';
  return me?.role_id === 7 || !(await headOf(me?.department_id)) ? 'hod_approved' : 'pending';
}

// IT and AI&DS teaching staff: their HOD, then the FCSE head (the CSE HOD), then the Vice Principal and the Principal
const FCSE_UNDER = ['IT', 'AI&DS'];
// lab assistants whose first approval is a named department's HOD, and then the FCSE head
const ROUTED = { 'lawrence@nscet.org': 'IT', 'kavitha@nscet.org': 'AI&DS' };
const standing = async (facultyId) => (await select(
  `SELECT f.email, f.role_id role, f.staff_type type, d.short_name dept, f.department_id departmentId FROM faculty_profiles f
     LEFT JOIN departments d ON d.id = f.department_id WHERE f.faculty_id = :facultyId`, { facultyId }))[0];
const needsFcse = async (facultyId) => {
  const who = await standing(facultyId);
  if (!who) return false;
  return Boolean(ROUTED[String(who.email).toLowerCase()]) || (who.type !== 'non_teaching' && FCSE_UNDER.includes(who.dept));
};
/** The department whose HOD approves first: the applicant's own, unless they are routed to another. */
const approvingDept = async (facultyId) => {
  const who = await standing(facultyId);
  const other = ROUTED[String(who?.email).toLowerCase()];
  return other ? (await select('SELECT id FROM departments WHERE short_name = :other', { other }))[0]?.id : who?.departmentId;
};
/** Whom a pending form waits for: 'fcse' once the department HOD has signed, or at once for that HOD's own form. */
async function pendingSeat(facultyId, details) {
  if (!await needsFcse(facultyId)) return 'hod';
  const who = await standing(facultyId);
  return details.signed?.hod || who.role === 7 || !(await headOf(await approvingDept(facultyId))) ? 'fcse' : 'hod';
}
const fcseHead = async () => (await select(
  "SELECT f.faculty_id id FROM faculty_profiles f JOIN departments d ON d.id = f.department_id WHERE d.short_name = 'CSE' AND f.role_id = 7 AND f.status = 'active' LIMIT 1"))[0]?.id;

const headOf = async (departmentId) => (await select("SELECT faculty_id id FROM faculty_profiles WHERE role_id = 7 AND status = 'active' AND department_id = :d LIMIT 1", { d: departmentId || 0 }))[0]?.id;

const KIND = { cl: 'Leave', od: 'On duty', permission: 'Permission' };

/** Alerts whoever the form now waits for, or the applicant once it is decided. */
async function announce(form) {
  const [who] = await select('SELECT Name name, role_id, department_id FROM faculty_profiles WHERE faculty_id = :id', { id: form.faculty_id });
  const base = { category: 'leave', reference_id: form.id, department_id: who?.department_id ?? null };
  const waiting = `${who?.name || 'A staff member'}'s ${KIND[form.kind].toLowerCase()} form is waiting for your approval.`;
  const office = { ...base, department_id: null, recipient_id: null, title: 'Leave form to approve', message: waiting, action_url: '/admin/executive/leave-forms/approvals' };
  if (form.status === 'pending') {
    const fcse = (await pendingSeat(form.faculty_id, detailsOf(form))) === 'fcse';
    const hod = fcse ? await fcseHead() : await headOf(await approvingDept(form.faculty_id));
    if (hod) await tell({ ...base, recipient_type: 'department-admin', recipient_id: hod, title: 'Leave form to approve', message: waiting, action_url: '/admin/department-admin/leave' });
  } else if (form.status === 'hod_approved') await tell({ ...office, recipient_type: 'vice-principal' });
  else if (form.status === 'vp_approved') await tell({ ...office, recipient_type: 'executiveadmin' });
  else if (['approved', 'rejected'].includes(form.status)) {
    const hod = who?.role_id === 7;
    await tell({
      ...base, ...staffRecipient(form.faculty_id, who?.role_id),
      title: `${KIND[form.kind]} ${form.status}`, message: `Your ${KIND[form.kind].toLowerCase()} form was ${form.status}.`,
      action_url: hod ? '/admin/department-admin/leave' : [3, 4].includes(Number(who?.role_id)) ? '/admin/executive/leave-forms/approvals' : '/faculty/leave-management',
    });
  }
}

/** The applicant is told to choose again. */
const tellDeclined = async (form, departmentId, byName, what) => tell({
  category: 'leave', recipient_id: form.faculty_id, department_id: departmentId, reference_id: form.id,
  ...(await mine(form.faculty_id)),
  title: 'Choose another staff member', message: `${byName} did not accept ${what}. Open My Requests and give it to someone else.`,
});

/** The applicant's own leave page: HODs live under the department admin screens. */
const mine = async (facultyId) => {
  const role = (await select('SELECT role_id FROM faculty_profiles WHERE faculty_id = :facultyId', { facultyId }))[0]?.role_id;
  const action_url = role === 7 ? '/admin/department-admin/leave?tab=requests' : [3, 4].includes(Number(role)) ? '/admin/executive/leave-forms/approvals' : '/faculty/leave-management?tab=requests';
  return { recipient_type: staffRecipient(facultyId, role).recipient_type, action_url };
};

/** Once every colleague has agreed, to every class and every department work, the form goes up. */
async function moveUpIfAgreed(form) {
  if (form.status !== 'substitutes') return;
  const waiting = await models.HourAlteration.count({ where: { form_id: form.id, substitute_status: { [Op.ne]: 'accepted' } } });
  if (waiting || (detailsOf(form).departmentWork || []).some((w) => w.status !== 'accepted')) return;
  const status = await firstStage(form.faculty_id);
  await sequelize.transaction(async (transaction) => {
    await form.update({ status }, { transaction });
    if (status === 'approved') await applyHours(await models.HourAlteration.findAll({ where: { form_id: form.id }, transaction }), form.faculty_id, transaction);
  });
  await announce(form);
}

export async function substituteAnswered(alt, accepted, byName) {
  const form = await StaffLeaveForm.findByPk(alt.form_id);
  if (!form) return;
  if (!accepted) return tellDeclined(form, alt.department_id, byName, `your class on ${alt.alteration_date}`);
  // the time each colleague signed, printed under the signature; locked so two answers at once both stay
  await sequelize.transaction(async (transaction) => {
    await form.reload({ transaction, lock: true });
    const details = detailsOf(form);
    await form.update({ details: { ...details, accepted: { ...details.accepted, [alt.id]: new Date().toISOString() } } }, { transaction });
  });
  await moveUpIfAgreed(form);
}

/** Department work: the colleague answers `{ accept }`; after a refusal the applicant names another with `{ facultyId }`. */
export const answerWork = asyncHandler(async (req, res, next) => {
  const me = staffId(req);
  const i = Number(req.params.index);
  const reassigning = req.body?.facultyId !== undefined;
  const staff = reassigning && me ? await staffFor(me, []) : [];
  let form;
  let work;
  // the row is locked: two colleagues may answer the same form at once
  const problem = await sequelize.transaction(async (transaction) => {
    form = await StaffLeaveForm.findByPk(Number(req.params.id) || 0, { transaction, lock: true });
    // a copy: changing the stored object in place would look unchanged to Sequelize and not be saved
    const details = form ? structuredClone(detailsOf(form)) : {};
    work = details.departmentWork?.[i];
    if (!me || !work || (reassigning ? form.faculty_id : work.facultyId) !== me) return [404, 'Work not found'];
    if (DEAD.includes(form.status)) return [400, `This form is already ${form.status}`];
    if (reassigning) {
      const person = staff.find((s) => s.own && s.id === Number(req.body.facultyId) && s.id !== work.facultyId);
      if (work.status !== 'rejected') return [400, 'This work does not need a new staff member'];
      if (!person) return [400, 'Choose another staff member of your department'];
      Object.assign(work, { facultyId: person.id, faculty: person.name, status: 'pending' });
    } else {
      if (form.status !== 'substitutes' || (work.status && work.status !== 'pending')) return [400, 'You have already answered this work'];
      work.status = req.body?.accept === true ? 'accepted' : 'rejected';
    }
    await form.update({ details: { ...details, departmentWork: details.departmentWork.map((w, n) => (n === i ? work : w)) } }, { transaction });
    return null;
  });
  if (problem) return next(new ErrorResponse(problem[1], problem[0]));
  if (reassigning) {
    await tell({
      recipient_type: 'faculty', recipient_id: work.facultyId, department_id: req.user.department_id, reference_id: form.id,
      title: 'Department work', message: `${nameOf(req)} gave you "${work.name}". Accept or decline it.`, action_url: await requestsPage(work.facultyId),
    });
  } else if (work.status === 'rejected') await tellDeclined(form, req.user.department_id, nameOf(req), `the work "${work.name}"`);
  else await moveUpIfAgreed(form);
  res.json({ success: true, data: form });
});

export const reassign = asyncHandler(async (req, res, next) => {
  const row = await models.HourAlteration.findByPk(Number(req.params.id) || 0);
  if (!row || !row.form_id || row.requesting_faculty_id !== staffId(req)) return next(new ErrorResponse('Hour not found', 404));
  if (row.substitute_status !== 'rejected' || row.hod_status !== 'pending') return next(new ErrorResponse('This hour does not need a new staff member', 400));
  const date = String(row.alteration_date);
  const [{ day }] = await select('SELECT DAYNAME(:date) day', { date });
  const staff = await staffFor(row.requesting_faculty_id, [{ key: 'k', date, day, periodSlotId: row.period_slot_id, classId: row.class_id }]);
  const next_ = staff.find((s) => s.id === Number(req.body?.facultyId));
  if (!next_ || next_.busy.length || !canCover(next_, row.class_id)) return next(new ErrorResponse('Choose a free staff member of your department or of that class', 400));
  await row.update({ substitute_faculty_id: next_.id, substitute_status: 'pending' });
  await tell({
    recipient_type: 'faculty', recipient_id: next_.id, department_id: row.department_id, reference_id: row.id,
    title: 'Class to cover', message: `${req.user.Name || 'A colleague'} asked you to take a class on ${date}.`, action_url: await requestsPage(next_.id),
  });
  res.json({ success: true, data: {} });
});

export const createForm = asyncHandler(async (req, res, next) => {
  const id = staffId(req);
  if (!id) return next(new ErrorResponse('Leave forms are for staff logins', 403));
  const body = req.body || {};
  const kind = body.kind;
  if (!['cl', 'od', 'permission'].includes(kind)) return next(new ErrorResponse('Choose the form', 400));
  const from = String(body.from || '');
  const to = kind === 'permission' ? from : String(body.to || from);
  if (!isDate(from) || !isDate(to) || to < from) return next(new ErrorResponse('Choose valid dates', 400));
  if (from < today()) return next(new ErrorResponse('That date is already past. Choose today or a later day.', 400));
  if (from < firstOpenDay()) return next(new ErrorResponse(TOO_LATE, 400));
  const days = workingDates(from, to).length;
  if (!days) return next(new ErrorResponse('The dates you chose are a Sunday', 400));
  if (days > 120) return next(new ErrorResponse('That is too many days for one form', 400));
  const purpose = text(body.purpose, 1000);
  if (!purpose) return next(new ErrorResponse(kind === 'cl' ? 'Write the reason for leave' : 'Write the purpose', 400));

  const window = windowOf(kind, body);
  const details = { purpose, days };
  if (kind === 'cl') {
    details.leaveType = ['CL', 'ML', 'Special', 'LOP'].includes(body.leaveType) ? body.leaveType : 'CL';
    details.address = text(body.address, 500);
    if (window.half) Object.assign(details, { half: window.half, days: 0.5 });
  }
  if (kind === 'od') {
    details.place = text(body.place, 300);
    if (!details.place) return next(new ErrorResponse('Write the place of duty', 400));
  }
  if (kind === 'permission') {
    if (!window.slot) return next(new ErrorResponse('Choose morning or evening', 400));
    if (passedSlots(from, today(), nowHM()).includes(window.slot)) return next(new ErrorResponse(`That time has already passed today. Choose a later time or another day.`, 400));
    details.slot = window.slot;
    const month = from.slice(0, 7);
    const used = await StaffLeaveForm.findOne({
      where: { faculty_id: id, kind, status: { [Op.notIn]: DEAD }, from_date: { [Op.between]: [`${month}-01`, `${month}-31`] } },
    });
    if (used) return next(new ErrorResponse('You have already taken your one hour permission for this month', 400));
  } else {
    const others = await StaffLeaveForm.findAll({
      where: { faculty_id: id, kind, status: { [Op.notIn]: DEAD }, from_date: { [Op.lte]: to }, to_date: { [Op.gte]: from } }, raw: true,
    });
    // a morning and an afternoon of the same day are two separate forms
    const halfOf = (f) => (typeof f.details === 'string' ? JSON.parse(f.details) : f.details)?.half;
    if (others.some((f) => !details.half || !halfOf(f) || halfOf(f) === details.half)) return next(new ErrorResponse('You already have a form for these dates', 400));
  }

  if (kind === 'cl' && details.leaveType === 'CL') {
    const used = clUsed(await clMonths(id, from, to));
    if (used) return next(new ErrorResponse(`You have already used your casual leave for ${used}. Choose Loss Of Pay (LOP) instead.`, 400));
  }

  // every class hour goes to a free colleague of the department, or to someone of another department who teaches that class
  const { periods, staff } = await periodsFor(id, window);
  const chosen = body.substitutes || {};
  const given = periods.map((p) => ({ ...p, to: staff.find((s) => s.id === Number(chosen[p.key]) && !s.busy.includes(p.key) && canCover(s, p.classId)) }));
  if (given.some((p) => !p.to)) return next(new ErrorResponse('Give every listed class to a free staff member of your department or of that class', 400));
  details.alternates = given.map((p) => ({ date: p.date, period: p.periodLabel, className: p.className, subject: p.subject, faculty: p.to.name }));

  // optional: other department work handed to colleagues for the days away
  const asked = Array.isArray(body.departmentWork) ? body.departmentWork : [];
  if (asked.length > 50) return next(new ErrorResponse('That is too many works for one form', 400));
  const work = asked.map((w) => {
    const person = staff.find((s) => s.own && s.id === Number(w?.facultyId));
    return { name: text(w?.name, 200), description: text(w?.description, 1000), facultyId: person?.id, faculty: person?.name, status: 'pending' };
  });
  if (work.some((w) => !w.name || !w.facultyId)) return next(new ErrorResponse('Give each department work a name and a staff member of your department', 400));
  if (work.length) details.departmentWork = work;

  const proof = body.proof?.data ? await readProof(body.proof) : null;

  const [me] = await select('SELECT department_id FROM faculty_profiles WHERE faculty_id = :id', { id });
  const start = await firstStage(id);
  const row = await sequelize.transaction(async (transaction) => {
    const form = await StaffLeaveForm.create(
      { faculty_id: id, kind, from_date: from, to_date: to, details, status: given.length || work.length ? 'substitutes' : start },
      { transaction });
    if (proof) await StaffLeaveProof.create({ form_id: form.id, ...proof }, { transaction });
    for (const p of given) {
      await models.HourAlteration.create({
        form_id: form.id, department_id: me.department_id, class_id: p.classId, master_id: p.masterId, subject_id: p.subjectId,
        substitute_subject_id: p.subjectId, period_slot_id: p.periodSlotId, alteration_date: p.date,
        requesting_faculty_id: id, substitute_faculty_id: p.to.id, reason: `${kind === 'od' ? 'On Duty' : 'Leave'}: ${purpose}`,
      }, { transaction });
    }
    return form;
  });
  for (const p of given) {
    await tell({
      recipient_type: 'faculty', recipient_id: p.to.id, department_id: me.department_id, reference_id: row.id,
      title: 'Class to cover', message: `${req.user.Name || 'A colleague'} asked you to take ${p.className} on ${p.date} (Period ${p.periodLabel}).`,
      action_url: await requestsPage(p.to.id),
    });
  }
  for (const w of work) {
    await tell({
      recipient_type: 'faculty', recipient_id: w.facultyId, department_id: me.department_id, reference_id: row.id,
      title: 'Department work', message: `${req.user.Name || 'A colleague'} gave you "${w.name}" (${from === to ? from : `${from} to ${to}`}).`,
      action_url: await requestsPage(w.facultyId),
    });
  }
  if (row.status !== 'substitutes') await announce(row);
  res.status(201).json({ success: true, data: row });
});

const detailsOf = (row) => (typeof row.details === 'string' ? JSON.parse(row.details) : row.details || {});
const nameOf = (req) => req.user.Name || req.user.name || req.user.email;

/** Cancels an older-screen leave. An approved one becomes an approved form first, so the Leave Admin can reverse it like any other. */
export const cancelOlder = asyncHandler(async (req, res, next) => {
  const id = staffId(req);
  const [old] = id ? await select(
    `SELECT id, leaveType, status, reason, DATE_FORMAT(startDate, '%Y-%m-%d') \`from\`, DATE_FORMAT(endDate, '%Y-%m-%d') \`to\` FROM leaves
      WHERE id = :leave AND applicantType = 'faculty' AND applicantId = :id AND status NOT IN ('rejected', 'cancelled')`, { leave: Number(req.params.id) || 0, id }) : [];
  if (!old) return next(new ErrorResponse('Leave not found', 404));
  const approved = old.status === 'approved';
  const reason = text(req.body?.reason, 500);
  if (approved && !reason) return next(new ErrorResponse('Write why you want to cancel this approved leave', 400));
  const form = await sequelize.transaction(async (transaction) => {
    await sequelize.query("UPDATE leaves SET status = 'cancelled', overall_status = 'cancelled' WHERE id = :leave", { replacements: { leave: old.id }, transaction });
    if (!approved) return null;
    return StaffLeaveForm.create({
      faculty_id: id, kind: old.leaveType === 'On-Duty' ? 'od' : 'cl', from_date: old.from, to_date: old.to, status: 'approved',
      details: { purpose: old.reason || 'Leave from the older screen', days: workingDates(old.from, old.to).length, leaveType: 'CL', olderLeaveId: old.id },
    }, { transaction });
  });
  if (form) await askReversal(req, form, reason);
  res.json({ success: true, data: {} });
});

/** Before approval the applicant cancels at once; approved leave only asks the Leave Admin to reverse it. */
export const cancelForm = asyncHandler(async (req, res, next) => {
  const row = await StaffLeaveForm.findByPk(Number(req.params.id) || 0);
  if (!row || row.faculty_id !== staffId(req)) return next(new ErrorResponse('Form not found', 404));
  if (row.status === 'cancel_requested') return next(new ErrorResponse('The Super Admin already has your cancellation request', 400));
  if (DEAD.includes(row.status)) return next(new ErrorResponse(`This form is already ${row.status}`, 400));
  if (detailsOf(row).earlyReturn?.status === 'requested') return next(new ErrorResponse('Your request to cancel the remaining days is still waiting', 400));
  const reason = text(req.body?.reason, 500);
  const approved = row.status === 'approved';
  if (approved && !reason) return next(new ErrorResponse('Write why you want to cancel this approved leave', 400));
  await askReversal(req, row, reason);
  res.json({ success: true, data: row });
});

/** Cancels a form that is not approved yet; asks the Super Admin about one that is. */
async function askReversal(req, row, reason) {
  const approved = row.status === 'approved';
  const cancel = { reason: reason || 'Cancelled before approval', at: new Date().toISOString() };
  await sequelize.transaction(async (transaction) => {
    await row.update({ status: approved ? 'cancel_requested' : 'cancelled', details: { ...detailsOf(row), cancel } }, { transaction });
    if (!approved) await models.HourAlteration.update({ hod_status: 'rejected' }, { where: { form_id: row.id }, transaction });
  });
  if (approved) {
    await tell({
      category: 'leave', recipient_type: 'superadmin', recipient_id: null, reference_id: row.id, title: 'Leave cancellation request',
      message: `${nameOf(req)} asks to cancel approved ${KIND[row.kind].toLowerCase()} (${row.from_date}).`, action_url: '/admin/superadmin/leave?tab=requests',
    });
  } else await tellApprovers(row);
}

/** The leave is off: everyone who approved it is told. */
async function tellApprovers(row) {
  const { signed, office, cancel, olderLeaveId } = detailsOf(row);
  // not the steps the Leave Admin passed: that person never approved
  let seats = Object.keys(signed || {}).filter((seat) => !signed[seat].office);
  // approved before signatures were recorded: everyone on that form's path
  if (!signed && !office && row.status === 'reversed') {
    seats = { pending: ['hod', 'vice', 'principal'], hod_approved: ['vice', 'principal'], vp_approved: ['principal'] }[await firstStage(row.faculty_id)] || [];
  }
  const applicant = await applicantOf(row);
  let hodId = row.hod_id;
  if (olderLeaveId) {
    // the older screen had two approvers, the HOD and then the Principal's office
    seats = seats.filter((seat) => seat !== 'vice');
    hodId = (await select("SELECT faculty_id id FROM faculty_profiles WHERE role_id = 7 AND status = 'active' AND department_id = :d LIMIT 1", { d: applicant?.departmentId || 0 }))[0]?.id;
  }
  const dates = row.to_date === row.from_date ? row.from_date : `${row.from_date} to ${row.to_date}`;
  const office_ = { recipient_id: null, action_url: '/admin/executive/leave-forms/approvals' };
  const to = {
    hod: hodId && { recipient_type: 'department-admin', recipient_id: hodId, action_url: '/admin/department-admin/leave' },
    fcse: detailsOf(row).fcseId && { recipient_type: 'department-admin', recipient_id: detailsOf(row).fcseId, action_url: '/admin/department-admin/leave' },
    vice: { ...office_, recipient_type: 'vice-principal' },
    principal: { ...office_, recipient_type: 'executiveadmin' },
  };
  for (const seat of seats) {
    if (!to[seat]) continue;
    await tell({
      category: 'leave', reference_id: row.id, ...to[seat], title: `${KIND[row.kind]} cancelled`,
      message: `${applicant?.name || 'A staff member'} cancelled the ${KIND[row.kind].toLowerCase()} of ${dates} that you approved.${cancel?.reason ? ` Reason: ${cancel.reason}` : ''}`,
    });
  }
}

/** Undoes what the older screen's approval did: class transfers, the leave schedule, the "On-Leave" staff entry and its old balance. Returns the substitutes. */
async function undoOlderLeave(leaveId, transaction) {
  const run = (sql, replacements) => sequelize.query(sql, { replacements, transaction });
  const covers = await select('SELECT DISTINCT substitute_faculty_id id FROM timetable_overlay WHERE leave_request_id = :leaveId AND status = \'active\' AND substitute_faculty_id IS NOT NULL', { leaveId });
  await run("UPDATE timetable_overlay SET status = 'cancelled' WHERE leave_request_id = :leaveId", { leaveId });
  const [scheduled] = await run('SELECT id FROM faculty_leave_schedules WHERE leave_id = :leaveId AND is_active = 1', { leaveId });
  // only an approval that went through the timetable step wrote the rest
  if (scheduled.length) {
    await run('UPDATE faculty_leave_schedules SET is_active = 0 WHERE leave_id = :leaveId', { leaveId });
    await run(`DELETE a FROM staff_attendance_entry a JOIN leaves l ON l.id = :leaveId AND a.staff_id = l.applicantId AND DATE(a.work_date) BETWEEN DATE(l.startDate) AND DATE(l.endDate)
                WHERE a.attendance_status = 'On-Leave' AND a.period_session_number IS NULL`, { leaveId });
    await run(`UPDATE leave_balance_v2 b JOIN leaves l ON l.id = :leaveId AND b.faculty_id = l.applicantId AND b.academic_year = YEAR(l.updatedAt)
                 JOIN leave_types t ON t.id = b.leave_type_id AND t.name = CONCAT(l.leaveType, ' Leave')
                  SET b.total_used = GREATEST(0, b.total_used - l.totalDays), b.total_remaining = b.total_remaining + l.totalDays`, { leaveId });
  }
  return covers.map((c) => c.id);
}

/** The Super Admin's answer. Approving undoes the timetable changes; balances follow from the status. */
/**
 * The IT HOD's casual leave and on duty start again, asked for on 31-12-2026: the requests made until then are cancelled
 * (kept in the records), so the balance counts none of them. One-hour permissions stay as they are. Runs once.
 */
export async function resetHodLeave() {
  const KEY = 'it_hod_leave_reset_2026';
  if (await models.SystemSetting.findByPk(KEY)) return;
  const hod = await models.Faculty.findOne({ where: { email: 'hodit@nscet.org' }, attributes: ['faculty_id'] });
  if (!hod) return;
  const id = hod.faculty_id;
  const until = '2027-01-01';
  const forms = await StaffLeaveForm.findAll({ where: { faculty_id: id, kind: ['cl', 'od'], status: { [Op.notIn]: DEAD }, created_at: { [Op.lt]: new Date(`${until}T00:00:00+05:30`) } } });
  const older = await select(
    `SELECT id FROM leaves WHERE applicantType = 'faculty' AND applicantId = :id AND leaveType IN ('Casual', 'Personal', 'On-Duty')
       AND status NOT IN ('rejected', 'cancelled') AND createdAt < :until`, { id, until });
  await sequelize.transaction(async (transaction) => {
    for (const row of forms) {
      for (const alt of await models.HourAlteration.findAll({ where: { form_id: row.id }, transaction })) {
        if (alt.overlay_id) await models.TimetableOverlay.destroy({ where: { id: alt.overlay_id, substitute_faculty_id: alt.substitute_faculty_id }, transaction });
        await alt.update({ hod_status: 'rejected', overlay_id: null }, { transaction });
      }
      await row.update({ status: 'cancelled', details: { ...detailsOf(row), cancel: { reason: 'Leave account reset', at: new Date().toISOString() } } }, { transaction });
    }
    for (const leave of older) {
      await undoOlderLeave(leave.id, transaction);
      await sequelize.query("UPDATE leaves SET status = 'cancelled', overall_status = 'cancelled' WHERE id = :leave", { replacements: { leave: leave.id }, transaction });
    }
    await models.SystemSetting.create({ key: KEY, value: { forms: forms.map((f) => f.id), older: older.map((l) => l.id) } }, { transaction });
  });
  console.log(`IT HOD leave reset: ${forms.length} form(s), ${older.length} older leave(s) cancelled`);
}

export const decideReversal = asyncHandler(async (req, res, next) => {
  const row = await StaffLeaveForm.findByPk(Number(req.params.id) || 0);
  if (!row) return next(new ErrorResponse('Form not found', 404));
  if (row.status !== 'cancel_requested') return next(new ErrorResponse('This form has no cancellation waiting', 400));
  const approve = req.body?.approve === true;
  const remarks = text(req.body?.remarks, 500) || null;
  if (!approve && !remarks) return next(new ErrorResponse('Write why the cancellation is refused', 400));
  const hours = await models.HourAlteration.findAll({ where: { form_id: row.id } });
  let olderCovers = [];
  await sequelize.transaction(async (transaction) => {
    const reversal = { approved: approve, by: nameOf(req), at: new Date().toISOString(), remarks };
    await row.update({ status: approve ? 'reversed' : 'approved', details: { ...detailsOf(row), reversal } }, { transaction });
    if (!approve) return;
    if (detailsOf(row).olderLeaveId) olderCovers = await undoOlderLeave(detailsOf(row).olderLeaveId, transaction);
    for (const alt of hours) {
      // only the change this leave made: the substitute must still be the same person
      if (alt.overlay_id) await models.TimetableOverlay.destroy({ where: { id: alt.overlay_id, substitute_faculty_id: alt.substitute_faculty_id }, transaction });
      await alt.update({ hod_status: 'rejected', overlay_id: null }, { transaction });
    }
  });
  const kind = KIND[row.kind].toLowerCase();
  await tell({
    category: 'leave', ...(await mine(row.faculty_id)), recipient_id: row.faculty_id, reference_id: row.id,
    title: approve ? 'Leave cancelled' : 'Cancellation refused',
    message: approve ? `Your ${kind} of ${row.from_date} is cancelled and your balance is restored.` : `Your ${kind} of ${row.from_date} stays approved. ${remarks}`,
  });
  if (approve) {
    await tellApprovers(row);
    for (const id of new Set([...hours.map((h) => h.substitute_faculty_id), ...olderCovers])) {
      await tell({
        category: 'leave', recipient_type: 'faculty', recipient_id: id, reference_id: row.id,
        title: 'Class cover not needed', message: `The ${kind} of ${row.from_date} was cancelled, so you no longer take that class.`, action_url: await requestsPage(id),
      });
    }
  }
  res.json({ success: true, data: row });
});

// ---------- giving back the days not taken ----------

/** Who answers: faculty → HOD, HOD → Vice Principal, Vice Principal → Principal, Principal → Secretary. */
const returnApprover = async (facultyId) => ((await standing(facultyId))?.role === 7 && await needsFcse(facultyId) ? 'vice' : { pending: 'hod', hod_approved: 'vice', vp_approved: 'principal', approved: 'secretary' }[await firstStage(facultyId)]);
const RETURN_ROLES = { vice: ['viceprincipal'], principal: ['executiveadmin', 'principal'], secretary: ['secretary'] };
async function mayAnswerReturn(req, row) {
  const who = await returnApprover(row.faculty_id);
  if (who !== 'hod') return RETURN_ROLES[who].includes(role(req));
  return isHod(req) && row.faculty_id !== req.user.faculty_id && await approvingDept(row.faculty_id) === req.user.department_id;
}
const dayBefore = (date) => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Back early from an approved leave: `{ from, reason }`, the first day that is not needed. */
export const requestReturn = asyncHandler(async (req, res, next) => {
  const row = await StaffLeaveForm.findByPk(Number(req.params.id) || 0);
  if (!row || row.faculty_id !== staffId(req)) return next(new ErrorResponse('Form not found', 404));
  const details = detailsOf(row);
  const from = String(req.body?.from || '');
  const reason = text(req.body?.reason, 500);
  if (row.status !== 'approved' || row.kind === 'permission' || details.olderLeaveId) return next(new ErrorResponse('Only an approved leave or on duty form can give days back', 400));
  if (details.earlyReturn?.status === 'requested') return next(new ErrorResponse('Your request is already waiting', 400));
  if (!isDate(from) || from <= row.from_date || from > row.to_date) return next(new ErrorResponse('Choose a day after the first day of the leave. To cancel all of it, use Request cancellation.', 400));
  if (from < today()) return next(new ErrorResponse('Days already past cannot be given back. Choose today or a later day.', 400));
  if (!workingDates(from, row.to_date).length) return next(new ErrorResponse('There is no working day left to cancel', 400));
  if (!reason) return next(new ErrorResponse('Write why you are cancelling these days', 400));
  const approver = await returnApprover(row.faculty_id);
  await row.update({ details: { ...details, earlyReturn: { status: 'requested', from, originalTo: row.to_date, reason, at: new Date().toISOString() } } });

  const who = await applicantOf(row);
  const note = {
    category: 'leave', reference_id: row.id, department_id: null, recipient_id: null, title: 'Cancel remaining leave days',
    message: `${who?.name || 'A staff member'} asks to cancel the days from ${from} to ${row.to_date} of an approved ${KIND[row.kind].toLowerCase()}. ${reason}`,
    action_url: '/admin/executive/leave-forms/approvals',
  };
  if (approver === 'hod') {
    const departmentId = await approvingDept(row.faculty_id);
    const hod = await headOf(departmentId);
    if (hod) await tell({ ...note, recipient_type: 'department-admin', recipient_id: hod, department_id: departmentId, action_url: '/admin/department-admin/leave' });
  } else await tell({ ...note, recipient_type: { vice: 'vice-principal', principal: 'executiveadmin', secretary: 'secretary' }[approver] });
  res.json({ success: true, data: row });
});

/** Approving ends the leave the day before: those days go back to the balance and their classes back to the applicant. */
export const decideReturn = asyncHandler(async (req, res, next) => {
  const row = await StaffLeaveForm.findByPk(Number(req.params.id) || 0);
  if (!row) return next(new ErrorResponse('Form not found', 404));
  if (!await mayAnswerReturn(req, row)) return next(new ErrorResponse('This request is not waiting for you', 403));
  const details = detailsOf(row);
  const asked = details.earlyReturn;
  if (row.status !== 'approved' || asked?.status !== 'requested') return next(new ErrorResponse('No request is waiting for this form', 400));
  const approve = req.body?.approve === true;
  const remarks = text(req.body?.remarks, 500) || null;
  if (!approve && !remarks) return next(new ErrorResponse('Write why the request is refused', 400));
  const to = workingDates(row.from_date, dayBefore(asked.from)).pop() || row.from_date;
  const back = approve ? await models.HourAlteration.findAll({ where: { form_id: row.id, alteration_date: { [Op.gte]: asked.from } } }) : [];
  // office logins are named "Executive Admin": use the person's own name
  const by = (await officerNames())[{ viceprincipal: 'vice', executiveadmin: 'principal', principal: 'principal' }[role(req)]] || nameOf(req);
  await sequelize.transaction(async (transaction) => {
    const earlyReturn = { ...asked, status: approve ? 'approved' : 'refused', by, decidedAt: new Date().toISOString(), remarks };
    const days = approve ? workingDates(row.from_date, to).length * (details.half ? 0.5 : 1) : details.days;
    // what the printed form says was given back, from the newest first day to the leave's first end date
    const cancelledDays = approve ? { from: asked.from, to: details.cancelledDays?.to || asked.originalTo, by, at: earlyReturn.decidedAt } : details.cancelledDays;
    await row.update({ ...(approve ? { to_date: to } : {}), details: { ...details, days, earlyReturn, cancelledDays } }, { transaction });
    for (const alt of back) {
      // only the change this leave made: the substitute must still be the same person
      if (alt.overlay_id) await models.TimetableOverlay.destroy({ where: { id: alt.overlay_id, substitute_faculty_id: alt.substitute_faculty_id }, transaction });
      await alt.update({ hod_status: 'rejected', overlay_id: null }, { transaction });
    }
  });
  const dates = `${asked.from} to ${asked.originalTo}`;
  await tell({
    category: 'leave', ...(await mine(row.faculty_id)), recipient_id: row.faculty_id, reference_id: row.id,
    title: approve ? 'Remaining days cancelled' : 'Request refused',
    message: approve ? `Your leave from ${dates} is cancelled and your balance is restored.` : `Your leave from ${dates} stays approved. ${remarks}`,
  });
  for (const id of new Set(back.map((h) => h.substitute_faculty_id))) {
    await tell({
      category: 'leave', recipient_type: 'faculty', recipient_id: id, reference_id: row.id,
      title: 'Class cover not needed', message: `The leave from ${dates} was cancelled, so you no longer take those classes.`, action_url: await requestsPage(id),
    });
  }
  res.json({ success: true, data: row });
});

const applicantOf = async (row) => (await select(
  `SELECT f.faculty_college_code code, f.Name name, f.designation, f.department_id departmentId, COALESCE(d.short_name, d.full_name) department
     FROM faculty_profiles f LEFT JOIN departments d ON d.id = f.department_id WHERE f.faculty_id = :id`, { id: row.faculty_id }))[0];

/** The form, if this login may see it. */
async function formFor(req) {
  const row = await StaffLeaveForm.findByPk(Number(req.params.id) || 0);
  if (!row) throw new ErrorResponse('Form not found', 404);
  const applicant = await applicantOf(row);
  const allowed = row.faculty_id === staffId(req) || seesAll(req) || (isHod(req) && applicant?.departmentId === req.user.department_id)
    || (isHod(req) && isFcseHead(req.user) && await needsFcse(row.faculty_id))
    || (isHod(req) && await approvingDept(row.faculty_id) === req.user.department_id);
  if (!allowed) throw new ErrorResponse('Form not found', 404);
  return { row, applicant };
}
const approvedOnly = (row) => {
  if (!IN_FORCE.includes(row.status)) throw new ErrorResponse('The form can be downloaded only after every approval', 403);
};
// "22-12-2026, 10:05 am", India time
const stamp = (at) => (at ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(at)).replace(/\//g, '-') : null);

export const getProof = asyncHandler(async (req, res, next) => {
  const { row } = await formFor(req);
  const proof = await StaffLeaveProof.findOne({ where: { form_id: row.id }, raw: true });
  if (!proof) return next(new ErrorResponse('No proof was attached to this form', 404));
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: { name: proof.name, mime: proof.mime, data: proof.data } });
});

/** The PDF the screen drew of this form, given back with the proof joined after it. */
export const withProof = asyncHandler(async (req, res, next) => {
  const { row } = await formFor(req);
  approvedOnly(row);
  const proof = await StaffLeaveProof.findOne({ where: { form_id: row.id }, raw: true });
  if (!proof || !Buffer.isBuffer(req.body)) return next(new ErrorResponse('No proof was attached to this form', 404));
  res.set('Cache-Control', 'no-store');
  res.type('application/pdf').send(await appendProof(req.body, proof));
});

/** The leave office's one file of many forms. ?forms=12:1,15:2 lists each form and how many pages it was drawn on. */
export const withProofs = asyncHandler(async (req, res, next) => {
  const wanted = String(req.query.forms || '').split(',').map((f) => f.split(':').map(Number));
  if (!Buffer.isBuffer(req.body) || wanted.some(([id, pages]) => !(id > 0) || !(pages > 0))) return next(new ErrorResponse('No forms were sent', 400));
  const ids = wanted.map(([id]) => id);
  const rows = await StaffLeaveForm.findAll({ where: { id: ids } });
  if (rows.length !== new Set(ids).size) return next(new ErrorResponse('Form not found', 404));
  rows.forEach(approvedOnly);
  const proofs = new Map((await StaffLeaveProof.findAll({ where: { form_id: ids }, raw: true })).map((p) => [p.form_id, p]));
  res.set('Cache-Control', 'no-store');
  res.type('application/pdf').send(await insertProofs(req.body, wanted.map(([id, pages]) => ({ pages, proof: proofs.get(id) }))));
});

/** Everything the printed form needs, once every approval is in. */
export const getForm = asyncHandler(async (req, res) => {
  const { row, applicant } = await formFor(req);
  approvedOnly(row);
  const all = (await entriesOf([row.faculty_id])).get(row.faculty_id) || [];
  // the Principal's own form prints signed without anyone's approval; the Secretary signs it by hand
  const own = await isPrincipal(row.faculty_id);
  // the leave office approved in their place: only those who really signed appear on the form
  const office = detailsOf(row).office;
  const seat = (who, statuses) => !own && (office ? Boolean(detailsOf(row).signed?.[who]) : statuses.includes(row.status));
  // a department without a Head has no HOD step, so that box stays empty
  const noHead = !row.hod_id && !detailsOf(row).signed?.hod && !(await headOf(await approvingDept(row.faculty_id)));
  const hodSigned = !noHead && seat('hod', ['hod_approved', 'vp_approved', ...IN_FORCE]);
  const viceSigned = seat('vice', ['vp_approved', ...IN_FORCE]);
  const principalSigned = seat('principal', IN_FORCE);
  const officers = await officerNames();
  // the covering staff's lines are filled once they have accepted
  const [{ hours, split }] = await withHours([row.get({ plain: true })]);
  // classes of days given back are no longer covered
  const alternates = await Promise.all(hours.filter((h) => h.date <= row.to_date).map(async (h) => ({
    date: h.date, period: h.periodLabel, className: h.className, subject: h.subject, faculty: h.substitute,
    signedAt: stamp(detailsOf(row).accepted?.[h.id]),
    accepted: h.status === 'accepted',
  })));
  const form = row.get({ plain: true });
  const details = detailsOf(form);
  const [who] = await select('SELECT role_id, email FROM faculty_profiles WHERE faculty_id = :id', { id: row.faculty_id });
  const isVice = Object.values(STAFF_RECORD_OF).includes(String(who?.email).toLowerCase());
  const hodOwn = !own && !isVice && who?.role_id === 7;
  // who approved and when; the applicant's own seat is filled when the form is made
  const sent = { at: stamp(form.createdAt), by: applicant.name };
  // forms approved before the time was stored: the alert sent at that very moment has it
  const alerts = await select("SELECT recipient_type type, title, createdAt at FROM push_notifications WHERE category = 'leave' AND reference_id = :id ORDER BY id", { id: row.id });
  const alerted = {
    hod: alerts.find((a) => a.type === 'vice-principal'),
    vice: alerts.find((a) => a.type === 'executiveadmin' && a.title === 'Leave form to approve'),
    principal: alerts.find((a) => / approved$/.test(a.title)),
  };
  const sat = { hod: hodSigned, fcse: false, vice: viceSigned, principal: principalSigned };
  const [head] = await select('SELECT Name name FROM faculty_profiles WHERE faculty_id = :id', { id: row.hod_id || 0 });
  // the person's own name, not the name of an office login such as "Executive Admin"
  const [fcsePerson] = await select('SELECT Name name FROM faculty_profiles WHERE faculty_id = :id', { id: details.fcseId || 0 });
  const names = { hod: head?.name, fcse: fcsePerson?.name, ...officers };
  const given = (k) => {
    const signed = details.signed?.[k];
    if (signed) return { at: stamp(signed.at), by: signed.office ? signed.by : names[k] || signed.by };
    return sat[k] && alerted[k] ? { at: stamp(alerted[k].at), by: names[k] || '' } : null;
  };
  // the digital signature is for the HOD, Vice Principal and Principal only, and only where they themselves approved
  const hodId = hodOwn ? row.faculty_id : row.hod_id;
  const signature = (k, shown) => (shown && !details.signed?.[k]?.office ? (k === 'hod' ? hodSignature(hodId) : officerSignature(k)) : null);
  // the FCSE head's box, only on forms they signed
  const fcseBox = details.signed?.fcse ? given('fcse') : null;
  const signatures = {
    ...(fcseBox && { fcse: details.signed.fcse.office ? null : await hodSignature(details.fcseId) }),
    hod: await signature('hod', hodOwn || (!own && given('hod'))),
    vice: await signature('vice', isVice || (!own && given('vice'))),
    principal: await signature('principal', own || given('principal')),
  };
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    data: {
      signatures,
      hasProof: Boolean(await StaffLeaveProof.count({ where: { form_id: row.id } })),
      signed: {
        applicant: sent,
        hod: hodOwn ? sent : given('hod'),
        ...(fcseBox && { fcse: fcseBox }),
        vice: isVice ? sent : given('vice'),
        principal: own ? sent : given('principal'),
      },
      form: { ...form, split, details: alternates.length ? { ...details, alternates } : hours.length ? { ...details, alternates: [] } : details }, applicant, summary: summarise(all, form.from_date),
      earlyReturn: details.cancelledDays ? { ...details.cancelledDays, at: stamp(details.cancelledDays.at) } : null,
      office: office ? { by: office.by, at: stamp(office.at) } : null,
      byPrincipal: own,
    },
  });
});

const formRows = (where, replacements) => select(
  `SELECT s.id, s.faculty_id, s.kind, s.from_date, s.to_date, s.details, s.status, s.remarks, f.Name name, f.faculty_college_code code,
          COALESCE(d.short_name, d.full_name) department
     FROM staff_leave_forms s JOIN faculty_profiles f ON f.faculty_id = s.faculty_id LEFT JOIN departments d ON d.id = f.department_id
    WHERE ${where} ORDER BY s.id DESC LIMIT 500`, replacements);

const approverName = (req) => req.user.Name || req.user.name || req.user.email || 'Approver';

/** `waiting`: forms for this login to decide. `approved`: other people's approved forms this login had a part in. */
export const getApprovals = asyncHandler(async (req, res, next) => {
  const me = req.user.faculty_id || 0;
  const stage = stageOf(req);
  const scope = isHod(req) ? 'AND f.department_id = :dept AND s.faculty_id <> :me' : '';
  const values = { dept: req.user.department_id || 0, me };
  // the FCSE head also sees the IT and AI&DS forms
  const fcse = isHod(req) && isFcseHead(req.user);
  const under = 'd.short_name IN (:fcseDepts) AND f.staff_type <> \'non_teaching\'';
  Object.assign(values, { fcseDepts: FCSE_UNDER, routed: Object.keys(ROUTED) });
  let open = stage ? await formRows(`s.status = :open AND ((1 = 1 ${scope})${fcse ? ` OR (${under})` : ''}${isHod(req) ? ' OR f.email IN (:routed)' : ''})`, { ...values, open: stage[0] }) : [];
  if (isHod(req)) {
    const mineToSign = [];
    for (const form of open) {
      const details = detailsOf(form);
      const seat = await pendingSeat(form.faculty_id, details);
      const own = await approvingDept(form.faculty_id) === req.user.department_id && form.faculty_id !== me;
      if (seat === 'fcse' ? fcse : own) mineToSign.push(form);
    }
    open = mineToSign;
  }
  const waiting = await withHours(open);
  // and approved forms whose applicant is back early and asks this login to cancel the remaining days
  const asked = await formRows("s.status = 'approved' AND JSON_UNQUOTE(JSON_EXTRACT(s.details, '$.earlyReturn.status')) = 'requested'", {});
  const returns = [];
  for (const form of asked) if (await mayAnswerReturn(req, form)) returns.push(form);
  waiting.push(...await withHours(returns));
  const covered = staffId(req) ? (await select(`SELECT form_id id FROM hour_alterations WHERE substitute_faculty_id = :me AND form_id IS NOT NULL AND substitute_status = 'accepted'
     UNION SELECT id FROM staff_leave_forms WHERE JSON_CONTAINS(details, JSON_OBJECT('facultyId', :me, 'status', 'accepted'), '$.departmentWork')`, { me })).map((r) => r.id) : [];
  // Approved: what this login has already signed or accepted, wherever it has got to since
  const signed = stage ? ['hod_approved', 'vp_approved', 'approved', 'cancel_requested'].slice(['hod_approved', 'vp_approved', 'approved'].indexOf(stage[1])) : [];
  const ors = [stage && `(s.status IN (:signed) ${scope})`,
    // signed by the department HOD and now with the FCSE head; and what the FCSE head has signed
    isHod(req) && `(s.status = 'pending' AND JSON_EXTRACT(s.details, '$.signed.hod') IS NOT NULL ${scope})`,
    fcse && "(s.status IN (:signed) AND JSON_EXTRACT(s.details, '$.signed.fcse') IS NOT NULL)",
    // what this HOD signed for someone outside their own department
    isHod(req) && "((s.status IN (:signed) OR s.status = 'pending') AND s.hod_id = :me)", covered.length && "(s.id IN (:covered) AND s.status NOT IN ('rejected', 'cancelled', 'reversed'))"].filter(Boolean);
  const approved = ors.length ? await withHours(await formRows(`(${ors.join(' OR ')})`, { ...values, signed, covered })) : [];
  // Rejected: what the Vice Principal or Principal turned down
  const rejected = stage && isFinal(req) ? await withHours(await formRows("s.status = 'rejected' AND s.decided_by = :by", { by: approverName(req) })) : [];
  const classes = staffId(req) ? await select(
    `SELECT h.id, DATE_FORMAT(h.alteration_date, '%Y-%m-%d') date, h.period_slot_id periodSlotId, h.master_id masterId, f.Name name,
            CONCAT_WS(' ', c.name, c.section) className, sub.subject_name subject, s.kind
       FROM hour_alterations h JOIN staff_leave_forms s ON s.id = h.form_id AND s.status <> 'rejected'
       JOIN faculty_profiles f ON f.faculty_id = h.requesting_faculty_id
       JOIN classes c ON c.id = h.class_id JOIN subjects sub ON sub.id = h.subject_id
      WHERE h.substitute_faculty_id = :me AND h.substitute_status = 'pending' AND h.hod_status = 'pending'
      ORDER BY h.alteration_date, h.period_slot_id`, { me }) : [];
  // department work colleagues gave this login, until its last day has passed
  const given = staffId(req) ? await select(
    `SELECT s.id, s.kind, s.status, DATE_FORMAT(s.from_date, '%Y-%m-%d') \`from\`, DATE_FORMAT(s.to_date, '%Y-%m-%d') \`to\`, s.details, f.Name name
       FROM staff_leave_forms s JOIN faculty_profiles f ON f.faculty_id = s.faculty_id
      WHERE s.status NOT IN ('rejected', 'cancelled', 'reversed') AND s.to_date >= :today AND JSON_CONTAINS(s.details, JSON_OBJECT('facultyId', :me), '$.departmentWork')
      ORDER BY s.from_date`, { me, today: today() }) : [];
  const works = given.flatMap(({ details, ...form }) => (typeof details === 'string' ? JSON.parse(details) : details).departmentWork
    .map((w, index) => ({ ...form, formId: form.id, index, key: `${form.id}-${index}`, work: w.name, description: w.description, facultyId: w.facultyId,
      answer: w.status || 'accepted', canAnswer: form.status === 'substitutes' && (!w.status || w.status === 'pending') }))
    .filter((w) => w.facultyId === me && w.answer !== 'rejected'));
  const names = await hourNames();
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: { works, waiting, approved, rejected, classes: classes.map((c) => ({ ...c, periodLabel: names.ofMaster(c.masterId, c.periodSlotId) })) } });
});

// waiting for someone higher up; a form still waiting for substitutes is not among these
export const AT_APPROVERS = ['pending', 'hod_approved', 'vp_approved'];

export const decide = asyncHandler(async (req, res, next) => {
  if (role(req) === 'leaveadmin') return officeDecide(req, res, next);
  const stage = stageOf(req);
  if (!stage) return next(new ErrorResponse('Not authorized to access this route', 403));
  const row = await StaffLeaveForm.findByPk(Number(req.params.id) || 0);
  if (!row) return next(new ErrorResponse('Form not found', 404));
  // a pending form waits for the department's HOD, or for the FCSE head after them
  let hodSeat = null;
  if (isHod(req)) {
    const own = await approvingDept(row.faculty_id) === req.user.department_id && row.faculty_id !== req.user.faculty_id;
    const asFcse = isFcseHead(req.user) && await needsFcse(row.faculty_id);
    if (!own && !asFcse) return next(new ErrorResponse('Form not found', 404));
    hodSeat = await pendingSeat(row.faculty_id, detailsOf(row));
    if (row.status === 'pending' && (hodSeat === 'fcse' ? !asFcse : !own)) return next(new ErrorResponse('This form is not waiting for you', 400));
  }
  if (row.status !== stage[0]) return next(new ErrorResponse('This form is not waiting for you', 400));
  const approve = req.body?.approve === true;
  if (!approve && !text(req.body?.remarks, 500)) return next(new ErrorResponse('Write why the form is rejected', 400));
  const by = approverName(req);
  await sequelize.transaction(async (transaction) => {
    const who = isHod(req) ? hodSeat : role(req) === 'viceprincipal' ? 'vice' : 'principal';
    // the department HOD's approval of IT and AI&DS leave leaves it pending, now for the FCSE head
    const onward = who === 'hod' && await needsFcse(row.faculty_id) ? 'pending' : stage[1];
    await row.update({
      ...(approve ? { details: { ...detailsOf(row), ...(who === 'fcse' && { fcseId: req.user.faculty_id }), signed: { ...detailsOf(row).signed, [who]: { at: new Date().toISOString(), by } } } } : {}),
      status: approve ? onward : 'rejected', decided_by: by, remarks: text(req.body?.remarks, 500) || null,
      ...(who === 'hod' ? { hod_id: req.user.faculty_id } : {}),
    }, { transaction });
    const hours = await models.HourAlteration.findAll({ where: { form_id: row.id }, transaction });
    if (!approve) for (const alt of hours) await alt.update({ hod_status: 'rejected' }, { transaction });
    else if (row.status === 'approved') await applyHours(hours, row.faculty_id, transaction);
  });
  await announce(row);
  res.json({ success: true, data: row });
});

/** The Leave Admin answers for whoever the form is waiting for: approving passes that one step, as their approval would. */
const STEP = { pending: ['hod', 'hod_approved'], hod_approved: ['vice', 'vp_approved'], vp_approved: ['principal', 'approved'] };
async function officeDecide(req, res, next) {
  const row = await StaffLeaveForm.findByPk(Number(req.params.id) || 0);
  if (!row) return next(new ErrorResponse('Form not found', 404));
  if (row.status === 'substitutes') return next(new ErrorResponse('The substitute staff have not all accepted yet', 400));
  if (!AT_APPROVERS.includes(row.status)) return next(new ErrorResponse('This form is not waiting for approval', 400));
  const approve = req.body?.approve === true;
  const remarks = text(req.body?.remarks, 500) || null;
  if (!approve && !remarks) return next(new ErrorResponse('Write why the form is rejected', 400));
  let [seat, status] = STEP[row.status];
  if (row.status === 'pending' && await needsFcse(row.faculty_id)) {
    seat = await pendingSeat(row.faculty_id, detailsOf(row));
    status = seat === 'hod' ? 'pending' : 'hod_approved';
  }
  await sequelize.transaction(async (transaction) => {
    const details = detailsOf(row);
    await row.update({
      status: approve ? status : 'rejected', decided_by: `${nameOf(req)} (Leave Admin)`, remarks,
      ...(approve ? { details: { ...details, signed: { ...details.signed, [seat]: { at: new Date().toISOString(), by: 'Leave Admin', office: true } } } } : {}),
    }, { transaction });
    const hours = await models.HourAlteration.findAll({ where: { form_id: row.id }, transaction });
    if (!approve) for (const alt of hours) await alt.update({ hod_status: 'rejected' }, { transaction });
    else if (status === 'approved') await applyHours(hours, row.faculty_id, transaction);
  });
  await announce(row);
  res.json({ success: true, data: row });
}
