// Course plan of each subject a faculty member (or HOD) is allocated, filled in the college format.
// Every route works from the signed-in person's own active allocation, so nobody can reach another's plan.
import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { models } from '../../models/index.js';
import { isClosedClass } from '../../utils/pastRecords.js';
import { TEMPLATES, SUBJECT_TYPES, SUBJECT_TYPE_LABELS, cleanDetails, cleanField, missingDetails } from '../../utils/coursePlanTemplates.js';

const { FacultySubjectAssignment, Subject, Class: ClassModel, Department, Faculty, Student, CourseLessonPlan, CoursePlanDocument } = models;

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

const include = [
  { model: Subject, as: 'subject', required: true, attributes: ['id', 'subject_code', 'subject_name', 'type', 'credits', 'department_id'] },
  {
    model: ClassModel, as: 'class', required: true, attributes: ['id', 'name', 'semester', 'batch', 'status'],
    include: [{ model: Department, as: 'department', attributes: ['id', 'short_name', 'full_name'] }],
  },
];

const planKey = (assignment) => ({
  facultyId: assignment.faculty_id,
  subjectId: assignment.subject_id,
  classId: assignment.class_id,
  academicYear: assignment.academic_year,
  semester: assignment.semester || assignment.class.semester || 1,
});

const lessonWhere = (assignment) => ({ faculty_id: assignment.faculty_id, subject_id: assignment.subject_id, class_id: assignment.class_id });

// Nominal roll: the active students of the allocated class, in register number order
const studentsOf = (classId) => ({ where: { classId, status: 'active' } });

async function nominalRoll(classId) {
  const students = await Student.findAll({
    ...studentsOf(classId),
    attributes: ['rollNumber', 'studentId', 'firstName', 'lastName'],
    order: [['rollNumber', 'ASC'], ['studentId', 'ASC']],
    raw: true,
  });
  return students.map((s) => ({
    registerNumber: s.rollNumber || s.studentId,
    name: [s.firstName, s.lastName].map((part) => String(part || '').trim()).filter((part) => /[a-z]/i.test(part)).join(' '),
  }));
}

const summary = async (assignment) => {
  const { subject, class: klass } = assignment;
  const { semester } = planKey(assignment);
  return {
    assignmentId: assignment.id,
    subjectCode: subject.subject_code,
    subjectName: subject.subject_name,
    subjectType: SUBJECT_TYPE_LABELS[subject.type] || subject.type,
    planType: SUBJECT_TYPES[subject.type] || null,
    credits: subject.credits === null ? null : Number(subject.credits),
    className: klass.name,
    department: klass.department?.full_name || '',
    departmentShort: klass.department?.short_name || '',
    semester,
    year: Math.ceil(semester / 2),
    academicYear: assignment.academic_year,
    term: semester % 2 ? 'Odd' : 'Even',
    totalHours: assignment.total_hours,
    periodsPerWeek: assignment.no_of_periods,
    strength: await Student.count(studentsOf(klass.id)),
  };
};

async function ownAssignment(req) {
  const assignment = await FacultySubjectAssignment.findOne({
    where: { id: Number(req.params.assignmentId) || 0, faculty_id: req.user.faculty_id, status: 'active' },
    include,
  });
  if (!assignment || await isClosedClass(assignment.class_id)) throw new ErrorResponse('This subject is not allocated to you', 404);
  return assignment;
}

async function templateOf(assignment) {
  const type = SUBJECT_TYPES[assignment.subject.type];
  if (!type) throw new ErrorResponse(`There is no course plan format for a "${assignment.subject.type}" subject. Ask your HOD to set the subject type.`, 400);
  return TEMPLATES[type];
}

const documentOf = (assignment) => CoursePlanDocument.findOne({ where: planKey(assignment) });

// A document counts as complete only if it was completed for the format the subject has now.
const isComplete = (document, template) => Boolean(document?.detailsCompletedAt && document.planType === template.key);

async function readyDocument(assignment) {
  const template = await templateOf(assignment);
  const document = await documentOf(assignment);
  if (!isComplete(document, template)) {
    throw new ErrorResponse('Fill in all the course details first. The course plan opens after that.', 400);
  }
  return { template, document };
}

// @route GET /api/v1/faculty/academics/my-course-plans
async function listPlans(where, includes = include) {
  const assignments = await FacultySubjectAssignment.findAll({
    where: { ...where, status: 'active' },
    include: includes,
    order: [['academic_year', 'DESC'], ['semester', 'ASC']],
  });
  const data = [];
  for (const assignment of assignments) {
    if (assignment.class.status === 'inactive') continue;
    const item = await summary(assignment);
    const document = await documentOf(assignment);
    const lessons = await CourseLessonPlan.findAll({ where: lessonWhere(assignment), attributes: ['is_completed'], raw: true });
    data.push({
      ...item,
      facultyName: assignment.faculty?.Name,
      detailsComplete: Boolean(item.planType && isComplete(document, TEMPLATES[item.planType])),
      detailsStarted: Boolean(document),
      topics: lessons.length,
      topicsCovered: lessons.filter((l) => l.is_completed).length,
    });
  }
  return data;
}

