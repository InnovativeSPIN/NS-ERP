import ErrorResponse from '../../utils/errorResponse.js';
import { parseCsv } from '../../utils/csv.js';
import asyncHandler from '../../middleware/async.js';
import { models } from '../../models/index.js';
import path from 'path';
import fs from 'fs';
import { promises as fsPromises } from 'fs';
const { Student, Department, Class: ClassModel, Subject, StudentBio, CourseLessonPlan, Faculty } = models;

// The model hides inactive students from rosters and logins. The admins who manage
// student records must still reach them, or an inactive student can never be changed again.
const ADMIN_ROLES = ['superadmin', 'super-admin', 'executiveadmin', 'academicadmin'];
const AllStudents = () => Student.unscoped();

// A blank optional field is "no value": stored as '' it collides with the next blank one
// in a unique column. Returns what is already taken, in words, or null.
async function cleanUnique(body, selfId = 0) {
  for (const k of ['email', 'emisNo', 'admissionNo']) {
    if (typeof body[k] === 'string') body[k] = body[k].trim() || null;
  }
  // roll number is checked for new students only, so two who already share one can still be edited
  for (const [k, label] of [['studentId', 'register number'], ['email', 'email'], ['emisNo', 'EMIS number'], ...(selfId ? [] : [['rollNumber', 'roll number']])]) {
    if (!body[k]) continue;
    const other = await AllStudents().findOne({ where: { [k]: body[k], id: { [Op.ne]: selfId } } });
    if (!other) continue;
    const name = `${other.firstName} ${other.lastName}`.replace(/ \.$/, '');
    const hint = other.status === 'inactive' ? ' They are inactive: open "Inactive students" and set the status to active instead of adding them again.' : '';
    return `The ${label} ${body[k]} already belongs to ${name} (${other.studentId}).${hint}`;
  }
  return null;
}

// Helper function to ensure parentInfo has all required fields with defaults
const ensureCompleteParentInfo = (parentInfo) => {
  if (!parentInfo) return null;

  // Handle case where parentInfo might be a string from the database
  let data = parentInfo;
  if (typeof parentInfo === 'string') {
    try {
      data = JSON.parse(parentInfo);
    } catch (e) {
      console.error('Failed to parse parentInfo JSON string:', e);
      return null;
    }
  }

  const f = data.father || {};
  const m = data.mother || {};

  // Handle guardians - could be array or single object (legacy)
  let guardiansArray = [];
  if (Array.isArray(data.guardians)) {
    guardiansArray = data.guardians;
  } else if (data.guardian && typeof data.guardian === 'object') {
    // Legacy: single guardian object, convert to array
    guardiansArray = [data.guardian];
  }

  return {
    father: {
      name: f.name || '',
      phone: f.phone || '',
      email: f.email || '',
      occupation: f.occupation || '',
      qualification: f.qualification || '',
      // Handle both camelCase and lowercase as we've seen it both ways
      annualIncome: f.annualIncome || f.annualincome || '',
    },
    mother: {
      name: m.name || '',
      phone: m.phone || '',
      email: m.email || '',
      occupation: m.occupation || '',
      qualification: m.qualification || '',
      annualIncome: m.annualIncome || m.annualincome || '',
    },
    guardians: guardiansArray,
    siblings: data.siblings || [],
  };
};
import { Op, Sequelize } from 'sequelize';
import { passwordProblem, temporaryPassword } from '../../utils/passwordPolicy.js';
import { linkedRecords, describeLinks } from '../../utils/linkedRecords.js';
import { placeByYear } from '../../utils/firstYear.js';
import { pgDepartments } from '../../utils/pgDepartments.js';

// @desc      Get all students
// @route     GET /api/v1/students
// @access    Private
export const getAllStudents = asyncHandler(async (req, res, next) => {
  const page = parseInt(req.query.page, 10) || 1;
  const rawLimit = parseInt(req.query.limit, 10);
  let limit = 25;
  if (!isNaN(rawLimit)) {
    if (rawLimit > 0) {
      limit = rawLimit;
    } else {
      // treat 0 or negative as unlimited
      limit = null;
    }
  }
  const startIndex = (page - 1) * (limit || 0);

  let where = {};

  // Filter by department
  if (req.query.department) {
    const pg = (await pgDepartments()).byId.get(Number(req.query.department));
    if (pg) where.branch_department_id = pg.id;
    else where.departmentId = req.query.department;
  }

  // Filter by class
  if (req.query.class) {
    where.classId = req.query.class;
  }

  // Filter by semester
  if (req.query.semester) {
    where.semester = parseInt(req.query.semester);
  }

  // Filter by batch (academic year) – this takes precedence over studyYear
  if (req.query.batch) {
    where.batch = req.query.batch;
  }

  // support filtering by study year (1..4) from the database column
  if (!req.query.batch && req.query.studyYear) {
    where.year = req.query.studyYear;
  }

  // Filter by status
  if (req.query.status && req.query.status !== 'current') {
    where.status = req.query.status;
  }

  // Search by name, student ID, or email
  if (req.query.search) {
    where[Op.or] = [
      { firstName: { [Op.like]: `%${req.query.search}%` } },
      { lastName: { [Op.like]: `%${req.query.search}%` } },
      { studentId: { [Op.like]: `%${req.query.search}%` } },
      { email: { [Op.like]: `%${req.query.search}%` } },
      { rollNumber: { [Op.like]: `%${req.query.search}%` } }
    ];
  }

  const total = await Student.count({ where });
  let students;
  const findOpts = {
    where,
    attributes: { exclude: ['userId'] },
    include: [
      // department model stores short_name/full_name instead of name/code
      { model: Department, as: 'department', attributes: ['short_name', 'full_name'] },
      { model: ClassModel, as: 'class', attributes: ['name', 'section'] }
    ],
    order: [['studentId', 'ASC']]
  };
  if (limit !== null) {
    findOpts.offset = startIndex;
    findOpts.limit = limit;
  }

  students = await Student.findAll(findOpts);

  // convert to plain objects and add a "name" alias for department
  students = students.map((s) => {
    const obj = s.toJSON();
    if (obj.department) {
      obj.department.name = obj.department.short_name || obj.department.full_name;
    }
    return obj;
  });

  res.status(200).json({
    success: true,
    count: students.length,
    total,
    pagination: {
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    },
    data: students
  });
});

