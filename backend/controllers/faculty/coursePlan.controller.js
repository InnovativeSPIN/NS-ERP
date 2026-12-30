// Course plan of each subject a faculty member (or HOD) is allocated, filled in the college format.
// Every route works from the signed-in person's own active allocation, so nobody can reach another's plan.
import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { fn, col, Op } from 'sequelize';
import fs from 'fs';
import path from 'path';
import { models, sequelize } from '../../models/index.js';
import { PARTS, buildDocxTemplate, readDocxTemplate } from '../../utils/coursePlanDocx.js';
import { isClosedClass } from '../../utils/pastRecords.js';
import { CoursePlanVerification } from '../../models/CoursePlanVerification.model.js';
import { TEMPLATES, SUBJECT_TYPES, SUBJECT_TYPE_LABELS, cleanDetails, cleanField } from '../../utils/coursePlanTemplates.js';

const { FacultySubjectAssignment, Subject, Class: ClassModel, Department, Faculty, Student, CourseLessonPlan, CoursePlanDocument } = models;

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

const include = [
  { model: Subject, as: 'subject', required: true, attributes: ['id', 'subject_code', 'subject_name', 'type', 'credits', 'department_id', 'syllabus_type'] },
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
    raw: true,
  });
  // the university register number is the long one (9210...); a class roll number such as 1, 2 is not it
  const registerNo = (s) => [s.studentId, s.rollNumber].find((n) => /^\d{10,}$/.test(n || '')) || s.studentId || s.rollNumber;
  return students.map((s) => ({
    registerNumber: registerNo(s),
    name: [s.firstName, s.lastName].map((part) => String(part || '').trim()).filter((part) => /[a-z]/i.test(part)).join(' '),
  })).sort((a, b) => String(a.registerNumber).localeCompare(String(b.registerNumber), 'en', { numeric: true }));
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
    syllabusType: subject.syllabus_type || 'syllabus',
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

// Nothing is mandatory, so the course plan is open at once; its record is made on the first write.
async function readyDocument(assignment) {
  const template = await templateOf(assignment);
  const document = (await documentOf(assignment))
    || (await CoursePlanDocument.create({ ...planKey(assignment), planType: template.key, details: {}, progress: {} }));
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
    complete: true, // the installed app locks the course plan on this
    missing: [],
    lessons,
    students: await nominalRoll(assignment.class_id),
  };
}

export const getMyCoursePlan = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await buildPlan(await ownAssignment(req)) });
});

// ---------------------------------------------------------------------------------------------
// HOD: read-only view of the course plans of the classes in their own department, and of
// what their own staff teach in other departments (those are approved by the class's HOD).

const departmentInclude = [...include, { model: Faculty, as: 'faculty', required: true, attributes: ['faculty_id', 'Name'] }];
const inDepartment = (departmentId) => ({
  [Op.or]: [{ '$class.department_id$': departmentId || 0 }, { '$faculty.department_id$': departmentId || 0 }],
});

// @route GET /api/v1/department-admin/academics/faculty-course-plans
export const listDepartmentCoursePlans = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await listPlans(inDepartment(req.user.department_id), departmentInclude) });
});

// @route GET /api/v1/department-admin/academics/faculty-course-plans/:assignmentId
export const getDepartmentCoursePlan = asyncHandler(async (req, res, next) => {
  const assignment = await FacultySubjectAssignment.findOne({
    where: { id: Number(req.params.assignmentId) || 0, status: 'active', ...inDepartment(req.user.department_id) },
    include: departmentInclude,
  });
  if (!assignment || await isClosedClass(assignment.class_id)) return next(new ErrorResponse('Course plan not found in your department', 404));
  res.json({ success: true, data: await buildPlan(assignment) });
});