export const listMyCoursePlans = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await listPlans({ faculty_id: req.user.faculty_id }) });
});

// @route GET /api/v1/faculty/academics/my-course-plans/:assignmentId
async function buildPlan(assignment) {
  const template = await templateOf(assignment);
  const document = await documentOf(assignment);
  const faculty = await Faculty.findByPk(assignment.faculty_id, {
    attributes: ['Name', 'designation'],
    include: [{ model: Department, as: 'department', attributes: ['short_name'] }],
  });
  const info = await summary(assignment);
  const details = cleanDetails(template, document?.details || {});
  // Fields that come with a value from the format, until the faculty member saves their own
  for (const field of template.details) {
    if (document?.details?.[field.key] === undefined && (field.default || field.defaults)) details[field.key] = field.default || field.defaults;
  }
  const lessons = await CourseLessonPlan.findAll({
    where: lessonWhere(assignment),
    order: [['sno', 'ASC']],
    attributes: ['id', 'sno', 'unit_number', 'unit_label', 'topic', 'co_number', 'btl', 'delivery_mode', 'reference_book',
      'periods_required', 'periods_taken', 'cumulative_periods', 'is_completed', 'tentative_date', 'approval_status', 'approval_remarks'],
  });

  return {
    info: {
      ...info,
      staffName: faculty?.Name || '',
      designation: [faculty?.designation, faculty?.department?.short_name].filter(Boolean).join(' / '),
      yearSemester: `${ROMAN[info.year] || info.year} / ${ROMAN[info.semester] || info.semester}`,
    },
    template,
    details,
    progress: document?.progress || {},
    complete: isComplete(document, template),
    missing: missingDetails(template, details),
    lessons,
    students: await nominalRoll(assignment.class_id),
  };
}

export const getMyCoursePlan = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await buildPlan(await ownAssignment(req)) });
});

// ---------------------------------------------------------------------------------------------
// HOD: read-only view of the course plans of the classes in their own department.

const departmentInclude = (departmentId) => [
  include[0],
  { ...include[1], where: { department_id: departmentId || 0 } },
  { model: Faculty, as: 'faculty', attributes: ['faculty_id', 'Name'] },
];

// @route GET /api/v1/department-admin/academics/faculty-course-plans
export const listDepartmentCoursePlans = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await listPlans({}, departmentInclude(req.user.department_id)) });
});

// @route GET /api/v1/department-admin/academics/faculty-course-plans/:assignmentId
export const getDepartmentCoursePlan = asyncHandler(async (req, res, next) => {
  const assignment = await FacultySubjectAssignment.findOne({
    where: { id: Number(req.params.assignmentId) || 0, status: 'active' },
    include: departmentInclude(req.user.department_id),
  });
  if (!assignment || await isClosedClass(assignment.class_id)) return next(new ErrorResponse('Course plan not found in your department', 404));
  res.json({ success: true, data: await buildPlan(assignment) });
});

// @route PUT /api/v1/faculty/academics/my-course-plans/:assignmentId/details
export const saveDetails = asyncHandler(async (req, res, next) => {
  const assignment = await ownAssignment(req);
  const template = await templateOf(assignment);
  const details = cleanDetails(template, req.body?.details);
  const missing = missingDetails(template, details);
  const document = await documentOf(assignment);
  const wasComplete = isComplete(document, template);

  // Drafts are fine until it is first completed; after that nothing required may be emptied again.
  if (wasComplete && missing.length) {
    return next(new ErrorResponse(`These are required and cannot be left empty: ${missing.map((m) => m.label).join(', ')}`, 400));
  }
  const values = {
    details,
    planType: template.key,
    detailsCompletedAt: missing.length ? null : (wasComplete ? document.detailsCompletedAt : new Date()),
  };
  if (document) await document.update(values);
  else await CoursePlanDocument.create({ ...planKey(assignment), ...values, progress: {} });

  res.json({ success: true, data: { details, missing, complete: !missing.length } });
});

// @route PUT /api/v1/faculty/academics/my-course-plans/:assignmentId/progress/:section
export const saveProgressSection = asyncHandler(async (req, res, next) => {
  const assignment = await ownAssignment(req);
  const { template, document } = await readyDocument(assignment);
  const field = template.progress.find((f) => f.key === req.params.section);
  if (!field) return next(new ErrorResponse('Unknown section', 404));
  const value = cleanField(field, req.body?.value);
  await document.update({ progress: { ...(document.progress || {}), [field.key]: value } });
  res.json({ success: true, data: value });
});