// @desc      Get list of academic years (distinct batches) from student profiles
// @route     GET /api/v1/students/academic-years
// @access    Private (department admin or higher)
export const getAcademicYears = asyncHandler(async (req, res, next) => {
  const records = await Student.findAll({
    attributes: [[Sequelize.fn('DISTINCT', Sequelize.col('batch')), 'batch']],
    where: {
      batch: { [Op.ne]: null }
    },
    order: [[Sequelize.col('batch'), 'DESC']]
  });
  const years = records.map(r => r.get('batch')).filter(y => y !== null);
  res.status(200).json({ success: true, data: years });
});

// @desc      Get single student
// @route     GET /api/v1/students/:id
// @access    Private
export const getStudent = asyncHandler(async (req, res, next) => {
  // fetch the student along with department and class; subjects association
  // was previously included but there is no defined relation, causing a
  // runtime error and resulting in 500 responses when viewing profiles.
  // for now we drop the subjects include; add a proper association later
  // if subject information is actually required.
  const { StudentBio } = models;

  if (req.user.role === 'student' && Number(req.params.id) !== Number(req.user.id)) {
    return next(new ErrorResponse('You can only view your own profile', 403));
  }

  console.log(`[GET_STUDENT] Attempting to find student with ID: "${req.params.id}"`);
  const visible = ADMIN_ROLES.includes(req.user.role) ? AllStudents() : Student;
  const student = await visible.findByPk(req.params.id, {
    attributes: { exclude: ['userId'] },
    include: [
      { model: Department, as: 'department', attributes: ['short_name', 'full_name'] },
      { model: ClassModel, as: 'class', attributes: ['name', 'room'] }
    ]
  });

  if (!student) {
    console.warn(`[GET_STUDENT] Student ID "${req.params.id}" NOT FOUND in database.`);
    return next(new ErrorResponse(`Student not found with id of ${req.params.id}`, 404));
  }

  const studentData = student.toJSON();

  // Fetch student bio data and merge it (if StudentBio model exists)
  try {
    if (StudentBio) {
      const studentBio = await StudentBio.findOne({ where: { studentId: student.id } });
      if (studentBio) {
        const bioData = studentBio.toJSON();
        // Ensure parentInfo has all required fields
        if (bioData.parentInfo) {
          bioData.parentInfo = ensureCompleteParentInfo(bioData.parentInfo);
        }
        studentData.bio = bioData;
        // Merge bio fields into main object for easier frontend access
        // IMPORTANT: exclude the bio table's own id/studentId/timestamps so they
        // do NOT overwrite the student's primary key (id) or timestamps.
        const { id: _bioId, studentId: _bioStudentId, createdAt: _bioCAt, updatedAt: _bioUAt, ...bioFields } = bioData;
        Object.assign(studentData, bioFields);
      }
    }
  } catch (err) {
    console.error('Error fetching StudentBio:', err);
    // Continue without bio data if error occurs
  }

  // normalize department name
  if (studentData.department) {
    const dept = studentData.department;
    dept.name = dept.short_name || dept.full_name;
  }

  res.status(200).json({
    success: true,
    data: studentData
  });
});

// @desc      Create student
// @route     POST /api/v1/students
// @access    Private/Admin
export const createStudent = asyncHandler(async (req, res, next) => {
  // Handle name splitting
  if (req.body.name && (!req.body.firstName || !req.body.lastName)) {
    const parts = req.body.name.trim().split(' ');
    req.body.firstName = parts[0];
    req.body.lastName = parts.slice(1).join(' ') || '.';
  }

  // Set default role_id if missing (3 is student)
  if (!req.body.role_id) {
    req.body.role_id = 3;
  }

  // A password typed by the admin must meet the rules; otherwise one is made and shown once
  const generated = req.body.password ? null : temporaryPassword();
  if (!generated) {
    const problem = passwordProblem(String(req.body.password));
    if (problem) return next(new ErrorResponse(problem.replace('The new password', 'The password'), 400));
  }
  req.body.password = generated || String(req.body.password);

  // Set default semester if missing
  if (!req.body.semester) {
    req.body.semester = 1;
  }

  // Set default gender if missing
  if (!req.body.gender) {
    req.body.gender = 'other';
  }

  // Generate student ID if not provided
  if (!req.body.studentId) {
    const department = await Department.findByPk(req.body.branch_department_id || req.body.department || req.body.departmentId);
    const departmentCode = department ? department.short_name || department.full_name : 'GEN';
    req.body.studentId = await Student.generateStudentId(req.body.batch, departmentCode);
  }

  // Ensure rollNumber is set (often same as studentId in this system)
  if (!req.body.rollNumber) {
    req.body.rollNumber = req.body.studentId;
  }

  // Normalize department and class fields
  // Handle department: only set departmentId from a plain numeric ID,
  // not from the full association object { short_name, full_name }.
  if (req.body.department != null) {
    const dept = req.body.department;
    if (typeof dept === 'number') {
      req.body.departmentId = dept;
    } else if (typeof dept === 'string' && !isNaN(parseInt(dept, 10))) {
      req.body.departmentId = parseInt(dept, 10);
    }
    delete req.body.department;
  }
  // Handle class: only set classId from a plain numeric ID,
  // not from the full association object { name, room }.
  if (req.body.class != null) {
    const cls = req.body.class;
    if (typeof cls === 'number') {
      req.body.classId = cls;
    } else if (typeof cls === 'string' && !isNaN(parseInt(cls, 10))) {
      req.body.classId = parseInt(cls, 10);
    }
    delete req.body.class;
  }
  // If classId is still an object (association leaked from frontend), extract id or null
  if (req.body.classId != null && typeof req.body.classId === 'object') {
    req.body.classId = req.body.classId.id ? parseInt(req.body.classId.id, 10) : null;
  }
  if (req.body.classId === '') req.body.classId = null;
  // If departmentId is an object, extract id
  if (req.body.departmentId != null && typeof req.body.departmentId === 'object') {
    req.body.departmentId = req.body.departmentId.id ? parseInt(req.body.departmentId.id, 10) : null;
  }

  const taken = await cleanUnique(req.body);
  if (taken) return next(new ErrorResponse(taken, 400));

  await placeByYear(req.body);
  const student = await Student.create(req.body);

  // Extract and create student bio if bio fields are provided
  const { StudentBio } = models;
  const bioFields = ['alternatePhone', 'linkedinUrl', 'dateOfBirth', 'bloodGroup', 'nationality', 'religion', 'category', 'aadharNo', 'motherTongue', 'residenceType', 'address', 'permanentAddress', 'parentInfo', 'references', 'previousEducation', 'scholarshipDetails', 'documents'];
  const bioData = { studentId: student.id };
  let hasBioData = false;

  bioFields.forEach(field => {
    if (field in req.body) {
      bioData[field] = req.body[field];
      hasBioData = true;
    }
  });

  if (hasBioData && StudentBio) {
    try {
      await StudentBio.create(bioData);
    } catch (err) {
      console.error('Error creating StudentBio:', err);
    }
  }

  // Fetch and merge bio data in response
  let responseData = student.toJSON();
  try {
    if (StudentBio) {
      const studentBio = await StudentBio.findOne({ where: { studentId: student.id } });
      if (studentBio) {
        const studentBioData = studentBio.toJSON();
        responseData.bio = studentBioData;
        Object.assign(responseData, studentBioData);
      }
    }
  } catch (err) {
    console.error('Error fetching StudentBio after create:', err);
  }

  delete responseData.password;
  res.set('Cache-Control', 'no-store');
  res.status(201).json({
    success: true,
    data: responseData,
    ...(generated ? { temporaryPassword: { email: student.email, password: generated } } : {})
  });
});

