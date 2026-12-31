// Leave records and reports (Leave Admin); cancellation requests and leave accounts (Super Admin).
import xlsx from 'xlsx';
import { headerRows } from '../../utils/collegeHeader.js';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { sequelize } from '../../models/index.js';
import { StaffLeaveAdjustment } from '../../models/StaffLeaveForm.model.js';
import { summarise, workingDates } from '../../utils/staffLeaveRules.js';
import { todayLocal } from '../../utils/dates.js';
import { entriesOf, adjustmentsOf } from './staffLeaveForm.controller.js';

const select = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
const today = () => String(todayLocal()).slice(0, 10);

const only = (roles, who) => (req, res, next) => (roles.includes(String(req.user.role).toLowerCase().replace(/[-_]/g, ''))
  ? next() : next(new ErrorResponse(`Only the ${who} can open this`, 403)));
export const leaveOffice = only(['leaveadmin'], 'Leave Admin');
export const superAdmin = only(['superadmin'], 'Super Admin');
export const officeRecords = only(['leaveadmin', 'superadmin'], 'Leave Admin or Super Admin');

const KIND = { cl: 'Casual leave', od: 'On duty', permission: 'Permission' };
const STATUS = {
  substitutes: 'Applied (waiting for substitutes)', pending: 'Applied (waiting for HOD)', hod_approved: 'Waiting for Vice Principal',
  vp_approved: 'Waiting for Principal', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled',
  cancel_requested: 'Cancellation requested', reversed: 'Reversed',
};
const FIELD = { cl: 'CL of the month', overall_cl: 'Overall CL balance', lop: 'Loss of pay', od: 'On duty', permission: 'Permission' };

const SEAT = { hod: 'HOD', vice: 'Vice Principal', principal: 'Principal' };
const when = (at) => new Date(at).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

const staffList = (where = '', values = {}) => select(
  `SELECT f.faculty_id id, f.faculty_college_code code, f.Name name, f.designation, f.department_id departmentId,
          COALESCE(d.short_name, d.full_name, '-') department
     FROM faculty_profiles f LEFT JOIN departments d ON d.id = f.department_id
    WHERE f.status = 'active' ${where} ORDER BY department, f.Name`, values);

