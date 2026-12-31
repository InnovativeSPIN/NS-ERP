import { pgDepartments } from '../../utils/pgDepartments.js';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models } from '../../models/index.js';
const { Faculty, User, TimetableMaster } = models;
// additional models imported from models index
const { Department, Subject, Class: ClassModel } = models;
import { Op } from 'sequelize';
import xlsx from 'xlsx';
import { headerRows } from '../../utils/collegeHeader.js';
import { passwordProblem, temporaryPassword } from '../../utils/passwordPolicy.js';
import { linkedRecords, describeLinks } from '../../utils/linkedRecords.js';
import { relieveStaff } from '../../utils/staffChanges.js';

// The roles that may edit staff records (see the PUT route) are the ones that see ID numbers
const staffRecords = (req) => {
  const role = String(req.user.role).toLowerCase().replace(/-/g, '');
  return ['superadmin', 'executiveadmin', 'academicadmin'].includes(role) ? Faculty.unscoped() : Faculty;
};

// @desc      Get all faculty
// @route     GET /api/v1/faculty
// @access    Private
export const getAllFaculty = asyncHandler(async (req, res, next) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 1000;
  const startIndex = (page - 1) * limit;

  let where = {};

  // Filter by department (column is department_id in DB/model)
  if (req.query.department) {
    const pg = (await pgDepartments()).byId.get(Number(req.query.department));
    where.department_id = pg ? pg.parent_id : req.query.department;
  }

  // Filter by status
  if (req.query.status) {
    where.status = req.query.status;
  }

  // Teaching staff only: the others are listed under Support Staff
  if (req.query.teaching === '1') where.staff_type = 'teaching';

  // Filter by designation
  if (req.query.designation) {
    where.designation = req.query.designation;
  }

  // Search by full name or employee code or email
  if (req.query.search) {
    where[Op.or] = [
      { Name: { [Op.like]: `%${req.query.search}%` } },
      { faculty_college_code: { [Op.like]: `%${req.query.search}%` } },
      { email: { [Op.like]: `%${req.query.search}%` } }
    ];
  }

  const total = await Faculty.count({ where });
  const faculty = await staffRecords(req).findAll({
    where,
    attributes: { exclude: ['password'] },
    include: [
      {
        model: Department,
        as: 'department',
        attributes: ['short_name', 'full_name'],
        required: false  // Use LEFT JOIN instead of INNER JOIN
      }
    ],
    offset: startIndex,
    limit,
    order: [[{ model: Department, as: 'department' }, 'short_name', 'ASC'], ['Name', 'ASC']]
  });

  // transform to match frontend shape
  const facultyData = faculty.map((f) => {
    const obj = f.toJSON();
    // copy full name into firstName/lastName slots
    obj.firstName = obj.Name || '';
    obj.lastName = '';
    if (obj.department) {
      obj.department.name = obj.department.short_name || obj.department.full_name;
    }
    return obj;
  });

  // Disable caching for API responses
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');

  res.status(200).json({
    success: true,
    count: facultyData.length,
    total,
    pagination: {
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    },
    data: facultyData
  });
});

// @desc      Get single faculty
// @route     GET /api/v1/faculty/:id
// @access    Private
export const getFaculty = asyncHandler(async (req, res, next) => {
  let faculty = await staffRecords(req).findByPk(req.params.id, {
    attributes: { exclude: ['password'] },
    include: [
      {
        model: Department,
        as: 'department',
        attributes: ['short_name', 'full_name'],
        required: false  // Use LEFT JOIN
      },
      { model: ClassModel, as: 'assignedClasses' }
    ]
  });

  if (!faculty) {
    return next(new ErrorResponse(`Faculty not found with id of ${req.params.id}`, 404));
  }

  const obj = faculty.toJSON();
  obj.firstName = obj.Name || '';
  obj.lastName = '';
  if (obj.department) {
    obj.department.name = obj.department.short_name || obj.department.full_name;
  }

  res.status(200).json({
    success: true,
    data: obj
  });
});

// @desc      Create faculty
// @route     POST /api/v1/faculty
// @access    Private/Admin
export const createFaculty = asyncHandler(async (req, res, next) => {
  const generated = req.body.password ? null : temporaryPassword();
  if (!generated) {
    const problem = passwordProblem(String(req.body.password));
    if (problem) return next(new ErrorResponse(problem.replace('The new password', 'The password'), 400));
  }

  // Prepare fields for database
  const facultyData = {
    faculty_college_code: req.body.faculty_college_code || req.body.facultyCollegeCode,
    Name: req.body.Name || req.body.name || req.body.firstName,
    email: req.body.email,
    password: generated || String(req.body.password),
    phone_number: req.body.phone_number || req.body.phoneNumber,
    role_id: req.body.role_id || req.body.roleId || 5,  // Default to faculty role
    department_id: req.body.department_id || req.body.departmentId || req.body.department,
    designation: req.body.designation,
    educational_qualification: req.body.educational_qualification || req.body.educationalQualification,
    phd_status: req.body.phd_status || req.body.phdStatus || 'No',
    gender: req.body.gender,
    date_of_birth: req.body.date_of_birth || req.body.dateOfBirth,
    date_of_joining: req.body.date_of_joining || req.body.dateOfJoining,
    profile_image_url: req.body.profile_image_url || req.body.profileImageUrl,
    status: req.body.status || 'active',
    blood_group: req.body.blood_group || req.body.bloodGroup,
    aadhar_number: req.body.aadhar_number || req.body.aadharNumber,
    pan_number: req.body.pan_number || req.body.panNumber,
    perm_address: req.body.perm_address || req.body.permAddress,
    curr_address: req.body.curr_address || req.body.currAddress,
    linkedin_url: req.body.linkedin_url || req.body.linkedinUrl,
    is_timetable_incharge: req.body.is_timetable_incharge || req.body.isTimetableIncharge || false,
    is_placement_coordinator: req.body.is_placement_coordinator || req.body.isPlacementCoordinator || false
  };

  // Remove null/undefined/empty optional values
  Object.keys(facultyData).forEach(key => {
    if (facultyData[key] === null || facultyData[key] === undefined || facultyData[key] === '') {
      delete facultyData[key];
    }
  });

  if (facultyData.department_id !== undefined) {
    facultyData.department_id = parseInt(facultyData.department_id, 10) || null;
  }

  if (facultyData.faculty_college_code && await Faculty.findOne({ where: { faculty_college_code: facultyData.faculty_college_code } })) {
    return next(new ErrorResponse(`Staff code "${facultyData.faculty_college_code}" is already used`, 400));
  }

  try {
    const faculty = await Faculty.create(facultyData);
    await faculty.reload({
      include: [
        {
          model: Department,
          as: 'department',
          attributes: ['short_name', 'full_name'],
          required: false
        }
      ]
    });
    console.log('[DEBUG] Faculty created successfully:', faculty.faculty_college_code);

    const data = faculty.toJSON();
    delete data.password;
    res.set('Cache-Control', 'no-store');
    res.status(201).json({
      success: true,
      message: 'Faculty created successfully',
      data,
      ...(generated ? { temporaryPassword: { email: faculty.email, password: generated } } : {})
    });
  } catch (error) {
    console.error('[ERROR] Faculty creation failed:', error.message);
    console.error('[ERROR] Stack:', error.stack);
    if (error.name === 'SequelizeUniqueConstraintError') return next(error); // says which value is taken
    return next(new ErrorResponse(`Failed to create faculty: ${error.message}`, 400));
  }
});