// @desc      Update student
// @route     PUT /api/v1/students/:id
// @access    Private/Admin
export const updateStudent = asyncHandler(async (req, res, next) => {
  let student = await AllStudents().findByPk(req.params.id, { attributes: { exclude: ['userId'] } });

  if (!student) {
    return next(new ErrorResponse(`Student not found with id of ${req.params.id}`, 404));
  }

  // `department` / `class` may be an id, or the joined object a list row carries; only ids are saved
  for (const [from, to] of [['department', 'departmentId'], ['class', 'classId']]) {
    const id = parseInt(req.body[from], 10);
    if (id) req.body[to] = id;
    delete req.body[from];
  }

  // Extract bio fields that belong to StudentBio table
  const bioFields = ['alternatePhone', 'linkedinUrl', 'dateOfBirth', 'bloodGroup', 'nationality', 'religion', 'category', 'aadharNo', 'motherTongue', 'residenceType', 'address', 'permanentAddress', 'parentInfo', 'references', 'previousEducation', 'scholarshipDetails', 'documents'];
  const bioData = {};
  const profileData = { ...req.body };

  bioFields.forEach(field => {
    if (field in profileData) {
      bioData[field] = profileData[field];
      delete profileData[field];
    }
  });

  // Remove computed/frontend-only fields that don't exist in Student model
  const invalidFields = ['id', 'userId', 'name', 'avatar', 'enrollmentYear', 'departmentName', 'academicYear', 'bio', 'department', 'class', 'createdAt', 'updatedAt'];
  invalidFields.forEach(field => delete profileData[field]);

  // Clean empty strings for optional unique/nullable fields
  const nullableFields = ['admissionNo', 'emisNo', 'year', 'admissionDate', 'admissionType', 'feeStatus'];
  nullableFields.forEach(field => {
    if (profileData[field] === '') {
      profileData[field] = null;
    }
  });

  // Update student profile
  try {
    const taken = await cleanUnique(profileData, student.id);
    if (taken) return next(new ErrorResponse(taken, 400));

    // a change of department, semester or branch can move a student into or out of S&H
    if (['departmentId', 'semester', 'branch_department_id'].some((k) => profileData[k] != null && Number(profileData[k]) !== Number(student[k]))) {
      await placeByYear(profileData, student.get({ plain: true }));
    }

    console.log('Updating student with data:', JSON.stringify(profileData, null, 2));
    await AllStudents().update(profileData, { where: { id: req.params.id } });
  } catch (err) {
    console.error('Error updating student profile:', err.message, 'Errors:', err.errors);
    return next(new ErrorResponse(`Failed to update student: ${err.message}`, 400));
  }

  // Update student bio if there are bio fields
  if (Object.keys(bioData).length > 0) {
    const { StudentBio } = models;
    try {
      if (StudentBio) {
        const studentBio = await StudentBio.findOne({ where: { studentId: req.params.id } });
        if (studentBio) {
          if (bioData.parentInfo) {
            bioData.parentInfo = ensureCompleteParentInfo(bioData.parentInfo);
          }
          await studentBio.update(bioData);
        } else {
          // Create new bio record if it doesn't exist
          if (bioData.parentInfo) {
            bioData.parentInfo = ensureCompleteParentInfo(bioData.parentInfo);
          }
          await StudentBio.create({ studentId: req.params.id, ...bioData });
        }
      }
    } catch (err) {
      console.error('Error updating StudentBio:', err.message);
      // Continue even if bio update fails - don't block the response
    }
  }

  // Fetch updated student with department and class info
  student = await AllStudents().findByPk(req.params.id, {
    attributes: { exclude: ['userId'] },
    include: [
      { model: Department, as: 'department', attributes: ['short_name', 'full_name'] },
      { model: ClassModel, as: 'class', attributes: ['name', 'room'] }
    ]
  });

  const studentData = student.toJSON();

  // Fetch and merge updated bio data
  try {
    const { StudentBio } = models;
    if (StudentBio) {
      const studentBio = await StudentBio.findOne({ where: { studentId: req.params.id } });
      if (studentBio) {
        const bioData = studentBio.toJSON();
        // Ensure parentInfo has all required fields
        if (bioData.parentInfo) {
          bioData.parentInfo = ensureCompleteParentInfo(bioData.parentInfo);
        }
        studentData.bio = bioData;
        // Merge bio fields into main object - exclude bio's own id/studentId/timestamps
        // so they do NOT overwrite the student's primary key (id).
        const { id: _bioId, studentId: _bioStudentId, createdAt: _bioCAt, updatedAt: _bioUAt, ...bioFields } = bioData;
        Object.assign(studentData, bioFields);
      }
    }
  } catch (err) {
    console.error('Error fetching StudentBio after update:', err);
  }

  // Normalize department name
  if (studentData.department) {
    const dept = studentData.department;
    dept.name = dept.short_name || dept.full_name;
  }

  res.status(200).json({
    success: true,
    data: studentData
  });
});