// @route DELETE /api/v1/department-admin/academics/faculty-course-plans/:assignmentId
// Removes what was written for the plan; the subject stays allocated, so the faculty member can start again.
export const deleteDepartmentCoursePlan = asyncHandler(async (req, res, next) => {
  const assignment = await FacultySubjectAssignment.findOne({
    where: { id: Number(req.params.assignmentId) || 0, status: 'active', ...inDepartment(req.user.department_id) },
    include: departmentInclude,
  });
  if (!assignment || await isClosedClass(assignment.class_id)) return next(new ErrorResponse('Course plan not found in your department', 404));

  const lessons = await CourseLessonPlan.findAll({ where: lessonWhere(assignment), attributes: ['id', 'periods_taken', 'is_completed'] });
  const ids = lessons.map((l) => l.id);
  // Deleting a taught topic would take its class log with it
  const logged = ids.length && models.PeriodTopicLog ? await models.PeriodTopicLog.count({ where: { lesson_plan_id: ids } }) : 0;
  if (logged || lessons.some((l) => l.periods_taken > 0 || l.is_completed)) {
    return next(new ErrorResponse('Topics in this course plan have already been taught, so it cannot be deleted', 400));
  }
  await sequelize.transaction(async (transaction) => {
    if (ids.length) {
      await models.CourseLessonPlanNotification?.destroy({ where: { course_lesson_plan_id: ids }, transaction });
      await CourseLessonPlan.destroy({ where: { id: ids }, transaction });
    }
    await CoursePlanDocument.destroy({ where: planKey(assignment), transaction });
    await CoursePlanVerification.destroy({ where: { assignment_id: assignment.id }, transaction });
  });
  res.json({ success: true, data: {} });
});

// ---------------------------------------------------------------------------------------------
// Principal and Vice Principal: every department's course plans, and their "verified" mark.

const collegeInclude = [
  ...include,
  { model: Faculty, as: 'faculty', required: true, attributes: ['faculty_id', 'Name'], include: [{ model: Department, as: 'department', attributes: ['short_name'] }] },
];

// A topic added or edited after the mark was given takes the mark away (marking hours as taught does not).
const current = (marks, changedAt) => marks
  .filter((m) => !changedAt || new Date(m.verified_at) >= new Date(changedAt))
  .map((m) => ({ role: m.role, by: m.verified_by, at: m.verified_at }));

const lessonStats = async (where = {}) => new Map((await CourseLessonPlan.findAll({
  where,
  attributes: ['faculty_id', 'subject_id', 'class_id', [fn('COUNT', col('id')), 'topics'], [fn('SUM', col('is_completed')), 'covered'], [fn('MAX', col('batch_submission_date')), 'changedAt']],
  group: ['faculty_id', 'subject_id', 'class_id'],
  raw: true,
})).map((r) => [`${r.faculty_id}:${r.subject_id}:${r.class_id}`, r]));

const planRole = (user) => {
  const role = String(user.role?.role_name || user.role || '').toLowerCase().replace(/[-\s]/g, '');
  return { executiveadmin: 'principal', viceprincipal: 'vice-principal' }[role] || null;
};

// @route GET /api/v1/principal/course-plans
export const listCollegeCoursePlans = asyncHandler(async (req, res) => {
  const [assignments, stats, marks, teachers] = await Promise.all([
    FacultySubjectAssignment.findAll({ where: { status: 'active' }, include: collegeInclude }),
    lessonStats(),
    CoursePlanVerification.findAll({ raw: true }),
    Faculty.findAll({ where: { status: ['active', 'on_leave'] }, attributes: ['faculty_id', 'Name'], include: [{ model: Department, as: 'department', attributes: ['short_name'] }] }),
  ]);
  const plans = assignments.filter((a) => a.class.status !== 'inactive').map((a) => {
    const lesson = stats.get(`${a.faculty_id}:${a.subject_id}:${a.class_id}`);
    return {
      assignmentId: a.id,
      facultyId: a.faculty_id,
      facultyName: a.faculty.Name,
      department: a.faculty.department?.short_name || '-',
      subjectCode: a.subject.subject_code,
      subjectName: a.subject.subject_name,
      className: a.class.name,
      semester: a.semester || a.class.semester,
      academicYear: a.academic_year,
      topics: Number(lesson?.topics || 0),
      topicsCovered: Number(lesson?.covered || 0),
      verified: lesson ? current(marks.filter((m) => m.assignment_id === a.id), lesson.changedAt) : [],
    };
  }).sort((x, y) => x.department.localeCompare(y.department) || x.facultyName.localeCompare(y.facultyName) || x.subjectCode.localeCompare(y.subjectCode));

  const allotted = new Set(plans.map((p) => p.facultyId));
  const noSubject = teachers.filter((t) => !allotted.has(t.faculty_id))
    .map((t) => ({ facultyId: t.faculty_id, facultyName: t.Name, department: t.department?.short_name || '-' }));
  res.json({ success: true, data: { plans, noSubject, myRole: planRole(req.user) } });
});