// @desc      Update faculty
// @route     PUT /api/v1/faculty/:id
// @access    Private/Admin
export const updateFaculty = asyncHandler(async (req, res, next) => {
  console.log('[DEBUG] updateFaculty - faculty ID:', req.params.id, 'body:', req.body);

  let faculty = await Faculty.unscoped().findByPk(req.params.id);

  if (!faculty) {
    return next(new ErrorResponse(`Faculty not found with id of ${req.params.id}`, 404));
  }

  // Prepare fields for update (only update provided fields)
  const updateData = {};
  const fieldMap = {
    // Database field: request field options
    'faculty_college_code': ['faculty_college_code', 'facultyCollegeCode'],
    'Name': ['Name', 'name', 'firstName'],
    'email': ['email'],
    'password': ['password'],
    'phone_number': ['phone_number', 'phoneNumber'],
    'role_id': ['role_id', 'roleId'],
    'department_id': ['department_id', 'departmentId', 'department'],
    'designation': ['designation'],
    'educational_qualification': ['educational_qualification', 'educationalQualification'],
    'phd_status': ['phd_status', 'phdStatus'],
    'gender': ['gender'],
    'date_of_birth': ['date_of_birth', 'dateOfBirth'],
    'date_of_joining': ['date_of_joining', 'dateOfJoining'],
    'profile_image_url': ['profile_image_url', 'profileImageUrl'],
    'status': ['status'],
    'blood_group': ['blood_group', 'bloodGroup'],
    'aadhar_number': ['aadhar_number', 'aadharNumber'],
    'pan_number': ['pan_number', 'panNumber'],
    'perm_address': ['perm_address', 'permAddress'],
    'curr_address': ['curr_address', 'currAddress'],
    'linkedin_url': ['linkedin_url', 'linkedinUrl'],
    'is_timetable_incharge': ['is_timetable_incharge', 'isTimetableIncharge'],
    'is_placement_coordinator': ['is_placement_coordinator', 'isPlacementCoordinator']
  };

  // Map request fields to database fields
  Object.entries(fieldMap).forEach(([dbField, requestFields]) => {
    for (let requestField of requestFields) {
      if (req.body[requestField] !== undefined && req.body[requestField] !== null) {
        updateData[dbField] = req.body[requestField];
        break;  // Only use the first match
      }
    }
  });

  ['date_of_birth', 'date_of_joining', 'gender', 'phd_status', 'blood_group', 'status'].forEach((k) => {
    if (updateData[k] === '') delete updateData[k];
  });
  if (updateData.department_id === '') {
    updateData.department_id = null;
  } else if (updateData.department_id !== undefined) {
    updateData.department_id = parseInt(updateData.department_id, 10) || updateData.department_id;
  }

  console.log('[DEBUG] Updating faculty with data:', updateData);

  try {
    // Update the faculty instance directly
    await faculty.update(updateData);

    // Reload with department association
    await faculty.reload({
      include: [
        {
          model: Department,
          as: 'department',
          attributes: ['short_name', 'full_name'],
          required: false
        }
      ]
    });

    console.log('[DEBUG] Faculty updated successfully:', faculty.faculty_college_code);

    res.status(200).json({
      success: true,
      message: 'Faculty updated successfully',
      data: faculty
    });
  } catch (error) {
    console.error('[ERROR] Faculty update failed:', error.message);
    console.error('[ERROR] Stack:', error.stack);
    return next(new ErrorResponse(`Failed to update faculty: ${error.message}`, 400));
  }
});

// @desc      Delete faculty
// @route     DELETE /api/v1/faculty/:id
// @access    Private/Admin
export const deleteFaculty = asyncHandler(async (req, res, next) => {
  const faculty = await Faculty.findByPk(req.params.id);

  if (!faculty) {
    return next(new ErrorResponse(`Faculty not found with id of ${req.params.id}`, 404));
  }

  const links = await linkedRecords('faculty', faculty.faculty_id);
  if (links.length) {
    return next(new ErrorResponse(`${faculty.Name} has records in the college (${describeLinks(links)}), so the account cannot be deleted. Use "Relieve" instead: it stops the sign-in and keeps the history.`, 409));
  }

  await faculty.destroy();

  res.status(200).json({
    success: true,
    data: {}
  });
});

// @desc      Relieve a staff member, optionally handing their work to a colleague
// @route     POST /api/v1/faculty/:id/relieve   body: { handover_to }
export const relieveFaculty = asyncHandler(async (req, res) => {
  const result = await relieveStaff(req.params.id, req.body.handover_to || null);
  res.status(200).json({ success: true, data: result });
});

// @desc      Give a staff member a new one-time password
// @route     POST /api/v1/faculty/:id/reset-password
export const resetFacultyPassword = asyncHandler(async (req, res, next) => {
  const faculty = await Faculty.findByPk(req.params.id);
  if (!faculty) {
    return next(new ErrorResponse(`Faculty not found with id of ${req.params.id}`, 404));
  }
  const password = temporaryPassword();
  await faculty.update({ password });
  res.set('Cache-Control', 'no-store');
  res.status(200).json({ success: true, temporaryPassword: { email: faculty.email, password } });
});

// @desc      Set a staff member's password to one the Super Admin chooses
// @route     PUT /api/v1/faculty/:id/change-password
export const changeFacultyPassword = asyncHandler(async (req, res, next) => {
  const faculty = await Faculty.findByPk(req.params.id);
  if (!faculty) {
    return next(new ErrorResponse(`Faculty not found with id of ${req.params.id}`, 404));
  }
  await faculty.update({ password: req.body.password });
  res.status(200).json({ success: true, message: 'Password changed successfully' });
});