// @desc      Delete student
// @route     DELETE /api/v1/students/:id
// @access    Private/Admin
export const deleteStudent = asyncHandler(async (req, res, next) => {
  const student = await AllStudents().findByPk(req.params.id, { attributes: { exclude: ['userId'] } });

  if (!student) {
    return next(new ErrorResponse(`Student not found with id of ${req.params.id}`, 404));
  }

  const links = await linkedRecords('student', student.id);
  if (links.length) {
    return next(new ErrorResponse(`This student has records in the college (${describeLinks(links)}), so the account cannot be deleted. Set the status to inactive instead: it stops the sign-in and keeps the history.`, 409));
  }

  await Student.sequelize.transaction(async (transaction) => {
    await models.StudentSemesterHistory.destroy({ where: { studentId: student.id }, transaction });
    await student.destroy({ transaction });
  });

  res.status(200).json({
    success: true,
    data: {}
  });
});

// @desc      Get students by class
// @route     GET /api/v1/students/class/:classId
// @access    Private
export const getStudentsByClass = asyncHandler(async (req, res, next) => {
  const students = await Student.findAll({
    where: {
      classId: req.params.classId,
      status: 'active'
    },
    attributes: { exclude: ['userId'] },
    include: [{
      model: Department,
      as: 'department',
      attributes: ['short_name', 'full_name'],
      required: false  // Use LEFT JOIN
    }],
    order: [['rollNumber', 'ASC']]
  });

  res.status(200).json({
    success: true,
    count: students.length,
    data: students
  });
});

// @desc      Get students by department
// @route     GET /api/v1/students/department/:departmentId
// @access    Private
export const getStudentsByDepartment = asyncHandler(async (req, res, next) => {
  const students = await Student.findAll({
    where: {
      departmentId: req.params.departmentId,
      status: 'active'
    },
    attributes: { exclude: ['userId'] },
    include: [{ model: ClassModel, as: 'class', attributes: ['name'] }],
    order: [['semester', 'ASC'], ['rollNumber', 'ASC']]
  });

  res.status(200).json({
    success: true,
    count: students.length,
    data: students
  });
});

// @desc      Update student status
// @route     PUT /api/v1/students/:id/status
// @access    Private/Admin
export const updateStudentStatus = asyncHandler(async (req, res, next) => {
  if (!Student.getAttributes().status.values.includes(req.body.status)) {
    return next(new ErrorResponse('Choose a valid status', 400));
  }
  await AllStudents().update(
    { status: req.body.status },
    { where: { id: req.params.id } }
  );
  const student = await AllStudents().findByPk(req.params.id, { attributes: { exclude: ['userId'] } });

  if (!student) {
    return next(new ErrorResponse(`Student not found with id of ${req.params.id}`, 404));
  }



  res.status(200).json({
    success: true,
    data: student
  });
});

// @desc      Change student password
// @route     PUT /api/v1/students/:id/change-password
// @access    Private/Admin
export const changePassword = asyncHandler(async (req, res, next) => {
  const student = await AllStudents().findByPk(req.params.id);

  if (!student) {
    return next(new ErrorResponse(`Student not found with id of ${req.params.id}`, 404));
  }

  if (!req.body.password) {
    return next(new ErrorResponse('Please provide a new password', 400));
  }

  student.password = req.body.password;
  await student.save();

  res.status(200).json({
    success: true,
    message: 'Password changed successfully'
  });
});

// @desc      Get student profile (for logged in student)
// @route     GET /api/v1/students/me/profile
// @access    Private/Student
export const getMyProfile = asyncHandler(async (req, res, next) => {
  // also avoid joining subjects due to missing association
  const student = await Student.findOne({
    where: { id: req.user.id },
    attributes: { exclude: ['userId'] },
    include: [
      { model: Department, as: 'department', attributes: ['short_name', 'full_name'] },
      { model: ClassModel, as: 'class', attributes: ['name', 'section', 'room'] },
      {
        model: StudentBio,
        as: 'bio',
        attributes: ['id', 'studentId', 'alternatePhone', 'linkedinUrl', 'dateOfBirth', 'bloodGroup',
          'nationality', 'religion', 'category', 'aadharNo', 'motherTongue', 'residenceType',
          'address', 'permanentAddress', 'parentInfo', 'references', 'familyPhoto',
          'previousEducation', 'scholarshipDetails', 'documents', 'createdAt', 'updatedAt']
      }
    ]
  });

  if (!student) {
    return next(new ErrorResponse('Student profile not found', 404));
  }

  const studentData = student.toJSON();

  // Ensure address is properly parsed if it's a string
  if (studentData.bio && studentData.bio.address) {
    if (typeof studentData.bio.address === 'string') {
      try {
        studentData.bio.address = JSON.parse(studentData.bio.address);
      } catch (e) {
        console.error('[DEBUG-getMyProfile] Failed to parse address string:', e);
      }
    }
  }

  // Ensure parentInfo has all required fields if it exists
  if (studentData.bio && studentData.bio.parentInfo) {
    studentData.bio.parentInfo = ensureCompleteParentInfo(studentData.bio.parentInfo);
  }

  res.status(200).json({
    success: true,
    data: studentData
  });
});

