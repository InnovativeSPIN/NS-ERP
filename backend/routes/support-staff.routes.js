// Directory of non-teaching staff and workers. Principal, Vice Principal and Executive Admin read it;
// only the Super Admin changes it. Most have no login; those who do are linked by faculty_id.
import express from 'express';
import XLSX from 'xlsx';
import { headerRows } from '../utils/collegeHeader.js';
import { DataTypes as T } from 'sequelize';
import { sequelize } from '../config/db.js';
import { models } from '../models/index.js';
import { protect, authorize } from '../middleware/auth.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';

export const CATEGORIES = ['Office', 'Lab & Technical', 'Attender', 'Electrician', 'Gardener', 'Cleaning', 'Other'];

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
const values = (body) => Object.fromEntries(FIELDS.filter((f) => f in body).map((f) => [f, String(body[f] ?? '').trim() || null]));

const save = async (write) => {
  try {
    return await write();
  } catch (error) {
    if (error.name === 'SequelizeValidationError') throw new ErrorResponse(error.errors[0].message, 400);
    throw error;
  }
};

/** A support worker with a login keeps the same name, post, phone and status there. */
async function syncLogin(row, status = row.status) {
  if (!row.faculty_id) return;
  await models.Faculty.update(
    { Name: row.name, designation: row.designation, phone_number: row.phone, status: status === 'active' ? 'active' : 'retired' },
    { where: { faculty_id: row.faculty_id }, hooks: false });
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
  const data = await SupportStaff.findAll({ order: [['category', 'ASC'], ['name', 'ASC']] });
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
  const data = await save(() => SupportStaff.create(values(req.body)));
  res.status(201).json({ success: true, data });
}));

router.put('/:id', editors, asyncHandler(async (req, res) => {
  const row = await find(req.params.id);
  await save(() => row.update(values(req.body)));
  await syncLogin(row);
  res.json({ success: true, data: row });
}));

router.delete('/:id', editors, asyncHandler(async (req, res) => {
  const row = await find(req.params.id);
  await syncLogin(row, 'inactive');
  await row.destroy();
  res.json({ success: true, data: {} });
}));

export default router;
