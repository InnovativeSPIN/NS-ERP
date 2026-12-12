// Issuing a Transfer Certificate: the student leaves every roster, count and login (status 'inactive' is hidden
// by the Student model's default scope) and a row in student_transfer_history keeps their details for the office.
import { sequelize } from '../config/db.js';
import { models } from '../models/index.js';
import { StudentTransferHistory } from '../models/StudentTransferHistory.model.js';
import ErrorResponse from './errorResponse.js';

export async function issueTransferCertificate({ registerNo, reason, tcDate, by, role, onlyDepartment = null }) {
  const Student = models.Student.unscoped();
  const key = String(registerNo || '').trim();
  const student = key && await Student.findOne({ where: { studentId: key }, attributes: { exclude: ['userId'] } });
  if (!student) throw new ErrorResponse('No student has that register number', 404);
  if (onlyDepartment && student.departmentId !== onlyDepartment) throw new ErrorResponse('That student is not in your department', 403);
  if (student.status === 'inactive') throw new ErrorResponse('A Transfer Certificate was already issued to this student', 409);

  const [[info]] = await sequelize.query(
    'SELECT d.short_name AS department, c.name AS class_name FROM student_profile s LEFT JOIN departments d ON d.id = s.departmentId LEFT JOIN classes c ON c.id = s.classId WHERE s.id = ?',
    { replacements: [student.id] },
  ).catch(() => [[{}]]);
  const { password, ...profile } = student.toJSON();
  return sequelize.transaction(async (transaction) => {
    const row = await StudentTransferHistory.create({
      student_id: student.id, register_no: student.studentId, name: student.Name || `${student.firstName} ${student.lastName || ''}`.trim(),
      department_id: student.departmentId, department: info?.department || null, class_name: info?.class_name || null,
      semester: student.semester, batch: student.batch, reason: String(reason || '').slice(0, 500) || null,
      tc_date: tcDate || new Date().toISOString().slice(0, 10), issued_by: by, issued_by_role: role || null, snapshot: profile,
    }, { transaction });
    await Student.update({ status: 'inactive', password: null }, { where: { id: student.id }, transaction, individualHooks: false });
    return row;
  });
}