// @desc      Update student profile details (for logged in student)
// @route     PUT /api/v1/students/me/profile
// @access    Private/Student
export const updateMyProfile = asyncHandler(async (req, res, next) => {
  const {
    email, phone, linkedinUrl, alternatePhone,
    address, city, district, state, pincode,
    nationality, religion, category, aadharNo,
    bloodGroup, motherTongue, residenceType,
    dateOfBirth, parentInfo, references, siblings
  } = req.body;

  const student = await Student.findOne({ where: { id: req.user.id } });

  if (!student) {
    return next(new ErrorResponse('Student profile not found', 404));
  }

  // Core fields a student may change. Department, class, semester, year and status stay with the college.
  const core = {};
  for (const k of ['studentId', 'rollNumber', 'firstName', 'lastName', 'gender', 'admissionNo', 'emisNo', 'admissionDate', 'admissionType', 'batch']) {
    if (req.body[k] === undefined) continue;
    core[k] = typeof req.body[k] === 'string' ? req.body[k].trim() : req.body[k];
  }
  if (email) core.email = email;
  if (phone) core.phone = phone;

  if (core.studentId === '' || core.studentId === null) return next(new ErrorResponse('Register number is required', 400));
  if (core.rollNumber === '' || core.rollNumber === null) return next(new ErrorResponse('Roll number is required', 400));
  if (core.firstName === '' || core.firstName === null) return next(new ErrorResponse('First name is required', 400));
  if (core.lastName === null) core.lastName = '';
  if (core.batch === '' || core.batch === null) return next(new ErrorResponse('Batch is required', 400));
  if (core.gender !== undefined) {
    core.gender = String(core.gender || '').toLowerCase();
    if (!['male', 'female', 'other'].includes(core.gender)) return next(new ErrorResponse('Gender must be male, female or other', 400));
  }
  if (core.admissionType !== undefined) {
    core.admissionType = String(core.admissionType || '').toLowerCase();
    if (!['regular', 'lateral', 'management'].includes(core.admissionType)) return next(new ErrorResponse('Admission type must be regular, lateral or management', 400));
  }
  if (core.admissionDate !== undefined) {
    core.admissionDate = core.admissionDate || null;
    if (core.admissionDate && isNaN(new Date(core.admissionDate))) return next(new ErrorResponse('Admission date is not a valid date', 400));
  }
  const taken = await cleanUnique(core, student.id);
  if (taken) return next(new ErrorResponse(taken, 400));

  student.set(core);
  // no hooks: the update hook moves a student to another class when batch changes, and a profile edit must not
  await student.save({ hooks: false });

  // Find or Create StudentBio
  let bio = await StudentBio.findOne({ where: { studentId: req.user.id } });
  if (!bio) {
    bio = await StudentBio.create({ studentId: req.user.id });
  }

  // Update Bio fields
  if (linkedinUrl !== undefined) bio.linkedinUrl = linkedinUrl;
  if (alternatePhone !== undefined) bio.alternatePhone = alternatePhone;
  if (nationality !== undefined) bio.nationality = nationality;
  if (religion !== undefined) bio.religion = religion;
  if (category !== undefined) bio.category = category;
  if (aadharNo !== undefined) bio.aadharNo = aadharNo;
  if (bloodGroup !== undefined) bio.bloodGroup = bloodGroup;
  if (motherTongue !== undefined) bio.motherTongue = motherTongue;
  if (residenceType !== undefined) bio.residenceType = residenceType;
  if (dateOfBirth !== undefined) bio.dateOfBirth = dateOfBirth;
  if (parentInfo !== undefined) {
    const cleanedParentInfo = ensureCompleteParentInfo(parentInfo);
    console.log('[PARENT INFO UPDATE] Received:', JSON.stringify(parentInfo));
    console.log('[PARENT INFO UPDATE] Processed:', JSON.stringify(cleanedParentInfo));
    bio.parentInfo = cleanedParentInfo;
  }
  if (references !== undefined) bio.references = references;
  if (siblings !== undefined) bio.siblings = siblings;

  // Manage address JSON - ensure it's an object, not a string
  let addrObj = bio.address;
  if (typeof addrObj === 'string') {
    try {
      addrObj = JSON.parse(addrObj);
    } catch (e) {
      addrObj = {};
    }
  }
  if (!addrObj || typeof addrObj !== 'object') {
    addrObj = {};
  }

  if (address !== undefined) addrObj.street = address;
  if (city !== undefined) addrObj.city = city;
  if (district !== undefined) addrObj.city = district; // Map district to city field for storage
  if (state !== undefined) addrObj.state = state;
  if (pincode !== undefined) addrObj.pincode = pincode;
  bio.address = addrObj;
  bio.changed('address', true); // Mark address field as changed for Sequelize to detect updates

  // Track changes but don't auto-approve if we want a formal approval flow later.
  // For now, we update it directly to ensure the "dynamic" promise is met.
  await bio.save();
  console.log('[PARENT INFO SAVED] Bio after save:', JSON.stringify(bio.toJSON(), null, 2));

  res.status(200).json({
    success: true,
    data: {
      student: student.toJSON ? student.toJSON() : student,
      bio: bio.toJSON ? bio.toJSON() : bio
    }
  });
});

// @desc      Get student statistics
// @route     GET /api/v1/students/stats
// @access    Private/Admin
export const getStudentStats = asyncHandler(async (req, res, next) => {
  const totalStudents = await Student.count();
  const activeStudents = await Student.count({ where: { status: 'active' } });
  // completed now replaces the old graduated status
  const completedStudents = await Student.count({ where: { status: 'completed' } });

  const countBy = (column, direction = 'ASC') => Student.findAll({
    where: { status: 'active' },
    attributes: [column, [Student.sequelize.fn('COUNT', Student.sequelize.col('id')), 'count']],
    group: [column],
    order: [[column, direction]],
    raw: true
  });
  const byDepartment = await countBy('departmentId');
  const bySemester = await countBy('semester');
  const byBatch = await countBy('batch', 'DESC');

  res.status(200).json({
    success: true,
    data: {
      totalStudents,
      activeStudents,
      completedStudents,
      byDepartment,
      bySemester,
      byBatch
    }
  });
});