const collegeAssignment = async (req) => {
  const assignment = await FacultySubjectAssignment.findOne({ where: { id: Number(req.params.assignmentId) || 0, status: 'active' }, include: collegeInclude });
  if (!assignment) throw new ErrorResponse('Course plan not found', 404);
  return assignment;
};

const marksOf = async (assignment) => {
  const lesson = (await lessonStats(lessonWhere(assignment))).get(`${assignment.faculty_id}:${assignment.subject_id}:${assignment.class_id}`);
  if (!lesson) return null; // nothing uploaded
  return current(await CoursePlanVerification.findAll({ where: { assignment_id: assignment.id }, raw: true }), lesson.changedAt);
};

// @route GET /api/v1/principal/course-plans/:assignmentId
export const getCollegeCoursePlan = asyncHandler(async (req, res) => {
  const assignment = await collegeAssignment(req);
  res.json({ success: true, data: { ...(await buildPlan(assignment)), verified: (await marksOf(assignment)) || [], myRole: planRole(req.user) } });
});

// @route PUT|DELETE /api/v1/principal/course-plans/:assignmentId/verify
export const verifyCoursePlan = asyncHandler(async (req, res) => {
  const role = planRole(req.user);
  if (!role) throw new ErrorResponse('Only the Principal and the Vice Principal verify course plans', 403);
  const assignment = await collegeAssignment(req);
  const key = { assignment_id: assignment.id, role };
  if (req.method === 'DELETE') await CoursePlanVerification.destroy({ where: key });
  else {
    if (!(await marksOf(assignment))) throw new ErrorResponse('No course plan has been uploaded yet', 400);
    await CoursePlanVerification.upsert({ ...key, verified_by: req.user.name || req.user.Name || req.user.email, verified_at: new Date() });
  }
  res.json({ success: true, data: await marksOf(assignment) });
});

// @route PUT /api/v1/faculty/academics/my-course-plans/:assignmentId/details
async function storeDetails(assignment, template, input) {
  const details = cleanDetails(template, input);
  const document = await documentOf(assignment);
  const values = { details, planType: template.key, detailsCompletedAt: document?.detailsCompletedAt || new Date() };
  if (document) await document.update(values);
  else await CoursePlanDocument.create({ ...planKey(assignment), ...values, progress: {} });
  // the installed app still reads these two
  return { details, missing: [], complete: true };
}

export const saveDetails = asyncHandler(async (req, res) => {
  const assignment = await ownAssignment(req);
  res.json({ success: true, data: await storeDetails(assignment, await templateOf(assignment), req.body?.details) });
});

