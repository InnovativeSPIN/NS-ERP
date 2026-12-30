// Directory of non-teaching staff and workers. Principal, Vice Principal and Executive Admin read it;
// only the Super Admin changes it. Most have no login; those who do are linked by faculty_id.
import express from 'express';
import XLSX from 'xlsx';
import { headerRows } from '../utils/collegeHeader.js';
import { DataTypes as T, Op } from 'sequelize';
import { sequelize } from '../config/db.js';
import { models } from '../models/index.js';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';

export const CATEGORIES = ['Office', 'Lab Assistant', 'Attender', 'Electrician', 'Gardener', 'Cleaning', 'Other'];
// these four do not sign in to the app
export const NO_LOGIN = ['Attender', 'Electrician', 'Gardener', 'Cleaning'];

const text = (n) => ({ type: n ? T.STRING(n) : T.TEXT, allowNull: true });
export const SupportStaff = sequelize.define('SupportStaff', {
  id: { type: T.INTEGER, primaryKey: true, autoIncrement: true },
  faculty_id: { type: T.INTEGER, allowNull: true },
  staff_code: text(50),
  name: { type: T.STRING(100), allowNull: false, validate: { notEmpty: { msg: 'Name is required' } } },
  category: { type: T.STRING(30), allowNull: false, validate: { isIn: { args: [CATEGORIES], msg: 'Choose a category' } } },
  designation: text(100),
  department: text(50),
  gender: text(10),
  phone: { ...text(10), validate: { is: { args: /^\d{10}$/, msg: 'Phone must be 10 digits' } } },
  alternate_phone: { ...text(10), validate: { is: { args: /^\d{10}$/, msg: 'Alternate phone must be 10 digits' } } },
  email: { ...text(150), validate: { isEmail: { msg: 'Enter a valid email' } } },
  qualification: text(255),
  date_of_birth: { type: T.DATEONLY, allowNull: true },
  blood_group: text(10),
  father_name: text(100),
  address: text(),
  status: { type: T.ENUM('active', 'inactive'), allowNull: false, defaultValue: 'active' },
}, { tableName: 'support_staff', underscored: true });

const FIELDS = Object.keys(SupportStaff.rawAttributes).filter((f) => !['id', 'faculty_id', 'createdAt', 'updatedAt'].includes(f));
const values = (body) => {
  const out = Object.fromEntries(FIELDS.filter((f) => f in body).map((f) => [f, String(body[f] ?? '').trim() || null]));
  if (out.category === 'Lab & Technical') out.category = 'Lab Assistant'; // its old name
  return out;
};

const save = async (write) => {
  try {
    return await write();
  } catch (error) {
    if (error.name === 'SequelizeValidationError') throw new ErrorResponse(error.errors[0].message, 400);
    throw error;
  }
};

const departmentOf = async (code) => {
  if (!code) return null;
  const found = await models.Department.findOne({ where: { short_name: code }, attributes: ['id'] });
  if (!found) throw new ErrorResponse('Choose a department from the list', 400);
  return found.id;
};

/**
 * A support worker with a login keeps the same name, post, phone and status there. The department too:
 * their leave goes to the HOD of the department on the login. `departmentId` undefined leaves it as it is.
 */
async function syncLogin(row, status = row.status, departmentId) {
  if (!row.faculty_id) return;
  await models.Faculty.update(
    { Name: row.name, designation: row.designation, phone_number: row.phone, status: status === 'active' ? 'active' : 'retired', department_id: departmentId },
    { where: { faculty_id: row.faculty_id }, hooks: false });
}


const categoryOf = (designation = '') => {
  if (/lab|technician|instructor/i.test(designation)) return 'Lab Assistant';
  if (/electric/i.test(designation)) return 'Electrician';
  if (/garden/i.test(designation)) return 'Gardener';
  if (/clean|sweep|house|janitor/i.test(designation)) return 'Cleaning';
  if (/attend|peon|helper|watch/i.test(designation)) return 'Attender';
  if (/assistant|clerk|office|admin|superintendent|accountant|typist|system|steno/i.test(designation)) return 'Office';
  return 'Other';
};