// @desc      Upload student photo
// @route     POST /api/v1/students/photo
// @access    Private/Student
// @desc      Upload student photo (admin)
// @route     PUT /api/v1/students/:id/photo
// @access    Private/Admin
export const uploadStudentPhotoAdmin = asyncHandler(async (req, res, next) => {
  if (!req.file) {
    return next(new ErrorResponse('No file uploaded', 400));
  }

  const student = await AllStudents().findByPk(req.params.id);
  if (!student) {
    return next(new ErrorResponse(`Student not found with id of ${req.params.id}`, 404));
  }

  // Generate filename with student name and ID
  const studentNameFormatted = `${student.firstName}_${student.lastName}`.replace(/\s+/g, '_').toLowerCase();
  const ext = path.extname(req.file.originalname);
  const filename = `student_${student.id}_${studentNameFormatted}${ext}`;

  // Move file to permanent location with student name
  const uploadsDir = path.join(process.cwd(), 'public', 'uploads', 'photos');

  try {
    // Create the photos directory if it doesn't exist
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const filepath = path.join(uploadsDir, filename);

    // Read the uploaded file and write to new location
    await fsPromises.rename(req.file.path, filepath);

    const photoPath = `/uploads/photos/${filename}`;
    await AllStudents().update({ photo: photoPath }, { where: { id: req.params.id } });

    res.status(200).json({
      success: true,
      message: 'Photo uploaded successfully',
      data: {
        photo: photoPath
      }
    });
  } catch (err) {
    console.error('Error uploading photo:', err);
    next(new ErrorResponse(`Error uploading photo: ${err.message}`, 500));
  }
});

export const uploadStudentPhoto = asyncHandler(async (req, res, next) => {
  if (!req.file) {
    return next(new ErrorResponse('No file uploaded', 400));
  }

  const student = await Student.findOne({ where: { id: req.user.id } });
  if (!student) {
    return next(new ErrorResponse('Student not found', 404));
  }

  // Generate filename with student name and ID
  const studentNameFormatted = `${student.firstName}_${student.lastName}`.replace(/\s+/g, '_').toLowerCase();
  const ext = path.extname(req.file.originalname);
  const filename = `student_${student.id}_${studentNameFormatted}${ext}`;

  // Move file to permanent location with student name
  const uploadsDir = path.join(process.cwd(), 'public', 'uploads', 'photos', 'profile');

  try {
    // Create the directory if it doesn't exist
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const filepath = path.join(uploadsDir, filename);

    // Move the uploaded file to permanent location
    await fsPromises.rename(req.file.path, filepath);

    const photoPath = `/uploads/photos/profile/${filename}`;
    student.photo = photoPath;
    await student.save();

    res.status(200).json({
      success: true,
      message: 'Profile photo updated successfully',
      data: {
        photo: student.photo
      }
    });
  } catch (err) {
    console.error('Error uploading photo:', err);
    next(new ErrorResponse(`Error uploading photo: ${err.message}`, 500));
  }
});

// @desc      Upload family photo
// @route     PUT /api/v1/students/me/family-photo
// @access    Private/Student
export const uploadFamilyPhoto = asyncHandler(async (req, res, next) => {
  if (!req.file) {
    return next(new ErrorResponse('No family photo uploaded', 400));
  }

  const student = await Student.findOne({ where: { id: req.user.id } });
  if (!student) {
    return next(new ErrorResponse('Student not found', 404));
  }

  // Generate filename with student name and ID
  const studentNameFormatted = `${student.firstName}_${student.lastName}`.replace(/\s+/g, '_').toLowerCase();
  const ext = path.extname(req.file.originalname);
  const filename = `family_${student.id}_${studentNameFormatted}${ext}`;

  // Move file to permanent location with student name
  const uploadsDir = path.join(process.cwd(), 'public', 'uploads', 'photos', 'family');

  try {
    // Create the directory if it doesn't exist
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const filepath = path.join(uploadsDir, filename);

    // Move the uploaded file to permanent location
    await fsPromises.rename(req.file.path, filepath);

    const familyPhotoPath = `/uploads/photos/family/${filename}`;

    // Store in StudentBio if available, or create new bio record
    let bio = await StudentBio.findOne({ where: { studentId: student.id } });

    if (!bio) {
      bio = await StudentBio.create({
        studentId: student.id,
        familyPhoto: familyPhotoPath
      });
    } else {
      bio.familyPhoto = familyPhotoPath;
      await bio.save();
    }

    res.status(200).json({
      success: true,
      message: 'Family photo updated successfully',
      data: {
        familyPhoto: familyPhotoPath
      }
    });
  } catch (err) {
    console.error('Error uploading family photo:', err);
    next(new ErrorResponse(`Error uploading family photo: ${err.message}`, 500));
  }
});

// @desc      Upload reference photo
// @route     POST /api/v1/students/me/reference-photo
// @access    Private/Student
export const uploadReferencePhoto = asyncHandler(async (req, res, next) => {
  if (!req.file) {
    return next(new ErrorResponse('No reference photo uploaded', 400));
  }

  const student = await Student.findOne({ where: { id: req.user.id } });
  if (!student) {
    return next(new ErrorResponse('Student not found', 404));
  }

  const studentNameFormatted = `${student.firstName}_${student.lastName}`.replace(/\s+/g, '_').toLowerCase();
  const ext = path.extname(req.file.originalname);
  const timeStamp = Date.now();
  const filename = `reference_${student.id}_${studentNameFormatted}_${timeStamp}${ext}`;
  const uploadsDir = path.join(process.cwd(), 'public', 'uploads', 'photos', 'references');

  try {
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const filepath = path.join(uploadsDir, filename);
    await fsPromises.rename(req.file.path, filepath);
    const referencePhotoPath = `/uploads/photos/references/${filename}`;

    res.status(200).json({
      success: true,
      message: 'Reference photo uploaded successfully',
      data: { photo: referencePhotoPath }
    });
  } catch (err) {
    console.error('Error uploading reference photo:', err);
    next(new ErrorResponse(`Error uploading reference photo: ${err.message}`, 500));
  }
});