// @desc      Get faculty by department
// @route     GET /api/v1/faculty/department/:departmentId
// @access    Private
export const getFacultyByDepartment = asyncHandler(async (req, res, next) => {
  const faculty = await Faculty.findAll({
    where: {
      departmentId: req.params.departmentId,
      status: 'active'
    },
    include: [
      {
        model: Department,
        as: 'department',
        attributes: ['short_name', 'full_name'],
        required: false  // Use LEFT JOIN
      }
    ]
  });

  const facultyData = faculty.map((f) => {
    const obj = f.toJSON();
    obj.firstName = obj.Name || '';
    obj.lastName = '';
    if (obj.department) {
      obj.department.name = obj.department.short_name || obj.department.full_name;
    }
    return obj;
  });

  res.status(200).json({
    success: true,
    count: facultyData.length,
    data: facultyData
  });
});

// @desc      Assign subjects to faculty
// @route     PUT /api/v1/faculty/:id/subjects
// @access    Private/Admin
export const assignSubjects = asyncHandler(async (req, res, next) => {
  const faculty = await Faculty.findByPk(req.params.id);

  if (faculty) {
    await faculty.setSubjects(req.body.subjects || []);
  }

  const updatedFaculty = await Faculty.findByPk(req.params.id, {
    include: [{ model: Subject, as: 'subjects', attributes: ['name', 'code'] }]
  });

  if (!updatedFaculty) {
    return next(new ErrorResponse(`Faculty not found with id of ${req.params.id}`, 404));
  }

  res.status(200).json({
    success: true,
    data: updatedFaculty
  });
});

// @desc      Assign classes to faculty
// @route     PUT /api/v1/faculty/:id/classes
// @access    Private/Admin
export const assignClasses = asyncHandler(async (req, res, next) => {
  const faculty = await Faculty.findByPk(req.params.id);

  if (faculty) {
    await faculty.setAssignedClasses(req.body.classes || []);
  }

  const updatedFaculty = await Faculty.findByPk(req.params.id, {
    include: [{ model: ClassModel, as: 'assignedClasses' }]
  });

  if (!updatedFaculty) {
    return next(new ErrorResponse(`Faculty not found with id of ${req.params.id}`, 404));
  }

  res.status(200).json({
    success: true,
    data: updatedFaculty
  });
});

// @desc      Update faculty status
// @route     PUT /api/v1/faculty/:id/status
// @access    Private/Admin
export const updateFacultyStatus = asyncHandler(async (req, res, next) => {
  const faculty = await Faculty.findByPk(req.params.id);

  if (!faculty) {
    return next(new ErrorResponse(`Faculty not found with id of ${req.params.id}`, 404));
  }
  if (!['active', 'on_leave', 'retired'].includes(req.body.status)) {
    return next(new ErrorResponse('Status must be active, on_leave or retired', 400));
  }
  await faculty.update({ status: req.body.status });

  res.status(200).json({
    success: true,
    data: faculty
  });
});

// @desc      Bulk upload faculty records from Excel/CSV file
// @route     POST /api/v1/faculty/upload
// @access    Private/Admin
export const uploadFaculty = asyncHandler(async (req, res, next) => {
  // using express-fileupload middleware
  if (!req.files || !req.files.file) {
    return next(new ErrorResponse('No file uploaded', 400));
  }
  const file = req.files.file;

  // parse workbook (works for XLSX, XLS, CSV)
  let workbook;
  try {
    workbook = xlsx.read(file.data, { type: 'buffer' });
  } catch (err) {
    return next(new ErrorResponse('Unable to parse spreadsheet file', 400));
  }

  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = xlsx.utils.sheet_to_json(sheet, { defval: '' });

  const created = [];
  const errors = [];
  const temporaryPasswords = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    try {
      // basic required fields
      if (!row.Name || !row.faculty_college_code || !row.email) {
        throw new Error('Missing required Name, faculty_college_code or email');
      }

      const payload = {};
      // copy over any field present in row that matches model column names
      const allowed = [
        'faculty_college_code',
        'AICTE_ID',
        'Anna_University_ID',
        'Name',
        'email',
        'phone_number',
        'designation',
        'gender',
        'date_of_birth',
        'date_of_joining',
        'blood_group',
        'aadhar_number',
        'pan_number',
        'perm_address',
        'curr_address',
        'linkedin_url',
        'role_id'
      ];

      allowed.forEach((key) => {
        if (row[key] !== undefined && row[key] !== '') {
          payload[key] = row[key];
        }
      });

      // department handling: accept department_id or department name/code
      if (row.department_id && row.department_id !== '') {
        payload.department_id = row.department_id;
      } else if (row.department && row.department !== '') {
        // try to lookup department by short_name or full_name
        const dept = await Department.findOne({
          where: {
            [Op.or]: [
              { short_name: row.department },
              { full_name: row.department }
            ]
          }
        });
        if (dept) {
          payload.department_id = dept.id;
        }
      }

      // convert dates if necessary
      if (payload.date_of_birth) {
        payload.date_of_birth = new Date(payload.date_of_birth);
      }
      if (payload.date_of_joining) {
        payload.date_of_joining = new Date(payload.date_of_joining);
      }

      // set default password if missing
      const given = String(row.password ?? '').trim();
      const problem = given ? passwordProblem(given) : null;
      if (problem) throw new Error(problem.replace('The new password', 'password'));
      const plain = given || temporaryPassword();
      payload.password = plain;
      // if role isn't supplied default to 5 (regular faculty)
      if (!payload.role_id) {
        payload.role_id = 5;
      }

      if (await Faculty.findOne({ where: { faculty_college_code: payload.faculty_college_code } })) {
        throw new Error(`Staff code "${payload.faculty_college_code}" is already used`);
      }
      if (await Faculty.findOne({ where: { email: payload.email } })) throw new Error(`Email "${payload.email}" is already used`);

      const faculty = await Faculty.create(payload);
      created.push(faculty);
      if (!given) temporaryPasswords.push({ email: faculty.email, password: plain });
    } catch (err) {
      errors.push({ row: i + 2, error: err.message });
    }
  }

  res.set('Cache-Control', 'no-store');
  res.status(200).json({ success: true, count: created.length, errors, temporaryPasswords });
});

