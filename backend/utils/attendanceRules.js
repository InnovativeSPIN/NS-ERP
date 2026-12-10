// The college's attendance rules, in one place.
// Medical leave is not attendance. Instead, an approved medical report lowers the student's minimum.
import { sequelize } from '../config/db.js';
import { settings } from './collegeSettings.js';

export const ATTENDED = ['present', 'late', 'od', 'duty_leave'];

/**
 * Students holding a medical report for their current semester: an approved medical leave with a
 * document, made since their last promotion.
 */
export const medicalStudents = async (studentIds) => {
  if (!studentIds.length) return new Set();
  const rows = await sequelize.query(
    `SELECT DISTINCT l.studentId AS id FROM student_leaves l
      WHERE l.studentId IN (:studentIds) AND l.leaveType = 'Medical' AND l.overall_status = 'approved'
        AND COALESCE(l.attachment, '') <> ''
        AND l.createdAt >= COALESCE((SELECT MAX(h.createdAt) FROM student_semester_history h
              WHERE h.studentId = l.studentId AND h.undoneAt IS NULL AND h.outcome <> 'detained'), '1970-01-01')`,
    { replacements: { studentIds }, type: sequelize.QueryTypes.SELECT }
  );
  return new Set(rows.map((r) => Number(r.id)));
};

export const minimumFor = (medical, studentId) => {
  const { minimum, medical: withReport } = settings().percentages;
  return medical.has(Number(studentId)) ? withReport : minimum;
};

export const eligibilityOf = (percentage, minimum) =>
  (percentage >= minimum ? 'Eligible' : percentage >= settings().percentages.condonation ? 'Condonation' : 'Detained');
