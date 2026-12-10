-- Run once on a database created with `sync` (setup-local-db.js).
-- The history tables (promotion_runs, student_semester_history) are created by the server on start.
-- These two limits stopped a subject being allocated again in a later year, and a faculty member
-- teaching two subjects in one class. Skip a line if your database does not have that index.
ALTER TABLE faculty_subject_assignments DROP INDEX faculty_subject_assignments_faculty_id_subject_id_unique;
ALTER TABLE faculty_subject_assignments DROP INDEX faculty_subject_assignments_faculty_id_class_id_unique;