// @desc      Get faculty profile (for logged in faculty)
// @route     GET /api/v1/faculty/me/profile
// @access    Private/Faculty
export const getMyProfile = asyncHandler(async (req, res, next) => {
  if (!req.user) {
    return next(new ErrorResponse('Not authorized to access this route', 401));
  }
  // req.user is already the faculty instance loaded by protect middleware
  res.status(200).json({
    success: true,
    data: req.user
  });
});
// @desc      Update faculty profile (for logged in faculty)
// @route     PUT /api/v1/faculty/update-profile
// @access    Private/Faculty
export const updateFacultyProfile = asyncHandler(async (req, res, next) => {
  if (!req.user) {
    console.error('[UPDATE PROFILE] No user found in request');
    return next(new ErrorResponse('Not authorized to access this route', 401));
  }

  // Only allow updating specific fields
  const allowedFields = [
    'email',
    'phone',
    'phone_number',
    'linkedin_url',
    'phd_status',
    'thesis_title',
    'register_no',
    'guide_name',
    'address',
    'curr_address',
    'perm_address',
    'aicteId',
    'AICTE_ID',
    'coeId',
    'Anna_University_ID',
    'orcidId',
    'orcid_id',
    'dob',
    'dateOfBirth',
    'date_of_birth',
    'joiningDate',
    'dateOfJoining',
    'date_of_joining',
    'bloodGroup',
    'blood_group',
    'aadharNumber',
    'aadhar_number',
    'panNumber',
    'pan_number'
  ];
  const fieldsToUpdate = {};

  allowedFields.forEach(field => {
    if (req.body[field] !== undefined && req.body[field] !== null) {
      fieldsToUpdate[field] = req.body[field];
    }
  });

  if (Object.keys(fieldsToUpdate).length === 0) {
    return next(new ErrorResponse('No valid fields provided to update', 400));
  }

  // Map frontend field names to database/model field names
  const facultyUpdateFields = {};

  // Basic Info
  if (fieldsToUpdate.email) facultyUpdateFields.email = fieldsToUpdate.email;
  if (fieldsToUpdate.phone || fieldsToUpdate.phone_number) {
    facultyUpdateFields.phone_number = fieldsToUpdate.phone || fieldsToUpdate.phone_number;
  }
  if (fieldsToUpdate.linkedin_url !== undefined) facultyUpdateFields.linkedin_url = fieldsToUpdate.linkedin_url;

  // PhD status
  if (fieldsToUpdate.phd_status) facultyUpdateFields.phd_status = fieldsToUpdate.phd_status;

  // Addresses
  if (fieldsToUpdate.address || fieldsToUpdate.curr_address) {
    facultyUpdateFields.curr_address = fieldsToUpdate.address || fieldsToUpdate.curr_address;
  }
  if (fieldsToUpdate.perm_address) facultyUpdateFields.perm_address = fieldsToUpdate.perm_address;

  // IDs - Store as strings (can handle large numbers and special formats)
  if ((fieldsToUpdate.aicteId ?? fieldsToUpdate.AICTE_ID) !== undefined) {
    const aicteVal = fieldsToUpdate.aicteId ?? fieldsToUpdate.AICTE_ID;
    facultyUpdateFields.AICTE_ID = aicteVal ? String(aicteVal).trim() : null;
  }
  if ((fieldsToUpdate.coeId ?? fieldsToUpdate.Anna_University_ID) !== undefined) {
    const coeVal = fieldsToUpdate.coeId ?? fieldsToUpdate.Anna_University_ID;
    facultyUpdateFields.Anna_University_ID = coeVal ? String(coeVal).trim() : null;
  }
  if (fieldsToUpdate.aadharNumber || fieldsToUpdate.aadhar_number) {
    facultyUpdateFields.aadhar_number = fieldsToUpdate.aadharNumber || fieldsToUpdate.aadhar_number;
  }
  if (fieldsToUpdate.panNumber || fieldsToUpdate.pan_number) {
    facultyUpdateFields.pan_number = fieldsToUpdate.panNumber || fieldsToUpdate.pan_number;
  }

  // Dates
  if (fieldsToUpdate.dob || fieldsToUpdate.dateOfBirth || fieldsToUpdate.date_of_birth) {
    facultyUpdateFields.date_of_birth = fieldsToUpdate.dob || fieldsToUpdate.dateOfBirth || fieldsToUpdate.date_of_birth;
  }
  if (fieldsToUpdate.joiningDate || fieldsToUpdate.dateOfJoining || fieldsToUpdate.date_of_joining) {
    facultyUpdateFields.date_of_joining = fieldsToUpdate.joiningDate || fieldsToUpdate.dateOfJoining || fieldsToUpdate.date_of_joining;
  }

  // Other
  if (fieldsToUpdate.bloodGroup || fieldsToUpdate.blood_group) {
    facultyUpdateFields.blood_group = fieldsToUpdate.bloodGroup || fieldsToUpdate.blood_group;
  }

  // Update Faculty table
  try {
    let faculty = null;
    const targetFacultyId = req.user.faculty_id || req.user.facultyId;
    if (targetFacultyId) {
      faculty = await Faculty.findByPk(targetFacultyId);
    }
    if (!faculty && req.user.email) {
      faculty = await Faculty.findOne({ where: { email: req.user.email } });
    }
    if (!faculty && req.user.email) {
      faculty = await Faculty.create({
        Name: req.user.name || req.user.Name || 'Faculty Member',
        email: req.user.email,
        role_id: req.user.role_id || 5,
        password: req.user.password || '$2a$10$7v59r2R3z4XWqY/r92k6eOaQG6B2d0D.uG0wK2X.y9h5G.9a.9.9',
        faculty_college_code: req.user.faculty_college_code || `FAC_${Date.now()}`
      });
    }

    if (!faculty) {
      return next(new ErrorResponse('Faculty profile not found', 404));
    }

    if (Object.keys(facultyUpdateFields).length > 0) {
      await faculty.update(facultyUpdateFields);
    }

    // Fetch updated faculty record
    // If phd-related fields were provided, upsert into faculty_phd table to keep details in sync
    if (fieldsToUpdate.phd_status !== undefined || fieldsToUpdate.orcid_id || fieldsToUpdate.thesis_title || fieldsToUpdate.register_no || fieldsToUpdate.guide_name) {
      try {
        const facultyId = faculty.faculty_id;
        const PhdModel = models.FacultyPhd;
        const existing = await PhdModel.findOne({ where: { faculty_id: facultyId } });
        const phdPayload = {
          faculty_id: facultyId,
          status: fieldsToUpdate.phd_status ?? null,
          orcid_id: fieldsToUpdate.orcid_id ?? null,
          thesis_title: fieldsToUpdate.thesis_title ?? null,
          register_no: fieldsToUpdate.register_no ?? null,
          guide_name: fieldsToUpdate.guide_name ?? null
        };
        if (existing) {
          await existing.update(phdPayload);
        } else {
          // create only if there is some meaningful data or status indicates pursuit/yes
          const shouldCreate = phdPayload.status || phdPayload.orcid_id || phdPayload.thesis_title || phdPayload.register_no || phdPayload.guide_name;
          if (shouldCreate) {
            await PhdModel.create(phdPayload);
          }
        }
      } catch (e) {
        console.warn('[UPDATE PROFILE] failed to upsert faculty_phd', e);
      }
    }

    const updatedFaculty = await Faculty.unscoped().findByPk(faculty.faculty_id, {
      attributes: { exclude: ['password'] },
      include: [
        {
          model: Department,
          as: 'department',
          attributes: ['short_name', 'full_name'],
          required: false  // Use LEFT JOIN
        }
      ]
    });

    // Serialize safely to plain object
    const response = {
      success: true,
      data: updatedFaculty ? updatedFaculty.toJSON ? updatedFaculty.toJSON() : updatedFaculty : null
    };

    res.status(200).json(response);
  } catch (error) {
    console.error('[UPDATE PROFILE ERROR]', {
      message: error.message,
      stack: error.stack,
      facultyId: req.user.faculty_id,
      fieldsToUpdate: Object.keys(facultyUpdateFields)
    });
    // Always return valid JSON on error
    return res.status(500).json({
      success: false,
      message: 'Failed to update profile: ' + (error.message || 'Unknown error'),
      error: {
        type: error.name || 'Error',
        details: error.message || 'No details available'
      }
    });
  }
});