/** Every request ever made, from the forms and from the older leave screen, newest first. */
async function records(facultyId = 0) {
  const forms = await select(
    `SELECT s.id, s.faculty_id, s.kind, s.from_date, s.to_date, s.details, s.status, s.remarks, s.decided_by, s.created_at, s.updated_at,
            f.Name name, f.faculty_college_code code, COALESCE(d.short_name, d.full_name, '-') department
       FROM staff_leave_forms s JOIN faculty_profiles f ON f.faculty_id = s.faculty_id LEFT JOIN departments d ON d.id = f.department_id
      ${facultyId ? 'WHERE s.faculty_id = :facultyId' : ''}`, { facultyId });
  const old = await select(
    `SELECT l.id, l.applicantId faculty_id, l.leaveType, DATE_FORMAT(l.startDate, '%Y-%m-%d') from_date, DATE_FORMAT(l.endDate, '%Y-%m-%d') to_date,
            l.reason, l.status, l.approvalRemarks remarks, l.createdAt created_at, f.Name name, f.faculty_college_code code,
            COALESCE(d.short_name, d.full_name, '-') department
       FROM leaves l JOIN faculty_profiles f ON f.faculty_id = l.applicantId LEFT JOIN departments d ON d.id = f.department_id
      WHERE l.applicantType = 'faculty' ${facultyId ? 'AND l.applicantId = :facultyId' : ''}`, { facultyId });
  const proved = new Set((await select('SELECT form_id id FROM staff_leave_proofs')).map((p) => p.id));
  const day = (v) => String(v instanceof Date ? v.toISOString() : v || '').slice(0, 10);
  return [
    ...forms.map((r) => {
      const details = typeof r.details === 'string' ? JSON.parse(r.details) : r.details || {};
      const approval = [r.decided_by && `By ${r.decided_by}`, r.remarks,
        ...Object.entries(details.signed || {}).map(([seat, x]) => `${x.office ? `Leave Admin approved for ${SEAT[seat]}` : `${SEAT[seat]} approved`} ${when(x.at)}`),
        details.office && `Leave office approved ${when(details.office.at)}`,
        details.cancel && `Cancel reason: ${details.cancel.reason}`,
        details.earlyReturn && `Days from ${details.earlyReturn.from} to ${details.earlyReturn.originalTo}: ${details.earlyReturn.status === 'approved' ? `cancelled by ${details.earlyReturn.by} ${when(details.earlyReturn.decidedAt)}` : `cancellation ${details.earlyReturn.status}`}`,
        details.reversal && `${details.reversal.approved ? 'Reversed' : 'Reversal refused'} by ${details.reversal.by} on ${day(details.reversal.at)}${details.reversal.remarks ? `: ${details.reversal.remarks}` : ''}`];
      return {
        key: `F${r.id}`, hasProof: proved.has(r.id), formId: r.id, facultyId: r.faculty_id, name: r.name, code: r.code, department: r.department,
        type: r.kind === 'cl' && details.leaveType !== 'CL' ? `Leave (${details.leaveType})` : KIND[r.kind] || r.kind,
        from: r.from_date, to: r.to_date, days: r.kind === 'permission' ? 0 : details.days ?? 1, reason: details.purpose || '',
        status: r.status, statusText: STATUS[r.status] || r.status, approval: approval.filter(Boolean).join(' · '), applied: day(r.created_at),
      };
    }),
    ...old.map((r) => ({
      key: `L${r.id}`, formId: null, facultyId: r.faculty_id, name: r.name, code: r.code, department: r.department,
      type: `${r.leaveType} (old screen)`, from: r.from_date, to: r.to_date, days: workingDates(r.from_date, r.to_date).length, reason: r.reason || '',
      status: r.status, statusText: STATUS[r.status] || r.status, approval: r.remarks || '', applied: day(r.created_at),
    })),
  ].sort((a, b) => b.applied.localeCompare(a.applied) || b.from.localeCompare(a.from));
}

/** Every student leave request, newest first. */
const studentRecords = () => select(
  `SELECT l.id, CONCAT_WS(' ', p.firstName, p.lastName) name, p.rollNumber code, COALESCE(d.short_name, d.full_name, '-') department,
          CONCAT_WS(' ', c.name, c.section) className, l.leaveType type, DATE_FORMAT(l.startDate, '%Y-%m-%d') \`from\`,
          DATE_FORMAT(l.endDate, '%Y-%m-%d') \`to\`, l.totalDays days, l.reason, l.overall_status status, DATE_FORMAT(l.createdAt, '%Y-%m-%d') applied,
          l.cancel_status cancelStatus, l.cancel_reason cancelReason,
          IF(COALESCE(l.attachment, '') = '' OR l.attachment LIKE '%/%', l.attachment, CONCAT('/uploads/students/', l.attachment)) attachment
     FROM student_leaves l JOIN student_profile p ON p.id = l.studentId
     LEFT JOIN departments d ON d.id = p.departmentId LEFT JOIN classes c ON c.id = l.classId
    ORDER BY l.startDate DESC, l.id DESC`);

export const getStudentRecords = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await studentRecords() });
});

/** Leave falling anywhere inside the two dates (either may be empty). */
const within = (from, to) => (r) => (!to || r.from <= to) && (!from || r.to >= from);

async function balances(staff) {
  const ids = staff.map((s) => s.id);
  const entries = await entriesOf(ids);
  const adjustments = await adjustmentsOf(ids);
  return staff.map((s) => ({ ...s, ...summarise(entries.get(s.id) || [], today(), adjustments.get(s.id)) }));
}

export const getRecords = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await records() });
});

const oneStaff = async (id) => (await staffList('AND f.faculty_id = :id', { id: Number(id) || 0 }))[0];

