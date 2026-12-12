// Adds the two staff on the college's staff list that the ERP did not have. Safe to rerun.
//   node scripts/add-missing-staff.js
// Phone numbers were not on the list: fill them in from the staff profile page.
import dotenv from 'dotenv';
dotenv.config();
const { default: connectDB } = await import('../config/db.js');
const { default: initModels, models } = await import('../models/index.js');
const { SupportStaff } = await import('../routes/support-staff.routes.js');
initModels();
await connectDB();

const email = 'shyamlal@nscet.org';
if (await models.Faculty.findOne({ where: { email } })) console.log('Dr. C. Shyamlal already there');
else {
  const code = `ME${1 + Math.max(0, ...(await models.Faculty.findAll({ attributes: ['faculty_college_code'], raw: true }))
    .map((f) => /^ME(\d+)$/.exec(f.faculty_college_code || '')?.[1] * 1 || 0))}`;
  await models.Faculty.create({
    faculty_college_code: code, Name: 'Dr. C. Shyamlal', email, password: 'faculty123', role_id: 5, staff_type: 'teaching',
    department_id: 5, designation: 'Assistant Professor', gender: 'Male', status: 'active',
  });
  console.log('Dr. C. Shyamlal added as', code);
}

if (await SupportStaff.findOne({ where: { name: 'Mrs. P. Porkodi' } })) console.log('Mrs. P. Porkodi already there');
else {
  await SupportStaff.create({ name: 'Mrs. P. Porkodi', category: 'Office', designation: 'Junior Assistant', department: 'ADMIN', gender: 'Female', status: 'active' });
  console.log('Mrs. P. Porkodi added');
}
process.exit(0);