// @desc      Get faculty's timetable
// @route     GET /api/v1/faculty/my-timetable
// @access    Private (Faculty)
export const getMyTimetable = asyncHandler(async (req, res, next) => {
  try {
    const { TimetableSimple } = models;
    const facultyId = req.user.faculty_id;

    if (!facultyId) {
      return next(new ErrorResponse('Faculty ID not found', 400));
    }

    // Get faculty college code to match timetable records
    const faculty = await Faculty.findByPk(facultyId, {
      attributes: ['faculty_college_code', 'Name']
    });

    if (!faculty) {
      return next(new ErrorResponse('Faculty not found', 404));
    }

    // Fetch timetable records for this faculty
    const timetableRecords = await TimetableSimple.findAll({
      where: {
        facultyId: faculty.faculty_college_code
      },
      attributes: ['day', 'hour', 'subject', 'section', 'academicYear', 'year', 'department'],
      order: [['day', 'ASC'], ['hour', 'ASC']]
    });

    // Format response
    const timetable = timetableRecords.map(record => ({
      day_of_week: record.day,
      period_number: record.hour,
      subject: {
        subject_name: record.subject
      },
      class: {
        name: record.section || 'N/A'
      },
      room_number: 'TBD',
      period_type: 'lecture',
      academic_year: record.academicYear,
      year: record.year
    }));

    res.status(200).json({
      success: true,
      data: timetable
    });
  } catch (error) {
    console.error('[GET TIMETABLE ERROR]', error);
    return next(new ErrorResponse('Failed to fetch timetable', 500));
  }
});
// @desc      Upload faculty profile photo
// @route     POST /api/v1/faculty/upload-photo
// @access    Private/Faculty
export const uploadProfilePhoto = asyncHandler(async (req, res, next) => {
  try {
    if (!req.file) {
      return next(new ErrorResponse('No file uploaded', 400));
    }

    if (!req.user || !req.user.faculty_id) {
      return next(new ErrorResponse('Not authorized', 401));
    }

    const faculty = await Faculty.findByPk(req.user.faculty_id);
    if (!faculty) {
      return next(new ErrorResponse('Faculty not found', 404));
    }

    // Store relative path for easy access
    const photoPath = `/uploads/${req.file.filename}`;
    faculty.profile_image_url = photoPath;
    await faculty.save();

    res.status(200).json({
      success: true,
      message: 'Photo uploaded successfully',
      data: {
        photoUrl: photoPath,
        filename: req.file.filename
      }
    });
  } catch (error) {
    console.error('[UPLOAD PHOTO] Error:', error);
    // Clean up uploaded file on error
    if (req.file && req.file.path) {
      const fs = require('fs');
      fs.unlink(req.file.path, (err) => {
        if (err) console.error('Failed to delete file:', err);
      });
    }
    return next(new ErrorResponse('Failed to upload photo', 500));
  }
});

// @desc      Get faculty profile photo
// @route     GET /api/v1/faculty/:id/photo
// @access    Public
export const getFacultyPhoto = asyncHandler(async (req, res, next) => {
  try {
    const faculty = await Faculty.findByPk(req.params.id, {
      attributes: ['faculty_id', 'Name', 'profile_image_url']
    });

    if (!faculty || !faculty.profile_image_url) {
      return next(new ErrorResponse('Photo not found', 404));
    }

    res.status(200).json({
      success: true,
      data: {
        faculty_id: faculty.faculty_id,
        name: faculty.Name,
        photoUrl: faculty.profile_image_url
      }
    });
  } catch (error) {
    console.error('[GET PHOTO] Error:', error);
    return next(new ErrorResponse('Failed to fetch photo', 500));
  }
});

/** The open classes a faculty member is class in-charge or assistant in-charge of. */
const inchargeClassIds = async (facultyId) => {
  const id = Number(facultyId);
  if (!id) return [];
  const [assigned, timetables] = await Promise.all([
    models.ClassIncharge.findAll({ where: { faculty_id: id, status: 'active' }, attributes: ['class_id'], raw: true }),
    TimetableMaster.findAll({ where: { status: 'active', [Op.or]: [{ class_coordinator_id: id }, { asst_coordinator_id: id }] }, attributes: ['class_id'], raw: true }),
  ]);
  const ids = [...new Set([...assigned, ...timetables].map((r) => r.class_id).filter(Boolean))];
  if (!ids.length) return [];
  return (await ClassModel.findAll({ where: { id: ids, status: 'active' }, attributes: ['id'], raw: true })).map((c) => c.id);
};

// JSON columns (address, parents) as one readable line
const readable = (value) => {
  let v = value;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return v; } }
  if (v === null || v === undefined || v === '') return '';
  if (typeof v !== 'object') return String(v);
  return Object.entries(v).map(([k, x]) => {
    const text = readable(x);
    return text && (Array.isArray(v) ? text : `${k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ')}: ${text}`);
  }).filter(Boolean).join(', ');
};