// @desc      Download student bulk upload template
// @route     GET /api/v1/students/bulk/template
// @access    Private/Admin
export const downloadBulkTemplate = asyncHandler(async (req, res, next) => {
  // Get departments for reference
  const departments = await Department.findAll({ attributes: ['id', 'short_name'] });

  // CSV headers with example data
  const headers = ['studentId', 'rollNumber', 'firstName', 'lastName', 'email', 'phone', 'gender', 'departmentId', 'batch', 'semester', 'year', 'admissionNo', 'emisNo', 'status', 'password'];

  // Create example row
  const exampleRow = [
    'STU001',
    'ROLL001',
    'John',
    'Doe',
    'john.doe@example.com',
    '9876543210',
    'male',
    '1',
    '2024-2028',
    '1',
    '1',
    'ADM001',
    'EMIS001',
    'active',
    ''
  ];

  // Create CSV content
  let csvContent = headers.join(',') + '\n';
  // a comment line, so an untouched template never saves a made-up student
  csvContent += '# Example row: ' + exampleRow.join(' , ') + '\n';

  // Add reference section as comments
  csvContent += '\n# Field Descriptions:\n';
  csvContent += '# studentId: Unique student identifier (required, must be unique)\n';
  csvContent += '# rollNumber: Roll number (required)\n';
  csvContent += '# firstName: Student first name (required)\n';
  csvContent += '# lastName: Student last name (required)\n';
  csvContent += '# email: Student email (optional, must be unique; the student can add it in their profile)\n';
  csvContent += '# phone: Student phone number (required, 10 digits)\n';
  csvContent += '# gender: male, female, or other (required)\n';
  csvContent += '# departmentId: Department ID (required) - Available IDs: ' + departments.map(d => `${d.id}(${d.short_name})`).join(', ') + '\n';
  csvContent += '# batch: Academic batch e.g., 2024-2028 (required)\n';
  csvContent += '# semester: Semester number 1-8 (required)\n';
  csvContent += '# year: Study year 1-4 (required)\n';
  csvContent += '# admissionNo: Admission number (optional)\n';
  csvContent += '# emisNo: EMIS number (optional)\n';
  csvContent += '# status: active, inactive, graduated, dropped, or suspended (default: active)\n';
  csvContent += '# password: optional; at least 4 characters and no commas. Leave blank to have one made for you\n';

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="student_bulk_upload_template.csv"');
  res.send(csvContent);
});

// @desc      Bulk upload students
// @route     POST /api/v1/students/bulk/upload
// @access    Private/Admin
export const bulkUploadStudents = asyncHandler(async (req, res, next) => {
  if (!req.file) {
    return next(new ErrorResponse('No file uploaded', 400));
  }

  try {
    // Parse CSV content (quoted cells may hold commas, as Excel writes them)
    const table = parseCsv(req.file.buffer.toString('utf8'))
      .map((cells, index) => ({ cells: cells.map((c) => c.trim()), line: index + 1 }))
      .filter(({ cells }) => cells.some(Boolean) && !cells[0].startsWith('#'));

    if (table.length < 2) {
      return next(new ErrorResponse('CSV must contain headers and at least one data row', 400));
    }
    // more than this takes longer than a web request is allowed to
    if (table.length > 501) return next(new ErrorResponse('Upload at most 500 students at a time', 400));

    // Extract headers
    const headers = table[0].cells;
    const requiredFields = ['studentId', 'rollNumber', 'firstName', 'lastName', 'phone', 'gender', 'departmentId', 'batch', 'semester', 'year'];

    // Validate headers
    const missingHeaders = requiredFields.filter(field => !headers.includes(field));
    if (missingHeaders.length > 0) {
      return next(new ErrorResponse(`Missing required headers: ${missingHeaders.join(', ')}`, 400));
    }

    // Parse data rows; if any row is wrong, nothing is saved
    const students = [];
    const errors = [];
    const rows = table.slice(1).map(({ cells, line }) => ({ line, row: Object.fromEntries(headers.map((h, i) => [h, cells[i] || null])) }));

    // ids that must belong to one person only: already saved, or repeated in this file
    const lower = (v) => String(v).toLowerCase();
    const unique = ['studentId', 'rollNumber', 'email', 'emisNo'];
    const taken = {};
    for (const key of unique) {
      const values = rows.map((r) => r.row[key]).filter(Boolean);
      const found = values.length ? await Student.findAll({ where: { [key]: values }, attributes: [key], raw: true }) : [];
      taken[key] = new Set(found.map((f) => lower(f[key])));
    }
    const emails = rows.map((r) => r.row.email).filter(Boolean);
    if (emails.length) {
      for (const Model of [models.Faculty, models.User]) {
        (await Model.findAll({ where: { email: emails }, attributes: ['email'], raw: true })).forEach((f) => taken.email.add(lower(f.email)));
      }
    }
    const departmentIds = new Set((await Department.findAll({ attributes: ['id'], raw: true })).map((d) => d.id));
    const seen = new Map();

    for (const { line, row } of rows) {
      const before = errors.length;
      row.gender = row.gender?.toLowerCase();
      row.status = row.status?.toLowerCase();

      // Basic validation
      if (!row.studentId) errors.push(`Row ${line}: studentId is required`);
      if (!row.rollNumber) errors.push(`Row ${line}: rollNumber is required`);
      if (!row.firstName) errors.push(`Row ${line}: firstName is required`);
      if (!row.lastName) errors.push(`Row ${line}: lastName is required`);
      row.email = row.email || null; // optional: the student adds it in their profile
      if (!row.phone || !/^\d{10}$/.test(row.phone)) errors.push(`Row ${line}: phone must be 10 digits`);
      if (!['male', 'female', 'other'].includes(row.gender)) errors.push(`Row ${line}: gender must be male, female, or other`);
      if (!departmentIds.has(Number(row.departmentId))) errors.push(`Row ${line}: departmentId ${row.departmentId || ''} is not a department. Use an id listed in the template`);
      if (!row.batch) errors.push(`Row ${line}: batch is required`);
      if (!row.semester || isNaN(row.semester)) errors.push(`Row ${line}: semester must be a number`);
      if (!row.year || isNaN(row.year)) errors.push(`Row ${line}: year must be a number`);

      const problem = row.password ? passwordProblem(row.password) : null;
      if (problem) errors.push(`Row ${line}: ${problem.replace('The new password', 'password')}`);

      for (const key of unique) {
        if (!row[key]) continue;
        const id = `${key}|${lower(row[key])}`;
        if (taken[key].has(lower(row[key]))) errors.push(`Row ${line}: ${key} ${row[key]} is already used`);
        else if (seen.has(id)) errors.push(`Row ${line}: ${key} ${row[key]} is also on row ${seen.get(id)}`);
        else seen.set(id, line);
      }

      if (errors.length === before) {
        // Set defaults
        row.role_id = 3; // student role
        row.generated = !row.password;
        row.password = row.password || temporaryPassword();
        row.status = row.status || 'active';
        row.departmentId = parseInt(row.departmentId);
        row.semester = parseInt(row.semester);
        row.year = String(row.year);

        students.push(row);
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Validation errors found',
        errors: errors.slice(0, 20) // Return first 20 errors
      });
    }

    if (students.length === 0) {
      return next(new ErrorResponse('No valid student records to upload', 400));
    }

    // Bulk create students
    const createdStudents = [];
    const createErrors = [];
    const temporaryPasswords = [];

    for (const { generated, ...studentData } of students) {
      try {
        const plain = studentData.password; // the model replaces it with the hash
        await placeByYear(studentData);
        const student = await Student.create(studentData);
        createdStudents.push(student.id);
        if (generated) temporaryPasswords.push({ email: student.email, password: plain });
      } catch (error) {
        createErrors.push(`Failed to create student ${studentData.studentId}: ${error.message}`);
      }
    }

    res.set('Cache-Control', 'no-store');
    res.status(201).json({
      success: true,
      message: `Created ${createdStudents.length} of ${students.length} students`,
      temporaryPasswords,
      data: {
        totalRequested: students.length,
        successfullyCreated: createdStudents.length,
        failed: createErrors.length,
        errors: createErrors.length > 0 ? createErrors.slice(0, 10) : undefined
      }
    });
  } catch (error) {
    console.error('Bulk upload error:', error);
    return next(new ErrorResponse(`Error processing file: ${error.message}`, 400));
  }
});

