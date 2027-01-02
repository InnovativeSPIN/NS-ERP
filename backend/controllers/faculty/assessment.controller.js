import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { models } from '../../models/index.js';
import { seesPast } from '../../utils/pastRecords.js';
import { Op } from 'sequelize';
import { ATTENDED } from '../../utils/attendanceRules.js';
import { compute, hoursFor, schemeKey, sheetOf, sheetsOf } from '../../utils/markSchemes.js';

const { Student, StudentInternalMark, ExamCellSubmission, ExamCellNotification, Subject, Class, FacultySubjectAssignment } = models;

const LOCKED = ['submitted', 'under_review', 'verified', 'published'];

// The rule set of one of the signed-in staff member's subject allocations
const allocationScheme = async (req, { classId, subjectId, academicYear }) => {
  const allocation = await FacultySubjectAssignment.findOne({
    where: { faculty_id: req.user.faculty_id || 0, class_id: classId, subject_id: subjectId, academic_year: academicYear },
    include: [{ model: Subject, as: 'subject', attributes: ['type'] }],
    order: [['status', 'ASC']], // 'active' first
  });
  return allocation && { allocation, key: schemeKey(allocation.regulation, allocation.subject?.type) };
};

// Attended and conducted hours of each student for this subject, from the attendance register
const attendanceOf = async ({ classId, subjectId, semester, academicYear }) => {
  const rows = await models.User.sequelize.query(
    `SELECT student_id, COUNT(*) AS conducted, SUM(status IN (:attended)) AS attended FROM student_attendance
      WHERE class_id = :classId AND subject_id = :subjectId AND semester = :semester AND academic_year = :academicYear
      GROUP BY student_id`,
    { replacements: { attended: ATTENDED, classId, subjectId, semester, academicYear }, type: 'SELECT' }
  );
  return new Map(rows.map((r) => [Number(r.student_id), { attended: Number(r.attended), conducted: Number(r.conducted) }]));
};

const classRoll = (classId) => Student.findAll({
  where: { classId, status: 'active' },
  attributes: ['id', 'studentId', 'firstName', 'lastName', 'email', 'status'],
  order: [['studentId', 'ASC']]
});

// @desc   Regulation and mark sheets of one allocated subject
// @route  GET /api/v1/faculty/academics/assessment/scheme
export const getAssessmentScheme = asyncHandler(async (req, res, next) => {
  const found = await allocationScheme(req, req.query);
  if (!found) return next(new ErrorResponse('You are not assigned to this subject for this class', 403));
  res.json({ success: true, regulation: found.key.slice(0, 4), scheme: found.key, sheets: sheetsOf(found.key) });
});

// Saving a sheet: marks are entered out of 100 and everything else is worked out here
const saveSheet = async (req, res, next) => {
  const { subjectId, classId, semester, academicYear, internalNumber, marks } = req.body;
  const found = await allocationScheme(req, req.body);
  const sheet = found && sheetOf(found.key, internalNumber);
  if (!sheet) return next(new ErrorResponse('You are not assigned to this mark sheet', 403));

  const [roll, attendance] = await Promise.all([classRoll(classId), attendanceOf(req.body)]);
  const inClass = new Map(roll.map((s) => [s.id, s.studentId]));
  const records = [];
  for (const entry of marks) {
    const studentId = Number(entry.studentId);
    if (!inClass.has(studentId)) return next(new ErrorResponse('A student in the list is not in this class', 400));
    let { attended = 0, conducted = 0 } = attendance.get(studentId) || {};
    // hours the staff typed in replace the register's: 2025 is always out of 45
    const manual = entry.attended !== undefined && entry.attended !== null && entry.attended !== '';
    if (manual) {
      attended = Number(entry.attended);
      conducted = found.key.startsWith('2025') ? 45 : Number(req.body.totalHours);
      if (!Number.isInteger(conducted) || conducted < 1 || conducted > 999) return next(new ErrorResponse('Enter the total number of hours taken (a whole number)', 400));
      if (!Number.isInteger(attended) || attended < 0 || attended > conducted) return next(new ErrorResponse(`${inClass.get(studentId)}: hours attended must be a whole number from 0 to ${conducted}`, 400));
    }
    let result;
    try { result = compute(sheet, entry.parts, attended, conducted); }
    catch (error) { return next(new ErrorResponse(`${inClass.get(studentId)}: ${error.message}`, 400)); }
    const [first, second, ...more] = sheet.fields.map((f) => result.converted[f.key]);
    const two = sheet.fields.length === 2 && !more.length;
    records.push({
      where: { studentId, subjectId, semester, academicYear, internalNumber },
      values: {
        classId,
        scheme: found.key,
        parts: manual ? { ...result.parts, manualHours: 1 } : result.parts,
        internal100: result.parts[sheet.fields[0].key] ?? null,
        internalScore: two ? first : result.total,
        assessmentScore: two ? second : null,
        assignment1: null,
        assignment2: null,
        totalScore: result.total,
        workHours: conducted,
        presentHours: attended,
        attendancePercentage: hoursFor(found.key, attended, conducted).percentage,
        status: 'draft',
      },
    });
  }
  // everything is valid: write it
  await models.User.sequelize.transaction(async (transaction) => {
    for (const { where, values } of records) {
      const record = await StudentInternalMark.findOne({ where, transaction });
      if (record) await record.update(values, { transaction });
      else await StudentInternalMark.create({ ...where, ...values }, { transaction });
    }
  });
  res.status(200).json({ success: true, message: 'Draft marks saved successfully', count: records.length });
};

