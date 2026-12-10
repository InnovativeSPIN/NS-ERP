-- Run once, on existing databases only (setup-local-db.js already creates these on a new one).
-- The internal marks screens read and write these columns.
-- Skip the first line if your table already has classId.
ALTER TABLE student_internal_marks ADD COLUMN classId INT NULL;
ALTER TABLE student_internal_marks
  ADD COLUMN internal100 DECIMAL(5,2) NULL,
  ADD COLUMN assignment1 DECIMAL(5,2) NULL,
  ADD COLUMN assignment2 DECIMAL(5,2) NULL,
  ADD COLUMN presentHours INT NULL,
  ADD COLUMN attendancePercentage DECIMAL(5,2) NULL;
UPDATE student_internal_marks m JOIN student_profile s ON s.id = m.studentId SET m.classId = s.classId WHERE m.classId IS NULL;
-- marks entered before this change only kept the score out of 60
UPDATE student_internal_marks SET internal100 = LEAST(100, ROUND(internalScore * 100 / 60, 2)) WHERE internal100 IS NULL AND internalScore > 0;

-- exam cell "General announcement" broadcasts
ALTER TABLE exam_cell_notifications
  MODIFY type ENUM('result_published','marks_submitted','marks_rejected','reminder','general') NOT NULL;
