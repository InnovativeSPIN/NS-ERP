import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models, sequelize } from '../../models/index.js';
import { StaffLeaveForm, Signature } from '../../models/StaffLeaveForm.model.js';
import { STAFF_RECORD_OF } from '../../utils/teachingView.js';
import { summarise, workingDates, SLOTS } from '../../utils/staffLeaveRules.js';
import { todayLocal } from '../../utils/dates.js';
import { Op } from 'sequelize';

const select = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const today = () => {
  const d = todayLocal();
  return typeof d === 'string' ? d.slice(0, 10) : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
};
const role = (req) => String(req.user.role).toLowerCase().replace(/-/g, '');
const isFinal = (req) => ['executiveadmin', 'viceprincipal', 'principal'].includes(role(req));
const seesAll = (req) => isFinal(req) || ['superadmin', 'secretary'].includes(role(req));
const isHod = (req) => role(req) === 'departmentadmin';
const staffId = (req) => (['faculty', 'departmentadmin'].includes(role(req)) ? req.user.faculty_id : null);

const owner = (req) => {
  if (req.user.constructor === models.Student) return { owner_type: 'student', owner_id: req.user.id };
  if (req.user.constructor === models.User) return { owner_type: 'user', owner_id: req.user.id };
  return { owner_type: 'faculty', owner_id: req.user.faculty_id };
};

// ---------- e-signature (every login, students included) ----------
export const getSignature = asyncHandler(async (req, res) => {
  const row = await Signature.findOne({ where: owner(req) });
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: { image: row?.image || null } });
});

export const saveSignature = asyncHandler(async (req, res, next) => {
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

const signatureOf = async (owner_type, owner_id) => (owner_id ? (await Signature.findOne({ where: { owner_type, owner_id } }))?.image || null : null);

async function officerSignatures() {
  const principals = await select("SELECT faculty_id id FROM faculty_profiles WHERE role_id = 4 AND status = 'active'");
  let principal = null;
  for (const p of principals) principal = principal || await signatureOf('faculty', p.id);
  let vice = null;
  for (const [login, record] of Object.entries(STAFF_RECORD_OF)) {
    const [u] = await select('SELECT id FROM users WHERE email = :login', { login });
    const [f] = await select('SELECT faculty_id id FROM faculty_profiles WHERE email = :record', { record });
    vice = vice || await signatureOf('user', u?.id) || await signatureOf('faculty', f?.id);
  }
  return { principal, vice };
}

// ---------- balances ----------
async function entriesOf(ids) {
  const out = new Map(ids.map((id) => [Number(id), []]));
  if (!ids.length) return out;
  const forms = await StaffLeaveForm.findAll({ where: { faculty_id: ids, status: 'approved' }, raw: true });
  for (const f of forms) {
    const kind = f.kind === 'cl' ? (f.details?.leaveType === 'CL' ? 'cl' : null) : f.kind;
    if (kind) out.get(f.faculty_id)?.push({ kind, from: f.from_date, to: f.to_date });
  }
  // leave already approved through Leave Application counts too
  const leaves = await select(
    `SELECT applicantId id, leaveType type, DATE_FORMAT(startDate, '%Y-%m-%d') \`from\`, DATE_FORMAT(endDate, '%Y-%m-%d') \`to\` FROM leaves
      WHERE applicantType = 'faculty' AND applicantId IN (:ids) AND leaveType IN ('Casual', 'Personal', 'On-Duty')
        AND (status = 'approved' OR overall_status IN ('approved', 'executive_approved'))`, { ids });
  for (const l of leaves) out.get(l.id)?.push({ kind: l.type === 'On-Duty' ? 'od' : 'cl', from: l.from, to: l.to });
  return out;
}

export const getMine = asyncHandler(async (req, res, next) => {
  const id = staffId(req);
  if (!id) return next(new ErrorResponse('Leave forms are for staff logins', 403));
  const [me] = await select(
    `SELECT f.faculty_college_code code, f.Name name, f.designation, COALESCE(d.short_name, d.full_name) department, f.phone_number phone
       FROM faculty_profiles f LEFT JOIN departments d ON d.id = f.department_id WHERE f.faculty_id = :id`, { id });
  const forms = await StaffLeaveForm.findAll({ where: { faculty_id: id }, order: [['id', 'DESC']] });
  const entries = (await entriesOf([id])).get(Number(id)) || [];
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: { me, today: today(), summary: summarise(entries, today()), forms } });
});