// @desc   Get students list and existing marks for assessment
// @route  GET /api/v1/faculty/academics/assessment/students
// @access Private/Faculty
export const getAssessmentStudents = asyncHandler(async (req, res, next) => {
  const { classId, subjectId, semester, academicYear, internalNumber } = req.query;

  if (!classId || !subjectId || !semester || !academicYear || !internalNumber) {
    return next(new ErrorResponse('Please provide all query filters: classId, subjectId, semester, academicYear, internalNumber', 400));
  }

  try {
    // 1. Get class details
    const cls = await Class.findByPk(classId);
    if (!cls) {
      return next(new ErrorResponse('Class not found', 404));
    }

    if (!seesPast(req.user) && (cls.status === 'inactive' || Number(semester) < Number(cls.semester))) {
      return next(new ErrorResponse('Records of past semesters are visible to admins only', 403));
    }

    // 2. Fetch all active students in the class
    const students = await classRoll(classId);
    const found = await allocationScheme(req, req.query);
    const sheet = found && sheetOf(found.key, internalNumber);
    const attendance = sheet ? await attendanceOf(req.query) : new Map();

    // 3. Fetch existing marks for this batch/internalNumber
    const marks = await StudentInternalMark.findAll({
      where: {
        subjectId,
        semester,
        academicYear,
        internalNumber,
        classId
      }
    });

    // 4. Fetch the batch submission status from exam_cell_submissions
    const submission = await ExamCellSubmission.findOne({
      where: {
        subjectId,
        classId,
        semester,
        academicYear,
        internalNumber
      }
    });

    // Map marks by studentId
    const marksMap = {};
    marks.forEach(m => {
      marksMap[m.studentId] = m;
    });

    // Combine students and marks
    const data = students.map(student => {
      const mark = marksMap[student.id];
      const saved = mark && sheet && mark.scheme === found.key;
      const parts = saved ? (typeof mark.parts === 'string' ? JSON.parse(mark.parts) : mark.parts) || {} : {};
      const { attended = 0, conducted = 0 } = parts.manualHours
        ? { attended: mark.presentHours, conducted: mark.workHours }
        : attendance.get(student.id) || {};
      return {
        parts,
        manualHours: Boolean(parts.manualHours),
        // the register's own figures, shown beside the sheet's hours for reference only
        register: attendance.get(student.id) || { attended: 0, conducted: 0 },
        attended,
        conducted,
        hours: sheet ? hoursFor(found.key, attended, conducted) : null,
        // a total saved before the regulation sheets existed
        earlierTotal: mark && !mark.scheme && mark.totalScore != null ? Number(mark.totalScore) : null,
        id: student.id,
        regNo: student.studentId,
        name: `${student.firstName} ${student.lastName || ''}`.trim(),
        marks: mark ? {
          markId: mark.id,
          internal100: mark.internal100 != null ? String(Number(mark.internal100)) : "",
          internal60: mark.internalScore != null ? String(Number(mark.internalScore)) : "",
          assignment1: mark.assignment1 != null ? String(Number(mark.assignment1)) : "",
          assignment2: mark.assignment2 != null ? String(Number(mark.assignment2)) : "",
          assignmentTotal: mark.assessmentScore != null ? String(Number(mark.assessmentScore)) : "",
          workingHours: String(mark.workHours ?? 60),
          presentHours: mark.presentHours != null ? mark.presentHours.toString() : "",
          attendancePercentage: mark.attendancePercentage != null ? Number(mark.attendancePercentage) + "%" : "",
          totalMarks: mark.totalScore != null ? String(Number(mark.totalScore)) : "",
          remarks: mark.remarks || "",
          status: mark.totalScore != null ? (parseFloat(mark.totalScore) >= 50 ? "Pass" : "Fail") : "-",
          verified: mark.status === 'verified' || mark.status === 'published',
          dbStatus: mark.status
        } : {
          markId: null,
          internal100: "",
          internal60: "",
          assignment1: "",
          assignment2: "",
          assignmentTotal: "",
          workingHours: "60",
          presentHours: "",
          attendancePercentage: "",
          totalMarks: "",
          remarks: "",
          status: "-",
          verified: false,
          dbStatus: "draft"
        }
      };
    });

    res.status(200).json({
      success: true,
      count: data.length,
      regulation: found ? found.key.slice(0, 4) : null,
      sheet: sheet || null,
      status: submission ? submission.status : 'draft',
      rejectionReason: submission ? submission.rejectionReason : null,
      data
    });
  } catch (error) {
    return next(new ErrorResponse(`Error fetching assessment: ${error.message}`, 500));
  }
});

