// Sets a student's password back to student123 (they must choose their own at the next sign-in).
//   node scripts/reset-student-password.js 921025205046 [more register numbers ...]
import dotenv from 'dotenv';
dotenv.config();
const { default: connectDB } = await import('../config/db.js');
const { default: initModels, models } = await import('../models/index.js');
initModels();
await connectDB();
for (const id of process.argv.slice(2)) {
  const student = await models.Student.findOne({ where: { studentId: id }, attributes: { exclude: ['userId'] } });
  if (!student) { console.log(`${id}: no such student`); continue; }
  student.password = 'student123'; // hashed on save
  await student.save();
  console.log(`${id}: password reset${student.email ? '' : ' (no email on file: they can add one under Forgot password)'}`);
}
process.exit(0);