const inchargeStudentRows = async (facultyId) => {
  const ids = await inchargeClassIds(facultyId);
  if (!ids.length) return [];
  const students = await models.Student.findAll({
    where: { classId: ids },
    attributes: { exclude: ['password', 'userId', 'role_id', 'feeStatus'] },
    include: [
      { model: models.StudentBio, as: 'bio' },
      { model: ClassModel, as: 'class', attributes: ['name', 'section'] },
      { model: Department, as: 'department', attributes: ['short_name', 'full_name'] },
    ],
    order: [['classId', 'ASC'], ['studentId', 'ASC']],
  });
  return students.map((row) => {
    const s = row.get({ plain: true });
    const b = s.bio || {};
    return { id: s.id, fields: {
      'Register No': s.studentId || '', 'Roll No': s.rollNumber || '', 'Admission No': s.admissionNo || '', 'EMIS No': s.emisNo || '',
      'Name': `${s.firstName || ''} ${s.lastName || ''}`.trim(), 'Gender': s.gender || '',
      'Department': s.department?.full_name || s.department?.short_name || '',
      'Class': [s.class?.name, s.class?.section].filter(Boolean).join(' '), 'Batch': s.batch || '',
      'Year': s.semester ? Math.ceil(s.semester / 2) : '', 'Semester': s.semester || '',
      'Email': s.email || '', 'Phone': s.phone || '', 'Alternate phone': b.alternatePhone || '',
      'Date of birth': b.dateOfBirth || '', 'Blood group': b.bloodGroup || '', 'Nationality': b.nationality || '',
      'Religion': b.religion || '', 'Category': b.category || '', 'Mother tongue': b.motherTongue || '',
      'Residence': readable(b.residenceType).replace(/_/g, ' '),
      'Address': readable(b.address), 'Permanent address': readable(b.permanentAddress),
      'Parents': readable(b.parentInfo), 'Siblings': readable(b.siblings), 'Previous education': readable(b.previousEducation),
      'Admission type': s.admissionType || '', 'Admission date': s.admissionDate ? String(s.admissionDate instanceof Date ? s.admissionDate.toISOString() : s.admissionDate).slice(0, 10) : '',
      'Status': s.status || '',
    } };
  });
};

// @desc      Full profiles of the students in my classes (class in-charge or assistant in-charge)
// @route     GET /api/v1/faculty/me/class-incharge/students
export const getMyInchargeStudents = asyncHandler(async (req, res) => {
  res.status(200).json({ success: true, data: await inchargeStudentRows(req.user.faculty_id) });
});

// @desc      The same students as an Excel file
// @route     GET /api/v1/faculty/me/class-incharge/students.xlsx
export const downloadMyInchargeStudents = asyncHandler(async (req, res, next) => {
  const rows = await inchargeStudentRows(req.user.faculty_id);
  if (!rows.length) return next(new ErrorResponse('There are no students in your class', 404));
  const head = Object.keys(rows[0].fields);
  const sheet = xlsx.utils.aoa_to_sheet([...headerRows, head, ...rows.map((r) => head.map((h) => r.fields[h]))]);
  sheet['!cols'] = head.map((h) => ({ wch: /address|Parents|Siblings|education/i.test(h) ? 45 : 18 }));
  const book = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(book, sheet, 'Students');
  res.set('Cache-Control', 'no-store');
  res.attachment('class-students.xlsx').send(xlsx.write(book, { type: 'buffer', bookType: 'xlsx' }));
});

// @desc      Get my class incharge details and students
// @route     GET /api/v1/faculty/me/class-incharge
// @access    Private/Faculty
export const getMyClassIncharge = asyncHandler(async (req, res, next) => {
  const { ClassIncharge, Student } = models;
  const facultyId = req.user.faculty_id;

  if (!facultyId) {
    return next(new ErrorResponse('Faculty ID not found', 400));
  }

  // Find active class incharge record for this faculty
  let incharge = await ClassIncharge.findOne({
    where: { faculty_id: facultyId, status: 'active' },
    include: [
      {
        model: ClassModel,
        as: 'class',
        attributes: ['id', 'name', 'capacity', 'department_id', 'semester', 'section', 'batch'],
        include: [
          { model: Department, as: 'department', attributes: ['short_name', 'full_name'] }
        ]
      }
    ]
  });

  // If no explicit class incharge record exists, fall back to timetable master assignments
  if (!incharge) {
    const timetable = await TimetableMaster.findOne({
      where: {
        status: { [Op.in]: ['draft', 'active'] },
        [Op.or]: [
          { class_coordinator_id: facultyId },
          { asst_coordinator_id: facultyId },
          { timetable_incharge_id: facultyId }
        ]
      },
      include: [
        {
          model: ClassModel,
          as: 'class',
          attributes: ['id', 'name', 'capacity', 'department_id', 'semester', 'section', 'batch'],
          include: [
            { model: Department, as: 'department', attributes: ['short_name', 'full_name'] }
          ]
        }
      ]
    });

    if (timetable) {
      incharge = {
        id: timetable.id,
        academic_year: timetable.academic_year,
        semester: timetable.semester,
        semester_type: timetable.semester_type,
        class_id: timetable.class_id,
        class: timetable.class,
      };
    }
  }

  if (!incharge) {
    return res.status(200).json({
      success: true,
      data: null,
      message: 'No active class incharge assignment found'
    });
  }

  const assignedClass = incharge.class;

  const classIds = await inchargeClassIds(facultyId);
  const studentWhereClause = { classId: classIds.length ? classIds : incharge.class_id };

  const students = await Student.findAll({
    where: studentWhereClause,
    attributes: ['id', 'studentId', 'firstName', 'lastName', 'email', 'phone', 'status', 'semester'],
    order: [['studentId', 'ASC']]
  });

  console.log(`[ClassIncharge] Found ${students.length} students for class_id=${incharge.class_id}`);

  res.status(200).json({
    success: true,
    data: {
      incharge: {
        id: incharge.id,
        academic_year: incharge.academic_year || assignedClass?.academic_year,
        semester: incharge.semester || assignedClass?.semester,
        semester_type: incharge.semester_type || (assignedClass?.semester ? (assignedClass.semester % 2 === 0 ? 'even' : 'odd') : null),
        class: assignedClass
      },
      students,
      totalStudents: students.length
    }
  });
});

// @desc      Get my timetable-related roles (class coordinator / timetable incharge)
// @route     GET /api/v1/faculty/me/timetable-roles
// @access    Private/Faculty
export const getMyTimetableRoles = asyncHandler(async (req, res, next) => {
  const facultyId = req.user.faculty_id;
  const departmentId = req.user.department_id;

  if (!facultyId) {
    return next(new ErrorResponse('Faculty ID not found', 400));
  }

  // Only check active timetables where this faculty is the timetable_incharge
  // within their own department — this is the gate for Timetable Management access
  const inchargeTimetables = await TimetableMaster.findAll({
    where: {
      status: 'active',
      department_id: departmentId,
      timetable_incharge_id: facultyId,
    },
    attributes: ['id', 'department_id', 'class_id', 'academic_year', 'semester',
      'class_coordinator_id', 'asst_coordinator_id', 'timetable_incharge_id'],
    include: [
      { model: ClassModel, as: 'class', attributes: ['id', 'name', 'semester'] },
    ],
    raw: false,
  });

  const isTimetableIncharge = inchargeTimetables.length > 0 || 
    req.user.is_timetable_incharge === 1 || 
    req.user.is_timetable_incharge === true || 
    req.user.is_timetable_incharge === '1';

  // Also check class coordinator / asst coordinator assignments (informational only)
  const classCoordCount = await TimetableMaster.count({
    where: {
      status: 'active',
      department_id: departmentId,
      [Op.or]: [
        { class_coordinator_id: facultyId },
        { asst_coordinator_id: facultyId },
      ],
    },
  });
  const isClassCoordinator = classCoordCount > 0 || (await inchargeClassIds(facultyId)).length > 0;

  // Only timetable incharge gets access to the Management page
  const isAnyCoordinator = isTimetableIncharge;

  const assignedTimetableIds = inchargeTimetables.map(t => t.id);

  res.status(200).json({
    success: true,
    data: {
      isClassCoordinator,
      isTimetableIncharge,
      isAnyCoordinator,
      departmentId: departmentId || null,
      assignedTimetableIds,
    },
  });
});

