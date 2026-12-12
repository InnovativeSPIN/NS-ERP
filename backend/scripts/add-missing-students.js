// Adds the 5 Mechanical II-year students that Markhub has but the ERP did not. Safe to rerun.
//   node scripts/add-missing-students.js
// Markhub has no phone numbers, so each gets a random placeholder; the HOD must enter the real number
// (it is what a student without an email uses to prove who they are under Forgot password).
import dotenv from 'dotenv';
dotenv.config();
const { default: connectDB } = await import('../config/db.js');
const { default: initModels, models } = await import('../models/index.js');
initModels();
await connectDB();
const ref = await models.Student.findOne({ where: { studentId: '921025114001' }, attributes: { exclude: ['userId'] }, raw: true });
if (!ref) throw new Error('Reference student 921025114001 not found; add the students from the HOD page instead');
const add = [['921025114301', 'KARTHICK MANI', 'K'], ['921025114302', 'MOHAMEDITHIRISH', 'N'], ['921025114303', 'RAGAVAN', 'R'], ['921025114304', 'VENGAI MALAI', 'V'], ['921025114701', 'THIYAS', 'M']];
for (const [id, firstName, lastName] of add) {
  if (await models.Student.findOne({ where: { studentId: id }, attributes: { exclude: ['userId'] } })) { console.log(id, 'already there'); continue; }
  await models.Student.create({
    studentId: id, rollNumber: id, rollNo: id, firstName, lastName, Name: `${firstName} ${lastName}`,
    role_id: ref.role_id, departmentId: ref.departmentId, classId: ref.classId, batch: ref.batch, semester: ref.semester, year: ref.year,
    admissionType: 'regular', feeStatus: ref.feeStatus, status: 'active', password: 'student123', gender: 'male', // gender unknown in Markhub: HOD to correct
    phone: String(6000000000 + Math.floor(Math.random() * 999999999)), admissionDate: new Date(),
  });
  console.log(id, firstName, lastName, 'added');
}
process.exit(0);