// @desc   Save/update marks as draft (single or batch save)
// @route  POST /api/v1/faculty/academics/assessment/marks/save
// @access Private/Faculty
export const saveAssessmentMarks = asyncHandler(async (req, res, next) => {
  const { subjectId, classId, semester, academicYear, internalNumber, batch, marks } = req.body;

  if (!subjectId || !classId || !semester || !academicYear || !internalNumber || !marks || !Array.isArray(marks)) {
    return next(new ErrorResponse('Please provide all required fields and marks array', 400));
  }

  try {
    // Check if batch is already submitted/published
    const submission = await ExamCellSubmission.findOne({
      where: {
        subjectId,
        classId,
        semester,
        academicYear,
        internalNumber
      }
    });

    if (submission && LOCKED.includes(submission.status)) {
      return next(new ErrorResponse(`Cannot save drafts. Marks for this batch are already ${submission.status}.`, 400));
    }

    if (marks.some((m) => m.parts)) return await saveSheet(req, res, next);

    // Entry without `parts` is the earlier format (the phone app). It must not overwrite a regulation sheet.
    const found = await allocationScheme(req, req.body);
    const onSheet = await StudentInternalMark.count({
      where: { subjectId, classId, semester, academicYear, internalNumber, scheme: { [Op.ne]: null } }
    });
    if (onSheet || found?.allocation.regulation === '2025') {
      return next(new ErrorResponse('These marks are entered in the web ERP. Please use the website.', 400));
    }

    const savedRecords = [];

    for (const entry of marks) {
      const {
        studentId,
        internal100,
        internal60,
        assignment1,
        assignment2,
        assignmentTotal,
        workingHours,
        presentHours,
        attendancePercentage,
        totalMarks,
        remarks
      } = entry;

      // Find or create StudentInternalMark
      const [record, created] = await StudentInternalMark.findOrCreate({
        where: {
          studentId,
          subjectId,
          semester,
          academicYear,
          internalNumber
        },
        defaults: {
          internal100: internal100 !== "" ? parseFloat(internal100) : null,
          internalScore: internal60 !== "" ? parseFloat(internal60) : null,
          assignment1: assignment1 !== "" ? parseFloat(assignment1) : null,
          assignment2: assignment2 !== "" ? parseFloat(assignment2) : null,
          assessmentScore: assignmentTotal !== "" ? parseFloat(assignmentTotal) : null,
          workHours: workingHours !== "" ? parseInt(workingHours) : 60,
          presentHours: presentHours !== "" ? parseInt(presentHours) : null,
          attendancePercentage: attendancePercentage !== "" ? parseFloat(attendancePercentage) : null,
          totalScore: totalMarks !== "" ? parseFloat(totalMarks) : null,
          remarks: remarks || null,
          status: 'draft',
          classId
        }
      });

      if (!created) {
        await record.update({
          internal100: internal100 !== "" ? parseFloat(internal100) : null,
          internalScore: internal60 !== "" ? parseFloat(internal60) : null,
          assignment1: assignment1 !== "" ? parseFloat(assignment1) : null,
          assignment2: assignment2 !== "" ? parseFloat(assignment2) : null,
          assessmentScore: assignmentTotal !== "" ? parseFloat(assignmentTotal) : null,
          workHours: workingHours !== "" ? parseInt(workingHours) : 60,
          presentHours: presentHours !== "" ? parseInt(presentHours) : null,
          attendancePercentage: attendancePercentage !== "" ? parseFloat(attendancePercentage) : null,
          totalScore: totalMarks !== "" ? parseFloat(totalMarks) : null,
          remarks: remarks || null,
          status: 'draft',
          classId
        });
      }

      savedRecords.push(record);
    }

    res.status(200).json({
      success: true,
      message: 'Draft marks saved successfully',
      count: savedRecords.length
    });
  } catch (error) {
    return next(new ErrorResponse(`Error saving marks: ${error.message}`, 500));
  }
});