// @desc      Get faculty colleagues in same department (for leave reassign)
// @route     GET /api/v1/faculty/me/department-colleagues
// @access    Private/Faculty
export const getDepartmentColleagues = asyncHandler(async (req, res, next) => {
  const departmentId = parseInt(req.user.departmentId || req.user.department_id, 10);
  const currentFacultyId = parseInt(req.user.faculty_id || req.user.id, 10);

  if (!departmentId || isNaN(departmentId)) {
    return res.status(200).json({ success: true, data: [] });
  }

  try {
    console.log('[GetColleagues] departmentId:', departmentId, 'currentFacultyId:', currentFacultyId);

    const colleagues = await Faculty.findAll({
      where: {
        department_id: departmentId,
        status: 'active',
        faculty_id: { [Op.ne]: currentFacultyId },
      },
      attributes: ['faculty_id', 'Name', 'designation', 'email', 'faculty_college_code'],
      order: [['Name', 'ASC']],
      raw: true,
    });

    console.log('[GetColleagues] Found', colleagues.length, 'colleagues for dept', departmentId);
    res.status(200).json({ success: true, data: colleagues });
  } catch (error) {
    console.error('[GetColleagues] Error:', error.message);
    return next(new ErrorResponse(`Error fetching colleagues: ${error.message}`, 500));
  }
});

// Every subject a faculty member handles: current allocations, past semesters and the timetable, with pass rates
export const loadSubjectsHandled = async (facultyId) => {
  const { sequelize } = await import('../../models/index.js');
  
  const category = (kind, lab) => (/theory\+practical/i.test(kind || '') ? 'TCL' : /practical|lab/i.test(kind || '') || lab ? 'P' : 'T');

  // Every allocation, past semesters included, with the pass rate from entered results
  const [allocated] = await sequelize.query(`
    SELECT c.name AS program, a.semester, a.academic_year AS academicYear, sub.subject_code AS subjectCode,
           sub.subject_name AS subjectName, sub.type AS kind, sub.is_laboratory AS lab, a.batch, a.status,
           (SELECT COUNT(*) FROM student_marks m JOIN student_profile st ON st.id = m.studentId
             WHERE m.subjectId = a.subject_id AND m.semester = a.semester AND m.academicYear = a.academic_year
               AND st.classId = a.class_id) AS students,
           (SELECT COUNT(*) FROM student_marks m JOIN student_profile st ON st.id = m.studentId
             WHERE m.subjectId = a.subject_id AND m.semester = a.semester AND m.academicYear = a.academic_year
               AND st.classId = a.class_id AND m.status = 'pass') AS passed
    FROM faculty_subject_assignments a
    JOIN subjects sub ON sub.id = a.subject_id
    LEFT JOIN classes c ON c.id = a.class_id
    WHERE a.faculty_id = :facultyId`, { replacements: { facultyId } });
  // Timetable hours not covered by an allocation
  const [timetabled] = await sequelize.query(`
    SELECT class_name AS program, semester, subject_code AS subjectCode, subject_name AS subjectName, session_type AS kind, batch
    FROM v_faculty_timetable
    WHERE faculty_id = :facultyId AND subject_code IS NOT NULL
    GROUP BY class_name, semester, subject_code, subject_name, session_type, batch`, { replacements: { facultyId } });

  const rows = new Map();
  for (const row of allocated) {
    rows.set(`${row.program}|${row.semester}|${row.subjectCode}|${row.batch || ''}`, {
      program: row.program, semester: row.semester, academicYear: row.academicYear, past: row.status !== 'active',
      subject: `${row.subjectCode || ''} - ${row.subjectName || ''}`,
      result: Number(row.students) ? `${Math.round((Number(row.passed) / Number(row.students)) * 100)}% pass (${row.passed}/${row.students})` : 'N/A',
      category: category(row.kind, Number(row.lab)), url: '', batch: row.batch,
    });
  }
  for (const row of timetabled) {
    const key = `${row.program}|${row.semester}|${row.subjectCode}|${row.batch || ''}`;
    if (!rows.has(key)) {
      rows.set(key, {
        program: row.program, semester: row.semester, academicYear: null, past: false,
        subject: `${row.subjectCode || ''} - ${row.subjectName || ''}`, result: 'N/A',
        category: row.kind === 'lab' ? 'P' : row.kind === 'lecture' ? 'T' : 'TCL', url: '', batch: row.batch,
      });
    }
  }
  // current semester first, then the latest past ones
  const subjects = [...rows.values()].sort((x, y) => Number(x.past) - Number(y.past) || String(y.academicYear || '').localeCompare(String(x.academicYear || '')) || y.semester - x.semester);

  return subjects;
};

// @desc      Get faculty subjects
// @route     GET /api/v1/faculty/me/subjects
// @access    Private/Faculty
export const getMySubjects = asyncHandler(async (req, res, next) => {
  // Admin accounts without a faculty profile simply handle no subjects
  if (!req.user.faculty_id && req.user.role !== 'faculty') {
    return res.status(200).json({ success: true, count: 0, data: [] });
  }
  try {
    const facultyId = req.user.faculty_id;

    if (!facultyId) {
      return next(new ErrorResponse('Faculty ID not found', 400));
    }

    const subjects = await loadSubjectsHandled(facultyId);

    res.status(200).json({
      success: true,
      data: subjects
    });
  } catch (error) {
    console.error('[GET SUBJECTS ERROR]', error);
    return next(new ErrorResponse('Failed to fetch subjects', 500));
  }
});

// Support staff sign in as <name>@nscet.org: "Mrs. S. Kavitha" -> kavitha (no title, no initials)
const supportSlug = (name) => String(name).replace(/^\s*((mr|mrs|ms|miss|dr|prof)\b\.?\s*)+/i, '').split(/[\s.]+/).filter((w) => w.length > 1)
  .join('').toLowerCase().replace(/[^a-z]/g, '') || 'staff';
const freeAddress = (name, taken) => {
  let email = `${supportSlug(name)}@nscet.org`;
  for (let n = 2; taken.has(email); n += 1) email = `${supportSlug(name)}${n}@nscet.org`;
  taken.add(email);
  return email;
};