// @route PUT /api/v1/faculty/academics/my-course-plans/:assignmentId/progress/:section
export const saveProgressSection = asyncHandler(async (req, res, next) => {
  const assignment = await ownAssignment(req);
  const { template, document } = await readyDocument(assignment);
  const field = [...template.progress, ...(template.syllabus || [])].find((f) => f.key === req.params.section);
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

// A new or changed topic is a draft (no approval status) until the staff member submits it to the HOD.
const asDraft = () => ({
  approval_status: null,
  approved_by: null,
  approved_date: null,
  approval_remarks: null,
  batch_submission_date: new Date(), // when it last changed: a Principal's "verified" mark goes by this
  upload_batch_id: null,
});

// @route POST /api/v1/faculty/academics/my-course-plans/:assignmentId/submit
export const submitLessons = asyncHandler(async (req, res, next) => {
  const assignment = await ownAssignment(req);
  // rows the HOD sent back go again with the new ones
  const where = { ...lessonWhere(assignment), [Op.or]: [{ approval_status: null }, { approval_status: ['rejected', 'revision_requested'] }] };
  // a non-syllabus subject is submitted without topics: one row carries the submission through HOD approval
  if (assignment.subject.syllabus_type === 'non-syllabus' && !(await CourseLessonPlan.count({ where: lessonWhere(assignment) }))) {
    const key = planKey(assignment);
    await CourseLessonPlan.create({
      ...lessonWhere(assignment), ...asDraft(),
      topic: 'Non-syllabus subject (submitted without topics)', unit_number: 1, unit_label: '', co_number: '', btl: '', periods_required: 1,
      cumulative_periods: 1, academic_year: key.academicYear, semester: key.semester, sno: 1, periods_taken: 0, is_completed: false, created_by: assignment.faculty_id,
    });
  }
  const [count] = await CourseLessonPlan.update({
    approval_status: 'pending',
    approved_by: null,
    approved_date: null,
    approval_remarks: null,
    upload_batch_id: `${assignment.faculty_id}_${assignment.subject_id}_${assignment.class_id}_${Date.now()}`,
  }, { where });
  if (!count) return next(new ErrorResponse('There is nothing new to submit. Add or change a topic first.', 400));

  // the HOD of the class approves, whichever department the staff member is from
  try {
    const departmentId = assignment.class.department?.id;
    const hods = departmentId ? await Faculty.findAll({ where: { role_id: 7, department_id: departmentId }, attributes: ['faculty_id'], raw: true }) : [];
    const first = await CourseLessonPlan.findOne({ where: { ...lessonWhere(assignment), approval_status: 'pending' }, attributes: ['id'], order: [['sno', 'ASC']] });
    for (const hod of hods) {
      await models.CourseLessonPlanNotification.create({
        course_lesson_plan_id: first?.id, faculty_id: assignment.faculty_id, subject_id: assignment.subject_id, class_id: assignment.class_id,
        recipient_type: 'department-admin', recipient_id: hod.faculty_id, notification_type: 'approval_request', is_read: false,
      });
    }
  } catch (error) {
    console.warn('[submitLessons] HOD notification failed:', error.message);
  }
  res.json({ success: true, data: { submitted: count } });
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
    ...asDraft(),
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
    ...asDraft(),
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

// ---------------------------------------------------------------------------------------------
// Word upload: the faculty member fills a template instead of typing into the form.

const partOf = (req) => {
  if (!Object.hasOwn(PARTS, req.params.part)) throw new ErrorResponse('Unknown template', 404);
  // the project format has no syllabus form
  return req.params.part;
};

// @route GET /api/v1/faculty/academics/my-course-plans/:assignmentId/template/:part
export const downloadDocxTemplate = asyncHandler(async (req, res) => {
  const part = partOf(req);
  const assignment = await ownAssignment(req);
  const template = await templateOf(assignment);
  if (part === 'syllabus' && !template.syllabus) throw new ErrorResponse('This course plan format has no syllabus form', 404);
  const info = await summary(assignment);
  const name = `${info.subjectCode} ${SUBJECT_TYPE_LABELS[assignment.subject.type]} - ${PARTS[part]}.docx`.replace(/[^\w .()-]+/g, '_');
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'Content-Disposition': `attachment; filename="${name}"`,
  });
  res.send(await buildDocxTemplate(template, part, info));
});

const uploadedDocx = (req) => {
  const upload = req.files?.file;
  if (!upload || Array.isArray(upload) || path.extname(upload.name || '').toLowerCase() !== '.docx') {
    throw new ErrorResponse('Choose the filled Word (.docx) file', 400);
  }
  if (upload.size > 10 * 1024 * 1024) throw new ErrorResponse('The file must be smaller than 10 MB', 400);
  return upload.tempFilePath ? fs.readFileSync(upload.tempFilePath) : upload.data;
};

// Blank parts of the file keep what is saved; a pre-filled value left as it was does not count.
function mergeDetails(template, saved, values) {
  const merged = { ...saved };
  for (const field of template.details) {
    let value = values[field.key];
    const preset = field.default || field.defaults;
    if (preset && saved[field.key] !== undefined && JSON.stringify(cleanField(field, value)) === JSON.stringify(cleanField(field, preset))) continue;
    if (value === undefined) {
      if (preset && merged[field.key] === undefined) merged[field.key] = preset;
      continue;
    }
    if (field.kind === 'choices') value = { ...(saved[field.key] || {}), ...value };
    merged[field.key] = value;
  }
  return merged;
}

const lessonKey = (row) => `${Number(row.unit_number) || 1}|${Number(row.periods_required)}|${String(row.topic).toLowerCase().replace(/\s+/g, ' ').trim()}`;
const EXTRAS = ['unit_label', 'co_number', 'btl', 'delivery_mode', 'reference_book', 'tentative_date'];
const sameExtras = (row, values) => EXTRAS.every((k) => (k === 'tentative_date'
  ? String(row[k] ? new Date(row[k]).toISOString() : '').slice(0, 10) === String(values[k] ? values[k].toISOString() : '').slice(0, 10)
  : String(row[k] || '') === String(values[k] || '')));

/** The uploaded topics become the course plan. Taught topics are never changed or removed. */
async function replaceLessons(assignment, entries) {
  const rows = await CourseLessonPlan.findAll({ where: lessonWhere(assignment), order: [['sno', 'ASC']] });
  const taught = new Set();
  for (const row of rows) {
    const logged = models.PeriodTopicLog ? await models.PeriodTopicLog.count({ where: { lesson_plan_id: row.id } }) : 0;
    if (row.periods_taken > 0 || row.is_completed || logged) taught.add(row.id);
  }
  const free = [...rows];
  const plan = entries.map((values) => {
    const at = free.findIndex((row) => lessonKey(row) === lessonKey(values));
    return { values, row: at >= 0 ? free.splice(at, 1)[0] : null };
  });
  const kept = free.filter((row) => taught.has(row.id)).map((row) => ({ row }));
  const all = [...kept, ...plan];
  if (all.length > 127) throw new ErrorResponse(`A course plan can have at most 127 topics; this would make ${all.length}`, 400);

  const key = planKey(assignment);
  const approval = asDraft();
  await sequelize.transaction(async (transaction) => {
    for (const row of free.filter((r) => !taught.has(r.id))) {
      if (models.CourseLessonPlanNotification) {
        await models.CourseLessonPlanNotification.destroy({ where: { course_lesson_plan_id: row.id }, transaction });
      }
      await row.destroy({ transaction });
    }
    for (const [i, { row, values }] of all.entries()) {
      if (!row) {
        await CourseLessonPlan.create({
          ...values, ...lessonWhere(assignment), ...approval,
          academic_year: key.academicYear, semester: key.semester, sno: i + 1, periods_taken: 0, is_completed: false, created_by: assignment.faculty_id,
        }, { transaction });
      } else if (values && !taught.has(row.id) && !sameExtras(row, values)) {
        await row.update({ ...values, ...approval, sno: i + 1, updated_by: assignment.faculty_id }, { transaction });
      } else if (row.sno !== i + 1) {
        await row.update({ sno: i + 1 }, { transaction });
      }
    }
  });
  await renumber(assignment);
  return plan.length;
}

// @route POST /api/v1/faculty/academics/my-course-plans/:assignmentId/upload/:part
export const uploadDocx = asyncHandler(async (req, res) => {
  const part = partOf(req);
  const assignment = await ownAssignment(req);
  const template = await templateOf(assignment);
  if (part === 'syllabus' && !template.syllabus) throw new ErrorResponse('This course plan format has no syllabus form', 404);
  const buffer = uploadedDocx(req);
  const ready = part === 'details' ? null : await readyDocument(assignment);
  const { values, lessons, problems } = await readDocxTemplate(buffer, template, part);
  if (!Object.keys(values).length && !lessons.length && !problems.length) {
    throw new ErrorResponse('Nothing is filled in this file. Type your details inside the tables, save it and upload again.', 400);
  }
  if (problems.length) {
    const more = problems.length > 8 ? ` (and ${problems.length - 8} more)` : '';
    throw new ErrorResponse(`Nothing was saved. Correct these in the file: ${problems.slice(0, 8).join('; ')}${more}`, 400);
  }

  if (part === 'details') {
    const saved = (await documentOf(assignment))?.details || {};
    await storeDetails(assignment, template, mergeDetails(template, saved, values));
    return res.json({ success: true, data: { sections: Object.keys(values).length } });
  }

  const entries = lessons.map(lessonValues); // every row is checked before anything changes
  const topics = entries.length ? await replaceLessons(assignment, entries) : 0;
  const progress = { ...(ready.document.progress || {}) };
  for (const field of part === 'syllabus' ? template.syllabus : template.progress) {
    if (values[field.key] !== undefined) progress[field.key] = cleanField(field, values[field.key]);
  }
  if (Object.keys(values).length) await ready.document.update({ progress });
  res.json({ success: true, data: { topics, sections: Object.keys(values).length } });
});