export const getOverview = asyncHandler(async (req, res, next) => {
  if (!seesAll(req) && !isHod(req)) return next(new ErrorResponse('Not authorized to access this route', 403));
  const staff = await select(
    `SELECT f.faculty_id id, f.faculty_college_code code, f.Name name, f.designation, COALESCE(d.short_name, d.full_name) department
       FROM faculty_profiles f LEFT JOIN departments d ON d.id = f.department_id
      WHERE f.status = 'active' ${isHod(req) ? 'AND f.department_id = :dept' : ''} ORDER BY department, f.Name`, { dept: req.user.department_id || 0 });
  const entries = await entriesOf(staff.map((s) => s.id));
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: staff.map((s) => ({ ...s, ...summarise(entries.get(s.id) || [], today()) })) });
});

// ---------- forms ----------
const text = (value, max) => String(value ?? '').trim().slice(0, max);
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

export const createForm = asyncHandler(async (req, res, next) => {
  const id = staffId(req);
  if (!id) return next(new ErrorResponse('Leave forms are for staff logins', 403));
  const body = req.body || {};
  const kind = body.kind;
  if (!['cl', 'od', 'permission'].includes(kind)) return next(new ErrorResponse('Choose the form', 400));
  const from = String(body.from || '');
  const to = kind === 'permission' ? from : String(body.to || from);
  if (!isDate(from) || !isDate(to) || to < from) return next(new ErrorResponse('Choose valid dates', 400));
  const days = workingDates(from, to).length;
  if (!days) return next(new ErrorResponse('The dates you chose are a Sunday', 400));
  if (days > 120) return next(new ErrorResponse('That is too many days for one form', 400));
  const purpose = text(body.purpose, 1000);
  if (!purpose) return next(new ErrorResponse(kind === 'cl' ? 'Write the reason for leave' : 'Write the purpose', 400));

  const details = {
    purpose, days,
    alternates: (Array.isArray(body.alternates) ? body.alternates : []).slice(0, 7).map((a) => ({
      date: text(a.date, 20), period: text(a.period, 30), className: text(a.className, 60), subject: text(a.subject, 60), faculty: text(a.faculty, 100),
    })).filter((a) => Object.values(a).some(Boolean)),
  };
  if (kind === 'cl') {
    details.leaveType = ['CL', 'ML', 'Special'].includes(body.leaveType) ? body.leaveType : 'CL';
    details.address = text(body.address, 500);
  }
  if (kind === 'od') {
    details.place = text(body.place, 300);
    if (!details.place) return next(new ErrorResponse('Write the place of duty', 400));
  }
  if (kind === 'permission') {
    if (!Object.hasOwn(SLOTS, body.slot)) return next(new ErrorResponse('Choose morning or evening', 400));
    details.slot = body.slot;
    const month = from.slice(0, 7);
    const used = await StaffLeaveForm.findOne({
      where: { faculty_id: id, kind, status: { [Op.ne]: 'rejected' }, from_date: { [Op.between]: [`${month}-01`, `${month}-31`] } },
    });
    if (used) return next(new ErrorResponse('You have already taken your one hour permission for this month', 400));
  }
  const clash = kind !== 'permission' && await StaffLeaveForm.findOne({
    where: { faculty_id: id, kind, status: { [Op.ne]: 'rejected' }, from_date: { [Op.lte]: to }, to_date: { [Op.gte]: from } },
  });
  if (clash) return next(new ErrorResponse('You already have a form for these dates', 400));

  // an HOD's own form goes straight to the Principal and Vice Principal
  const row = await StaffLeaveForm.create({ faculty_id: id, kind, from_date: from, to_date: to, details, status: isHod(req) ? 'hod_approved' : 'pending' });
  res.status(201).json({ success: true, data: row });
});