// @desc      Get student syllabus (approved course plans)
// @route     GET /api/v1/student/syllabus
// @access    Private/Student
export const getStudentSyllabus = asyncHandler(async (req, res, next) => {
  const studentId = req.user.id;
  const { semester: querySemester } = req.query;

  try {
    // Get student with their class info
    const student = await Student.findOne({
      where: { id: studentId },
      include: [
        {
          model: ClassModel,
          as: 'class',
          attributes: ['id', 'name', 'section', 'batch', 'semester']
        }
      ]
    });

    if (!student || !student.class) {
      return next(new ErrorResponse('Student or class information not found', 404));
    }

    // Determine which semester to fetch
    const semesterVal = querySemester ? parseInt(querySemester, 10) : student.class.semester || 6;

    // An earlier semester was taught to the class the student was in then (kept by promotion)
    const earlier = await models.StudentSemesterHistory.findOne({
      where: { studentId, fromSemester: semesterVal, undoneAt: null, fromClassId: { [Op.ne]: null } },
      order: [['id', 'DESC']], raw: true
    });
    const classIdForSemester = earlier?.fromClassId || student.class.id;

    // Get approved course plans for the student's class and semester
    const coursePlans = await CourseLessonPlan.findAll({
      where: {
        class_id: classIdForSemester,
        semester: semesterVal,
        approval_status: 'approved' // Only approved topics
      },
      include: [
        {
          model: Faculty,
          as: 'faculty',
          attributes: ['faculty_id', 'Name', 'faculty_college_code', 'email']
        },
        {
          model: Subject,
          as: 'subject',
          attributes: ['id', 'subject_name', 'subject_code']
        },
        {
          model: ClassModel,
          as: 'class',
          attributes: ['id', 'name', 'section']
        }
      ],
      order: [['subject_id', 'ASC'], ['sno', 'ASC']],
      raw: false
    });

    // Group topics by subject and faculty
    const groupedBySubject = {};

    coursePlans.forEach(plan => {
      const subjectId = plan.subject.id;

      if (!groupedBySubject[subjectId]) {
        groupedBySubject[subjectId] = {
          id: plan.id,
          subject: plan.subject,
          faculty: plan.faculty,
          class: plan.class,
          academic_year: plan.academic_year,
          semester: plan.semester,
          topics: []
        };
      }

      groupedBySubject[subjectId].topics.push({
        id: plan.id,
        sno: plan.sno,
        unit_number: plan.unit_number,
        unit_label: plan.unit_label,
        topic: plan.topic,
        co_number: plan.co_number,
        btl: plan.btl,
        delivery_mode: plan.delivery_mode,
        reference_book: plan.reference_book,
        periods_required: plan.periods_required,
        approval_status: plan.approval_status
      });
    });

    const syllabusData = Object.values(groupedBySubject);

    res.status(200).json({
      success: true,
      count: syllabusData.length,
      totalTopics: coursePlans.length,
      data: syllabusData
    });
  } catch (error) {
    console.error('[getStudentSyllabus] Error:', error);
    return next(new ErrorResponse(`Error fetching syllabus: ${error.message}`, 500));
  }
});