/** Logins for support staff added by the Super Admin who have none yet, as <name>@nscet.org. Returns who got one. */
export async function giveSupportLogins(result = { noLoginNeeded: 0 }) {

  const { SupportStaff, NO_LOGIN } = await import('../../routes/support-staff.routes.js');
  const { sequelize } = await import('../../models/index.js');
  const support = [];
  const asked = await SupportStaff.findAll({ where: { faculty_id: null, status: 'active' }, order: [['id', 'ASC']] });
  const [{ id: adminDepartment } = {}] = await sequelize.query("SELECT id FROM departments WHERE short_name = 'ADMIN' LIMIT 1", { type: sequelize.QueryTypes.SELECT });
  const everyone = await Faculty.findAll({ attributes: ['faculty_college_code', 'email'] });
  const taken = new Set(everyone.map((f) => String(f.faculty_college_code || '').toLowerCase()));
  const addresses = new Set(everyone.map((f) => String(f.email || '').toLowerCase()));
  for (const row of asked) {
    if (NO_LOGIN.includes(row.category)) { result.noLoginNeeded += 1; continue; }
    const email = String(row.email || '').trim().toLowerCase();
    const existing = email ? await Faculty.findOne({ where: { email } }) : null;
    if (existing) { await row.update({ faculty_id: existing.faculty_id }, { hooks: false }); continue; }
    let login = String(row.name).trim().replace(/\s+/g, ' ');
    for (let n = 2; taken.has(login.toLowerCase()); n += 1) login = `${String(row.name).trim()} ${n}`;
    taken.add(login.toLowerCase());
    const address = freeAddress(row.name, addresses);
    const [department] = row.department ? await sequelize.query('SELECT id FROM departments WHERE short_name = :d LIMIT 1', { replacements: { d: row.department }, type: sequelize.QueryTypes.SELECT }) : [];
    const account = await Faculty.create({
      Name: row.name, faculty_college_code: login, email: address, password: 'faculty123', role_id: 5, staff_type: 'non_teaching',
      designation: row.designation, phone_number: row.phone, department_id: department?.id || adminDepartment || null,
      gender: ['Male', 'Female', 'Other'].includes(row.gender) ? row.gender : null, status: 'active',
    });
    await row.update({ faculty_id: account.faculty_id, email: address }, { hooks: false });
    support.push({ name: row.name, login: address });
  }
  return support;
}

// @desc      Support staff only: a login for each one without, and <name>@nscet.org for those on another address.
//            Nobody's password is changed. Attenders, gardeners and cleaning staff get no new login.
// @route     POST /api/v1/faculty/support-logins
export const createSupportLogins = asyncHandler(async (req, res) => {
  const { SupportStaff, syncFromFaculty } = await import('../../routes/support-staff.routes.js');
  await syncFromFaculty();
  const created = await giveSupportLogins();
  const rows = await SupportStaff.findAll({ where: { status: 'active', faculty_id: { [Op.ne]: null } }, order: [['id', 'ASC']] });
  const accounts = await Faculty.findAll({ where: { faculty_id: rows.map((r) => r.faculty_id), role_id: 5, staff_type: 'non_teaching' }, attributes: ['faculty_id', 'email'] });
  const addresses = new Set((await Faculty.findAll({ attributes: ['email'] })).map((f) => String(f.email || '').toLowerCase()));
  // an electrician the ERP already lists has never had a password given out: the starting one, unless they have signed in
  const electricians = rows.filter((r) => r.category === 'Electrician' && accounts.some((a) => a.faculty_id === r.faculty_id) && !created.some((c) => c.name === r.name));
  if (electricians.length) {
    const { sequelize } = await import('../../models/index.js');
    const signedIn = new Set((await sequelize.query(
      "SELECT DISTINCT LOWER(user_name) email FROM audit_logs WHERE module = 'Authentication' AND action = 'User Login'", { type: sequelize.QueryTypes.SELECT })).map((r) => r.email));
    for (const row of electricians) {
      const account = accounts.find((a) => a.faculty_id === row.faculty_id);
      if (!signedIn.has(String(account.email || '').toLowerCase())) await (await Faculty.findByPk(account.faculty_id)).update({ password: 'faculty123' });
    }
  }
  const renamed = [];
  for (const account of accounts.filter((a) => !/@nscet\.org$/i.test(a.email || ''))) {
    const row = rows.find((r) => r.faculty_id === account.faculty_id);
    const address = freeAddress(row.name, addresses);
    await account.update({ email: address });
    await row.update({ email: address }, { hooks: false });
    renamed.push({ name: row.name, login: address });
  }
  const list = [...created, ...renamed].map((s) => `${s.name}: ${s.login}`).join('\n');
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: { created, renamed }, message: `${created.length} login(s) created, ${renamed.length} changed to @nscet.org.${list ? `\n${list}` : ''}` });
});

// @desc      Give every staff member who has never signed in the starting login: their email and faculty123.
//            Anyone who has signed in keeps their own password. Attenders, gardeners and cleaning staff get none.
//            Support staff with no email sign in with their name. Production makes a starting password be changed at the first sign-in.
// @route     POST /api/v1/faculty/create-logins
export const createStaffLogins = asyncHandler(async (req, res) => {
  const { SupportStaff, syncFromFaculty, NO_LOGIN } = await import('../../routes/support-staff.routes.js');
  const { sequelize } = await import('../../models/index.js');
  await syncFromFaculty();
  const noLogin = new Set((await SupportStaff.findAll({ where: { category: NO_LOGIN, faculty_id: { [Op.ne]: null } }, attributes: ['faculty_id'] })).map((r) => r.faculty_id));
  const people = await Faculty.findAll({ where: { status: { [Op.ne]: 'retired' } }, attributes: ['faculty_id', 'email', 'password'] });
  const signedIn = await sequelize.query(
    "SELECT DISTINCT LOWER(user_name) email FROM audit_logs WHERE module = 'Authentication' AND action = 'User Login'", { type: sequelize.QueryTypes.SELECT });
  const used = new Set(signedIn.map((r) => r.email));
  const result = { given: 0, alreadyInUse: 0, noEmail: 0, noLoginNeeded: 0, support: [] };
  for (const person of people) {
    const email = String(person.email || '').trim().toLowerCase();
    if (noLogin.has(person.faculty_id)) { result.noLoginNeeded += 1; continue; }
    if (!email) { result.noEmail += 1; continue; }
    if (used.has(email) && person.password) { result.alreadyInUse += 1; continue; }
    await person.update({ password: 'faculty123' }); // saved hashed, like every other password
    result.given += 1;
  }
  const made = await giveSupportLogins(result);
  result.support = made;
  res.set('Cache-Control', 'no-store');
  res.status(200).json({ success: true, data: result });
});