export const getAccount = asyncHandler(async (req, res, next) => {
  const staff = await oneStaff(req.params.id);
  if (!staff) return next(new ErrorResponse('Staff member not found', 404));
  const [account] = await balances([staff]);
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: { account, records: await records(staff.id), adjustments: ((await adjustmentsOf([staff.id])).get(staff.id) || []).reverse() } });
});

export const addAdjustment = asyncHandler(async (req, res, next) => {
  const staff = await oneStaff(req.params.id);
  if (!staff) return next(new ErrorResponse('Staff member not found', 404));
  const field = String(req.body?.field || '');
  const days = Number(req.body?.days);
  const month = String(req.body?.month || today().slice(0, 7));
  const note = String(req.body?.note || '').trim().slice(0, 500);
  if (!Object.hasOwn(FIELD, field)) return next(new ErrorResponse('Choose what to change', 400));
  if (!Number.isFinite(days) || !days || Math.abs(days) > 365 || (days * 2) % 1) return next(new ErrorResponse('Give a number of days in steps of 0.5, such as 1 or -0.5', 400));
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return next(new ErrorResponse('Choose the month', 400));
  if (!note) return next(new ErrorResponse('Write why you are changing this account', 400));
  const row = await StaffLeaveAdjustment.create({ faculty_id: staff.id, field, days, month, note, by: req.user.name || req.user.Name || req.user.email });
  res.status(201).json({ success: true, data: row });
});

const sum = (rows, key) => rows.reduce((n, r) => n + Number(r[key] || 0), 0);
const BALANCE_HEAD = ['Available CL this month', 'Available CL of 12 this year', 'CL taken this year', 'On duty taken', 'Loss of pay taken', 'Available permission this month'];
const balanceCells = (r) => [r.clThisMonth, r.overallCl, r.clYear, r.odYear, r.lopYear, r.permissionThisMonth];
const RECORD_HEAD = ['Staff', 'Code', 'Department', 'Type', 'From', 'To', 'Days', 'Reason', 'Status', 'Approval details', 'Applied on'];
const recordCells = (r) => [r.name, r.code || '', r.department, r.type, r.from, r.to, r.days ?? '', r.reason, r.statusText, r.approval, r.applied];
const CHANGE_HEAD = ['Date', 'Staff', 'Code', 'Department', 'Change', 'Days', 'Month', 'Why', 'By'];