/** Staff the ERP lists as non-teaching belong here, not in the Faculty list. Done once for each, and the old category name is renamed. */
export async function syncFromFaculty() {
  await sequelize.query("UPDATE support_staff SET category = 'Lab Assistant' WHERE category = 'Lab & Technical'");
  const linked = new Set((await SupportStaff.findAll({ where: { faculty_id: { [Op.ne]: null } }, attributes: ['faculty_id'] })).map((r) => r.faculty_id));
  const staff = await models.Faculty.findAll({
    where: { staff_type: 'non_teaching', status: { [Op.ne]: 'retired' } }, attributes: { exclude: ['password'] },
    include: [{ model: models.Department, as: 'department', attributes: ['short_name'], required: false }],
  });
  for (const f of staff) {
    if (linked.has(f.faculty_id)) continue;
    await SupportStaff.create({
      faculty_id: f.faculty_id, staff_code: f.faculty_college_code, name: f.Name, category: categoryOf(f.designation), designation: f.designation,
      department: f.department?.short_name || null, gender: ['Male', 'Female'].includes(f.gender) ? f.gender : null,
      phone: /^\d{10}$/.test(String(f.phone_number)) ? String(f.phone_number) : null, email: f.email,
      date_of_birth: f.date_of_birth || null, blood_group: f.blood_group || null, address: f.curr_address || f.perm_address || null,
      status: f.status === 'active' ? 'active' : 'inactive',
    }, { validate: false });
  }
}

const find = async (id) => {
  const row = await SupportStaff.findByPk(id);
  if (!row) throw new ErrorResponse('Staff member not found', 404);
  return row;
};

const router = express.Router();
router.use(protect);
const viewers = authorize('superadmin', 'executiveadmin', 'secretary'); // the Vice Principal reads as the secretary does
const editors = authorize('superadmin');

router.get('/', viewers, asyncHandler(async (req, res) => {
  await syncFromFaculty();
  const rows = await SupportStaff.findAll({ order: [['category', 'ASC'], ['name', 'ASC']] });
  const logins = new Map((await models.Faculty.findAll({ where: { faculty_id: rows.map((r) => r.faculty_id).filter(Boolean) }, attributes: ['faculty_id', 'email', 'faculty_college_code'] }))
    .map((f) => [f.faculty_id, f.email?.endsWith('@nscet.local') ? f.faculty_college_code : f.email]));
  const data = rows.map((r) => ({ ...r.toJSON(), login: r.faculty_id ? logins.get(r.faculty_id) || 'yes' : null }));
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, count: data.length, categories: CATEGORIES, data });
}));

const COLUMNS = {
  category: 'Category', staff_code: 'Staff code', name: 'Name', designation: 'Designation', department: 'Department', gender: 'Gender',
  phone: 'Phone', alternate_phone: 'Other phone', email: 'Email', qualification: 'Qualification', date_of_birth: 'Date of birth',
  blood_group: 'Blood group', father_name: "Father's name", address: 'Address', status: 'Status',
};

router.get('/export', viewers, asyncHandler(async (req, res) => {
  const rows = await SupportStaff.findAll({
    where: CATEGORIES.includes(req.query.category) ? { category: req.query.category } : {},
    order: [['category', 'ASC'], ['name', 'ASC']], raw: true,
  });
  const sheet = XLSX.utils.aoa_to_sheet([...headerRows, Object.values(COLUMNS), ...rows.map((r) => Object.keys(COLUMNS).map((k) => r[k] ?? ''))]);
  sheet['!cols'] = Object.keys(COLUMNS).map((k) => ({ wch: k === 'address' ? 50 : 18 }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Support staff');
  res.set('Cache-Control', 'no-store');
  res.attachment('support-staff.xlsx').send(XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
}));

router.post('/', editors, asyncHandler(async (req, res) => {
  const body = values(req.body);
  await departmentOf(body.department);
  const data = await save(() => SupportStaff.create(body));
  res.status(201).json({ success: true, data });
}));

router.put('/:id', editors, asyncHandler(async (req, res) => {
  const row = await find(req.params.id);
  const body = values(req.body);
  // checked before saving; a department that was not sent is not touched
  const departmentId = 'department' in body ? await departmentOf(body.department) : undefined;
  await save(() => row.update(body));
  await syncLogin(row, row.status, departmentId);
  res.json({ success: true, data: row });
}));

router.delete('/:id', editors, asyncHandler(async (req, res) => {
  const row = await find(req.params.id);
  await syncLogin(row, 'inactive');
  await row.destroy();
  res.json({ success: true, data: {} });
}));

export default router;