// @desc   Submit batch to exam cell
// @route  POST /api/v1/faculty/academics/assessment/marks/submit
// @access Private/Faculty
export const submitAssessmentMarks = asyncHandler(async (req, res, next) => {
  const { subjectId, classId, semester, academicYear, internalNumber, batch } = req.body;

  if (!subjectId || !classId || !semester || !academicYear || !internalNumber || !batch) {
    return next(new ErrorResponse('Please provide all details: subjectId, classId, semester, academicYear, internalNumber, batch', 400));
  }

  try {
    const facultyId = req.user.faculty_id;
    if (!facultyId) {
      return next(new ErrorResponse('Faculty ID not found for current session', 400));
    }

    // 1. Fetch marks for this batch
    const marks = await StudentInternalMark.findAll({
      where: {
        subjectId,
        semester,
        academicYear,
        internalNumber,
        classId
      }
    });

    // 2. Validate all marks are filled
    if (marks.length === 0) {
      return next(new ErrorResponse('No marks records found to submit. Please save draft marks first.', 400));
    }

    const incomplete = marks.some((m) => {
      const sheet = m.scheme && sheetOf(m.scheme, m.internalNumber);
      if (!sheet) return m.internal100 === null || m.internalScore === null || m.totalScore === null;
      const parts = typeof m.parts === 'string' ? JSON.parse(m.parts) : m.parts;
      return !compute(sheet, parts, m.presentHours, m.workHours).complete;
    });
    if (incomplete) {
      return next(new ErrorResponse('Please fill all student internal and assessment scores before submitting to the Exam Cell.', 400));
    }

    // 3. Update status to submitted for all records
    await StudentInternalMark.update({
      status: 'submitted',
      submittedBy: facultyId,
      submittedAt: new Date()
    }, {
      where: {
        subjectId,
        semester,
        academicYear,
        internalNumber,
        classId
      }
    });

    // 4. Create or update ExamCellSubmission
    let submission = await ExamCellSubmission.findOne({
      where: {
        facultyId,
        subjectId,
        classId,
        semester,
        academicYear,
        internalNumber
      }
    });

    if (submission) {
      await submission.update({
        status: 'submitted',
        totalStudents: marks.length,
        submittedAt: new Date(),
        rejectionReason: null
      });
    } else {
      submission = await ExamCellSubmission.create({
        facultyId,
        subjectId,
        classId,
        semester,
        academicYear,
        batch,
        internalNumber,
        status: 'submitted',
        totalStudents: marks.length,
        submittedAt: new Date()
      });
    }

    // 5. Create Exam Cell Notification
    await ExamCellNotification.create({
      submissionId: submission.id,
      // the column refers to a user account; a faculty id there made every submission fail
      createdBy: (await models.User.findOne({ where: { email: req.user.email }, attributes: ['id'] }))?.id ?? null,
      title: 'Marks Batch Submitted',
      message: `Faculty has submitted assessment marks for Subject ${subjectId}, Class ${classId}, IA #${internalNumber}`,
      type: 'marks_submitted',
      targetRole: ['exam-cell-admin']
    });

    res.status(200).json({
      success: true,
      message: 'Marks submitted to Exam Cell for review',
      data: submission
    });
  } catch (error) {
    return next(new ErrorResponse(`Error submitting marks: ${error.message}`, 500));
  }
});

// @desc   List all submissions by current faculty
// @route  GET /api/v1/faculty/academics/assessment/submissions
// @access Private/Faculty
export const getFacultySubmissions = asyncHandler(async (req, res, next) => {
  const facultyId = req.user.faculty_id;
  if (!facultyId) {
    return next(new ErrorResponse('Faculty ID not found', 400));
  }

  try {
    const submissions = await ExamCellSubmission.findAll({
      where: { facultyId },
      include: [
        { model: Subject, as: 'subject', attributes: ['subject_name', 'subject_code'] },
        { model: Class, as: 'class', attributes: ['name', 'section', 'semester'] }
      ],
      order: [['submitted_at', 'DESC']]
    });

    res.status(200).json({
      success: true,
      count: submissions.length,
      data: submissions
    });
  } catch (error) {
    return next(new ErrorResponse(`Error fetching submissions: ${error.message}`, 500));
  }
});