/** `type`: register (by dates; staff and students) | statement | departments | balances | transactions | cancellations | institution. `format=xlsx` downloads a workbook. */
export const getReport = asyncHandler(async (req, res, next) => {
  const type = String(req.query.type || 'institution');
  const departmentId = Number(req.query.department) || 0;
  const [from, to] = [req.query.from, req.query.to].map((v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : ''));
  const departmentName = String(req.query.departmentName || '');
  if (from && to && to < from) return next(new ErrorResponse('The To date is before the From date', 400));
  const staff = type === 'statement'
    ? [await oneStaff(req.query.faculty)].filter(Boolean)
    : await staffList(departmentId ? 'AND f.department_id = :departmentId' : '', { departmentId });
  if (type === 'statement' && !staff.length) return next(new ErrorResponse('Choose a staff member', 400));
  const ids = new Set(staff.map((s) => s.id));
  const all = (await records(type === 'statement' ? staff[0].id : 0)).filter((r) => ids.has(r.facultyId)).filter(within(from, to));
  const chosen = (r) => !departmentName || r.department === departmentName;
  const byDepartment = (rows) => rows.filter(chosen).sort((a, b) => a.department.localeCompare(b.department) || a.from.localeCompare(b.from));
  const students = type === 'register' ? byDepartment((await studentRecords()).filter(within(from, to))) : [];
  const accounts = await balances(staff);
  const changes = (await StaffLeaveAdjustment.findAll({ order: [['id', 'DESC']], raw: true })).filter((a) => ids.has(a.faculty_id));
  const who = new Map(staff.map((s) => [s.id, s]));
  const changeRows = changes.map((a) => [new Date(a.createdAt || a.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
    who.get(a.faculty_id).name, who.get(a.faculty_id).code || '', who.get(a.faculty_id).department, FIELD[a.field], Number(a.days), a.month, a.note, a.by]);
  // what each approved leave took, and each reversal gave back
  const moves = all.filter((r) => r.formId && ['approved', 'cancel_requested', 'reversed'].includes(r.status))
    .map((r) => [r.applied, r.name, r.code || '', r.department, r.status === 'reversed' ? `${r.type} reversed (restored)` : `${r.type} taken`, r.days, r.from.slice(0, 7), r.reason, r.approval]);
  const table = {
    register: { heading: 'Staff leave, on duty and permission', head: RECORD_HEAD, rows: byDepartment(all).map(recordCells) },
    students: {
      heading: 'Student leave', head: ['Student', 'Roll number', 'Department', 'Class', 'Type', 'From', 'To', 'Days', 'Reason', 'Status', 'Applied on'],
      rows: students.map((r) => [r.name, r.code || '', r.department, r.className, r.type, r.from, r.to, Number(r.days), r.reason, r.status, r.applied]),
    },
    records: { heading: 'Leave records', head: RECORD_HEAD, rows: all.map(recordCells) },
    balances: { heading: 'Leave balances', head: ['Staff', 'Code', 'Department', ...BALANCE_HEAD], rows: accounts.map((r) => [r.name, r.code || '', r.department, ...balanceCells(r)]) },
    departments: {
      heading: 'Department summary', head: ['Department', 'Staff', 'Requests', 'Approved', 'Rejected', 'Cancelled or reversed', 'CL used this year', 'On duty this year', 'LOP this year'],
      rows: [...new Set(staff.map((s) => s.department))].map((d) => {
        const mine = all.filter((r) => r.department === d);
        const acc = accounts.filter((r) => r.department === d);
        const count = (...statuses) => mine.filter((r) => statuses.includes(r.status)).length;
        return [d, acc.length, mine.length, count('approved', 'cancel_requested'), count('rejected'), count('cancelled', 'reversed'), sum(acc, 'clYear'), sum(acc, 'odYear'), sum(acc, 'lopYear')];
      }),
    },
    transactions: { heading: 'Transaction history', head: CHANGE_HEAD.map((h) => (h === 'By' ? 'Approved or changed by' : h)), rows: [...changeRows, ...moves].sort((a, b) => String(b[0]).localeCompare(String(a[0]))) },
    cancellations: { heading: 'Cancellations and reversals', head: RECORD_HEAD, rows: all.filter((r) => ['cancelled', 'cancel_requested', 'reversed'].includes(r.status) || r.approval.includes('Reversal refused')).map(recordCells) },
  };
  const period = from && from === to ? `Daily leave report: ${from}` : `Leave report${from ? ` from ${from}` : ''}${to ? ` to ${to}` : ''}`;
  const REPORTS = {
    register: [departmentName ? `${period} (${departmentName})` : period, [table.register, table.students]],
    statement: [`Leave statement: ${staff[0]?.name}`, [table.balances, table.records, table.transactions]],
    departments: ['Department-wise leave summary', [table.departments]],
    balances: ['Leave balance details', [table.balances]],
    transactions: ['Leave transaction history', [table.transactions]],
    cancellations: ['Cancellation and reversal records', [table.cancellations]],
    institution: ['Institution leave report', [table.departments, table.balances, table.records]],
  };
  if (!Object.hasOwn(REPORTS, type)) return next(new ErrorResponse('Choose a report', 400));
  const [title, tables] = REPORTS[type];
  res.set('Cache-Control', 'no-store');
  if (req.query.format !== 'xlsx') return res.json({ success: true, data: { title, tables } });
  const book = xlsx.utils.book_new();
  for (const t of tables) {
    xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([...headerRows, [title], [`Generated on ${today()}`], [], t.head, ...t.rows]), t.heading.slice(0, 31));
  }
  res.attachment(`${type}-leave-report-${today()}.xlsx`);
  res.send(xlsx.write(book, { type: 'buffer', bookType: 'xlsx' }));
});