// ---------------------------------------------------------------------------------------------
// Lesson plan rows: added and changed one at a time, so what is already taught is never lost.

const clip = (value, length) => (value ? String(value).trim().slice(0, length) : null);

function lessonValues(body) {
  const periods = Number.parseInt(body.periods_required, 10);
  const topic = clip(body.topic, 2000);
  if (!topic) throw new ErrorResponse('Enter the topic', 400);
  if (!Number.isInteger(periods) || periods < 1 || periods > 127) throw new ErrorResponse('No. of periods must be between 1 and 127', 400);
  const date = body.tentative_date ? new Date(body.tentative_date) : null;
  if (date && Number.isNaN(date.getTime())) throw new ErrorResponse('Enter a valid tentative date', 400);
  const unit = Number.parseInt(body.unit_number, 10);
  return {
    topic,
    unit_number: unit >= 1 && unit <= 127 ? unit : 1,
    unit_label: clip(body.unit_label, 50) || '',
    co_number: clip(body.co_number, 20) || '',
    btl: clip(body.btl, 20) || '',
    delivery_mode: clip(body.delivery_mode, 100),
    reference_book: clip(body.reference_book, 255),
    periods_required: periods,
    tentative_date: date,
  };
}

async function renumber(assignment) {
  const rows = await CourseLessonPlan.findAll({ where: lessonWhere(assignment), order: [['sno', 'ASC']] });
  let total = 0;
  for (const row of rows) {
    total += row.periods_required;
    if (row.cumulative_periods !== total) await row.update({ cumulative_periods: total });
  }
}

// A new or changed topic goes to the HOD for approval, as the existing course plan screens do.
const forApproval = (assignment) => ({
  approval_status: 'pending',
  approved_by: null,
  approved_date: null,
  approval_remarks: null,
  batch_submission_date: new Date(),
  upload_batch_id: `${assignment.faculty_id}_${assignment.subject_id}_${assignment.class_id}_${Date.now()}`,
});

// @route POST /api/v1/faculty/academics/my-course-plans/:assignmentId/lessons
export const addLesson = asyncHandler(async (req, res, next) => {
  const assignment = await ownAssignment(req);
  await readyDocument(assignment);
  const values = lessonValues(req.body || {});
  const last = (await CourseLessonPlan.max('sno', { where: lessonWhere(assignment) })) || 0;
  if (last >= 127) return next(new ErrorResponse('The lesson plan is full', 400));
  const key = planKey(assignment);
  const row = await CourseLessonPlan.create({
    ...values,
    ...lessonWhere(assignment),
    ...forApproval(assignment),
    academic_year: key.academicYear,
    semester: key.semester,
    sno: last + 1,
    periods_taken: 0,
    is_completed: false,
    created_by: assignment.faculty_id,
  });
  await renumber(assignment);
  res.status(201).json({ success: true, data: row });
});

const ownLesson = async (req, assignment) => {
  const row = await CourseLessonPlan.findOne({ where: { id: Number(req.params.lessonId) || 0, ...lessonWhere(assignment) } });
  if (!row) throw new ErrorResponse('Topic not found', 404);
  return row;
};

// @route PUT /api/v1/faculty/academics/my-course-plans/:assignmentId/lessons/:lessonId
export const updateLesson = asyncHandler(async (req, res) => {
  const assignment = await ownAssignment(req);
  await readyDocument(assignment);
  const row = await ownLesson(req, assignment);
  const values = lessonValues(req.body || {});
  await row.update({
    ...values,
    ...forApproval(assignment),
    is_completed: row.periods_taken >= values.periods_required,
    updated_by: assignment.faculty_id,
  });
  await renumber(assignment);
  res.json({ success: true, data: row });
});

// @route DELETE /api/v1/faculty/academics/my-course-plans/:assignmentId/lessons/:lessonId
export const deleteLesson = asyncHandler(async (req, res, next) => {
  const assignment = await ownAssignment(req);
  await readyDocument(assignment);
  const row = await ownLesson(req, assignment);
  const logged = models.PeriodTopicLog ? await models.PeriodTopicLog.count({ where: { lesson_plan_id: row.id } }) : 0;
  if (row.periods_taken > 0 || row.is_completed || logged) {
    return next(new ErrorResponse('This topic has already been taught, so it cannot be deleted', 400));
  }
  if (models.CourseLessonPlanNotification) {
    await models.CourseLessonPlanNotification.destroy({ where: { course_lesson_plan_id: row.id } });
  }
  await row.destroy();
  await renumber(assignment);
  res.json({ success: true, data: {} });
});