export const deleteForm = asyncHandler(async (req, res, next) => {
  const row = await StaffLeaveForm.findByPk(Number(req.params.id) || 0);
  if (!row || row.faculty_id !== staffId(req)) return next(new ErrorResponse('Form not found', 404));
  if (row.status === 'approved') return next(new ErrorResponse('An approved form cannot be deleted', 400));
  await row.destroy();
  res.json({ success: true, data: {} });
});

const applicantOf = async (row) => (await select(
  `SELECT f.faculty_college_code code, f.Name name, f.designation, f.department_id departmentId, COALESCE(d.short_name, d.full_name) department
     FROM faculty_profiles f LEFT JOIN departments d ON d.id = f.department_id WHERE f.faculty_id = :id`, { id: row.faculty_id }))[0];

/** Everything the printed form needs. The HOD, Vice Principal and Principal sign only once it is approved. */
export const getForm = asyncHandler(async (req, res, next) => {
  const row = await StaffLeaveForm.findByPk(Number(req.params.id) || 0);
  if (!row) return next(new ErrorResponse('Form not found', 404));
  const applicant = await applicantOf(row);
  const allowed = row.faculty_id === staffId(req) || seesAll(req) || (isHod(req) && applicant?.departmentId === req.user.department_id);
  if (!allowed) return next(new ErrorResponse('Form not found', 404));
  const all = (await entriesOf([row.faculty_id])).get(row.faculty_id) || [];
  const hodSigned = ['hod_approved', 'approved'].includes(row.status);
  const officers = row.status === 'approved' ? await officerSignatures() : {};
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    data: {
      form: row, applicant, summary: summarise(all, today()),
      signatures: {
        applicant: await signatureOf('faculty', row.faculty_id),
        hod: hodSigned ? await signatureOf('faculty', row.hod_id) : null,
        vice: officers.vice || null,
        principal: officers.principal || null,
      },
    },
  });
});

export const getApprovals = asyncHandler(async (req, res, next) => {
  if (!isFinal(req) && !isHod(req)) return next(new ErrorResponse('Not authorized to access this route', 403));
  const rows = await select(
    `SELECT s.id, s.kind, s.from_date, s.to_date, s.details, s.status, f.Name name, f.faculty_college_code code, COALESCE(d.short_name, d.full_name) department
       FROM staff_leave_forms s JOIN faculty_profiles f ON f.faculty_id = s.faculty_id LEFT JOIN departments d ON d.id = f.department_id
      WHERE s.status IN (:open) ${isHod(req) ? 'AND f.department_id = :dept AND s.faculty_id <> :me' : ''}
      ORDER BY s.id DESC LIMIT 500`,
    { open: isHod(req) ? ['pending'] : ['pending', 'hod_approved'], dept: req.user.department_id || 0, me: req.user.faculty_id || 0 });
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: rows.map((r) => ({ ...r, details: typeof r.details === 'string' ? JSON.parse(r.details) : r.details })) });
});

export const decide = asyncHandler(async (req, res, next) => {
  if (!isFinal(req) && !isHod(req)) return next(new ErrorResponse('Not authorized to access this route', 403));
  const row = await StaffLeaveForm.findByPk(Number(req.params.id) || 0);
  if (!row) return next(new ErrorResponse('Form not found', 404));
  const approve = req.body?.approve === true;
  if (isHod(req)) {
    const applicant = await applicantOf(row);
    if (applicant?.departmentId !== req.user.department_id || row.faculty_id === req.user.faculty_id) return next(new ErrorResponse('Form not found', 404));
    if (row.status !== 'pending') return next(new ErrorResponse('This form has already been decided', 400));
    await row.update({ status: approve ? 'hod_approved' : 'rejected', hod_id: req.user.faculty_id, decided_by: req.user.Name || 'HOD', remarks: text(req.body?.remarks, 500) || null });
  } else {
    if (!['pending', 'hod_approved'].includes(row.status)) return next(new ErrorResponse('This form has already been decided', 400));
    await row.update({ status: approve ? 'approved' : 'rejected', decided_by: req.user.Name || req.user.name || req.user.email || 'Principal', remarks: text(req.body?.remarks, 500) || null });
  }
  res.json({ success: true, data: row });
});
