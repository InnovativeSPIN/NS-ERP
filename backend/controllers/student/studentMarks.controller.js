import { Op } from 'sequelize';
import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { models } from '../../models/index.js';
import { latestAttempts, gpaOf, cgpaOf } from '../../services/performance.js';
import { viewOf } from '../../utils/markSchemes.js';
const { StudentMarks, StudentInternalMark, Subject, Student } = models;

// ─── Helper ────────────────────────────────────────────────────────────────
// req.user is the Student model instance fetched from DB in auth middleware.
// Its primary key (id) is the studentId we need for all queries.
const getStudentDbId = (user, next) => {
    if (user && user.id) {
        return user.id;
    }
    next(new ErrorResponse('Student profile not accessible', 404));
    return null;
};

// @desc   Get semester marks for logged-in student
// @route  GET /api/student/marks?semester=&academicYear=
// @access Private/Student
export const getMyMarks = asyncHandler(async (req, res, next) => {
    const studentId = getStudentDbId(req.user, next);
    if (!studentId) return;

    const where = { studentId };
    if (req.query.semester) where.semester = parseInt(req.query.semester);
    if (req.query.academicYear) where.academicYear = req.query.academicYear;

    const marks = await StudentMarks.findAll({
        where, // the student's own results of every semester
        include: [{ model: Subject, as: 'subject', attributes: ['subject_name', 'subject_code', 'credits'] }],
        order: [['semester', 'ASC']]
    });

    res.status(200).json({ success: true, count: marks.length, data: marks });
});

// @desc   Get internal marks for logged-in student
// @route  GET /api/student/marks/internal?semester=&internalNumber=
// @access Private/Student
export const getMyInternalMarks = asyncHandler(async (req, res, next) => {
    const studentId = getStudentDbId(req.user, next);
    if (!studentId) return;

    const where = { studentId, status: 'published' };
    if (req.query.semester) where.semester = parseInt(req.query.semester);
    if (req.query.internalNumber) where.internalNumber = parseInt(req.query.internalNumber);
    if (req.query.academicYear) where.academicYear = req.query.academicYear;

    const internalMarks = await StudentInternalMark.findAll({
        where, // own published marks of every semester
        include: [{ model: Subject, as: 'subject', attributes: ['subject_name', 'subject_code'] }],
        order: [['semester', 'ASC'], ['internalNumber', 'ASC']]
    });

    res.status(200).json({ success: true, count: internalMarks.length, data: internalMarks.map((m) => ({ ...m.toJSON(), view: viewOf(m) })) });
});

// @desc   Create/update marks (admin/faculty only)
// @route  POST /api/student/marks
// @access Private/Admin/Faculty
export const upsertMarks = asyncHandler(async (req, res, next) => {
    const { studentId, subjectId, semester, academicYear, internalMarks, externalMarks } = req.body;

    if (!studentId || !subjectId || !semester || !academicYear) {
        return next(new ErrorResponse('studentId, subjectId, semester and academicYear are required', 400));
    }

    const [record, created] = await StudentMarks.findOrCreate({
        where: { studentId, subjectId, semester, academicYear },
        defaults: { internalMarks, externalMarks, credits: req.body.credits || 4 }
    });

    if (!created) {
        await record.update({ internalMarks, externalMarks });
    }

    res.status(created ? 201 : 200).json({ success: true, data: record });
});

// @desc   Create/update internal mark (admin/faculty only)
// @route  POST /api/student/marks/internal
// @access Private/Admin/Faculty
export const upsertInternalMark = asyncHandler(async (req, res, next) => {
    const { studentId, subjectId, semester, academicYear, internalNumber, internalScore, assessmentScore } = req.body;

    if (!studentId || !subjectId || !semester || !academicYear || !internalNumber) {
        return next(new ErrorResponse('studentId, subjectId, semester, academicYear and internalNumber are required', 400));
    }

    const [record, created] = await StudentInternalMark.findOrCreate({
        where: { studentId, subjectId, semester, academicYear, internalNumber },
        defaults: { internalScore, assessmentScore }
    });

    if (!created) {
        await record.update({ internalScore, assessmentScore });
    }

    res.status(created ? 201 : 200).json({ success: true, data: record });
});

// @desc   Get CGPAs across semesters for logged-in student (summary)
// @route  GET /api/student/marks/summary
// @access Private/Student
export const getMarksSummary = asyncHandler(async (req, res, next) => {
    const studentId = getStudentDbId(req.user, next);
    if (!studentId) return;

    const marks = await StudentMarks.findAll({
        where: { studentId, status: { [Op.in]: ['pass', 'fail'] } },
        include: [{ model: Subject, as: 'subject', attributes: ['subject_name', 'subject_code', 'credits'] }],
        order: [['semester', 'ASC']]
    });

    // Group by semester, counting only the latest attempt of each subject
    const latestIds = new Set(latestAttempts(marks.map((m) => m.get({ plain: true }))).map((m) => m.id));
    const semesterMap = {};
    for (const m of marks.filter((row) => latestIds.has(row.id))) {
        const sem = m.semester;
        if (!semesterMap[sem]) semesterMap[sem] = { semester: sem, subjects: [], totalCredits: 0 };
        semesterMap[sem].subjects.push(m);
        semesterMap[sem].totalCredits += m.credits;
    }

    const semesters = Object.values(semesterMap).map(s => ({
        ...s,
        gpa: +(gpaOf(s.subjects.map((m) => m.get({ plain: true }))) ?? 0).toFixed(2)
    }));

    const cgpa = cgpaOf(semesters.flatMap((s) => s.subjects.map((m) => m.get({ plain: true })))) ?? 0;

    res.status(200).json({ success: true, data: { cgpa, semesters } });
});

// @desc   Delete a mark record (admin only)
// @route  DELETE /api/student/marks/:id
// @access Private/Admin
export const deleteMark = asyncHandler(async (req, res, next) => {
    const record = await StudentMarks.findByPk(req.params.id);
    if (!record) return next(new ErrorResponse('Mark record not found', 404));
    await record.destroy();
    res.status(200).json({ success: true, data: {} });
});
