import ErrorResponse from './errorResponse.js';
import asyncHandler from '../middleware/async.js';
import { sequelize } from '../config/db.js';

// Course plans may only be written for a class and subject the faculty member actually teaches
export const requireOwnTeaching = asyncHandler(async (req, res, next) => {
  const source = { ...req.query, ...req.body };
  const ownId = req.user.faculty_id;
  const facultyId = Number(source.facultyId) || ownId;
  const subjectId = Number(source.subjectId);
  const classId = Number(source.classId);

  if (facultyId !== ownId && req.user.role !== 'department-admin') {
    return next(new ErrorResponse('You can only change your own course plan', 403));
  }
  if (!subjectId || !classId) return next(new ErrorResponse('subjectId and classId are required', 400));

  const [rows] = await sequelize.query(
    `SELECT 1 FROM faculty_subject_assignments
      WHERE faculty_id = :facultyId AND subject_id = :subjectId AND class_id = :classId AND status = 'active'
     UNION
     SELECT 1 FROM timetable_master_slots s JOIN timetable_master tm ON tm.id = s.master_id AND tm.status = 'active'
      WHERE s.faculty_id = :facultyId AND s.subject_id = :subjectId AND tm.class_id = :classId
     LIMIT 1`,
    { replacements: { facultyId: facultyId || 0, subjectId, classId } }
  );
  if (!rows.length) return next(new ErrorResponse('You are not assigned to this subject for this class', 403));
  next();
});
