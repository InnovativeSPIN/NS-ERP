import asyncHandler from '../../middleware/async.js';
import ErrorResponse from '../../utils/errorResponse.js';
import { models, sequelize } from '../../models/index.js';
import { Op } from 'sequelize';
import { oldSubjectSql } from '../../utils/pastRecords.js';
import { pgDepartments, isPgClass, programmeOf } from '../../utils/pgDepartments.js';
import { REGULATIONS } from '../../utils/markSchemes.js';

const { FacultySubjectAssignment, Subject, Faculty, Class: ClassModel, Department, SubjectClassMapping } = models;

// @desc      Allocate subject to faculty with class
// @route     POST /api/v1/department-admin/faculty-allocations
// @access    Private/DepartmentAdmin
export const allocateSubjectToFaculty = asyncHandler(async (req, res, next) => {
  // 'self' = the HOD takes the subject
  const faculty_id = req.body.faculty_id === 'self' ? req.user.faculty_id : req.body.faculty_id;
  const {
    subject_id,
    class_id,
    academic_year,
    semester,
    total_hours,
    no_of_periods,
    year, // optionally submitted from frontend
    batch,
    regulation // '2021' | '2025'
  } = req.body;

  console.log('[ALLOC] Request payload:', { faculty_id, subject_id, class_id, academic_year, semester, batch });

  // Validate required fields (class now mandatory)
  if (!faculty_id || !subject_id || !class_id || !academic_year || !semester) {
    return next(new ErrorResponse('Please provide faculty_id, subject_id, class_id, academic_year, and semester', 400));
  }

  if (regulation && !REGULATIONS.includes(regulation)) {
    return next(new ErrorResponse('Regulation must be 2021 or 2025', 400));
  }

  // Ensure year is within expected range (1-4)
  if (year && (parseInt(year) < 1 || parseInt(year) > 4)) {
    return next(new ErrorResponse('Year must be between 1 and 4', 400));
  }

  const departmentId = req.user.department_id;

  // Verify subject exists (department admin may allocate across faculty departments)
  const subject = await Subject.findByPk(subject_id);
  if (!subject) {
    return next(new ErrorResponse('Subject not found', 404));
  }

  // log if subject is from another department (allowed for cross-dept faculty assignment)
  if (subject.department_id !== departmentId) {
    console.warn(`[ALLOC] Subject ${subject_id} belongs to department ${subject.department_id} but admin is in ${departmentId}`);
  }

  // Verify faculty exists (can be from any department - cross-dept teaching allowed)
  const faculty = await Faculty.findByPk(faculty_id);

  if (!faculty) {
    console.warn('[ALLOC] Faculty not found:', faculty_id);
    return next(new ErrorResponse('Faculty not found', 404));
  }

  // If class_id provided, verify it belongs to department
  if (class_id) {
    const classExists = await ClassModel.findOne({
      where: { id: class_id, department_id: departmentId }
    });

    if (!classExists) {
      return next(new ErrorResponse('Class not found in your department', 404));
    }
  }

  // Ensure only one active allocation exists per subject for a given academic year + semester
  // Also keep DB-unique constraint (faculty_id + subject_id + class_id + academic_year) satisfied.

  // Check if this exact allocation already exists
  const existingExact = await FacultySubjectAssignment.findOne({
    where: {
      faculty_id,
      subject_id,
      class_id: class_id || null,
      academic_year
    }
  });

  // Use transaction to ensure both allocation and mapping are created/updated
  const transaction = await sequelize.transaction();

  try {
    // Update subject with batch if provided
    if (batch) {
      await Subject.update(
        { batch },
        { where: { id: subject_id }, transaction }
      );
    }

    let allocation;

    if (existingExact) {
      // If it matches the exact unique key, just update values
      allocation = await existingExact.update({
        total_hours: total_hours ? parseInt(total_hours) : existingExact.total_hours,
        no_of_periods: no_of_periods ? parseInt(no_of_periods) : existingExact.no_of_periods,
        batch: batch || existingExact.batch,
        regulation: subject.regulation || regulation || existingExact.regulation,
        assigned_by: req.user.id,
        assigned_at: new Date(),
        status: 'active'
      }, { transaction });
    } else {
      // Create new allocation
      // Allow one faculty to teach multiple subjects in same semester
      // Allow multiple faculties to teach same subject in same semester
      allocation = await FacultySubjectAssignment.create({
        faculty_id,
        subject_id,
        class_id: class_id || null,
        academic_year,
        semester,
        total_hours: total_hours ? parseInt(total_hours) : 0,
        no_of_periods: no_of_periods ? parseInt(no_of_periods) : 0,
        batch: batch || null,
        regulation: subject.regulation || regulation || '2021',
        assigned_by: req.user.id,
        assigned_at: new Date(),
        status: 'active'
      }, { transaction });
    }

    // "Edit" on an allocation moves the subject to someone else: the earlier faculty member stops seeing it
    const replaced = Number(req.body.replace_allocation_id);
    if (replaced && replaced !== allocation.id) {
      await FacultySubjectAssignment.update(
        { status: 'inactive' },
        { where: { id: replaced, subject_id, class_id }, transaction }
      );
    }

    // Check if mapping already exists for this subject-class-semester-year
    const existingMapping = await SubjectClassMapping.findOne({
      where: {
        subject_id,
        class_id,
        semester,
        academic_year,
        department_id: departmentId
      },
      transaction
    });

    if (existingMapping && existingMapping.status !== 'active') await existingMapping.update({ status: 'active' }, { transaction });
    // the same subject waiting unallocated under another academic year is this row: move it, don't add a second one
    const [waiting] = existingMapping ? [] : await sequelize.query(
      `SELECT m.id FROM subject_class_mappings m
       WHERE m.subject_id = :subject_id AND m.class_id = :class_id AND m.semester = :semester
         AND m.department_id = :departmentId AND m.status = 'active'
         AND NOT EXISTS (SELECT 1 FROM faculty_subject_assignments a
           WHERE a.subject_id = m.subject_id AND a.class_id = m.class_id
             AND a.academic_year = m.academic_year AND a.status = 'active')
       LIMIT 1`,
      { replacements: { subject_id, class_id, semester, departmentId }, type: sequelize.QueryTypes.SELECT, transaction }
    );
    if (waiting) {
      await SubjectClassMapping.update({ academic_year }, { where: { id: waiting.id }, transaction });
    } else if (!existingMapping) {
      // Create subject-class mapping automatically
      await SubjectClassMapping.create({
        subject_id,
        class_id,
        semester,
        academic_year,
        department_id: departmentId,
        is_core: true, // Defaulting to core as typical for mandatory class assignments
        status: 'active'
      }, { transaction });
    }

    await transaction.commit();

    // Reload with associations
    const createdAllocation = await FacultySubjectAssignment.findByPk(allocation.id, {
      include: [
        { model: Faculty, as: 'faculty', attributes: ['faculty_id', 'Name', 'email', 'designation', 'faculty_college_code'] },
        { model: Subject, as: 'subject', attributes: ['id', 'subject_code', 'subject_name', 'programme', 'semester', 'sem_type', 'type', 'credits', 'year', 'batch'] },
        { model: ClassModel, as: 'class', attributes: ['id', 'name'] }
      ]
    });

    // Map subject fields to match frontend expectations
    const responseData = createdAllocation.toJSON();
    if (responseData.subject) {
      responseData.subject = {
        id: responseData.subject.id,
        code: responseData.subject.subject_code,
        programme: responseData.subject.programme,
        name: responseData.subject.subject_name,
        semester: responseData.subject.semester,
        sem_type: responseData.subject.sem_type,
        type: responseData.subject.type,
        credits: responseData.subject.credits,
        year: responseData.subject.year,
        batch: responseData.subject.batch
      };
    }

    res.status(201).json({
      success: true,
      data: responseData
    });
  } catch (error) {
    await transaction.rollback();
    console.error('[Allocate Subject Error]', error);
    return next(new ErrorResponse(error.message || 'Error creating allocation and mapping', 500));
  }
});

// @desc      Get faculty allocations for department
// @route     GET /api/v1/department-admin/faculty-allocations
// @access    Private/DepartmentAdmin
export const getFacultyAllocations = asyncHandler(async (req, res, next) => {
  try {
    const { academic_year, semester, faculty_id, class_id, status } = req.query;
    const departmentId = req.user?.department_id;

    console.log('[GET ALLOCATIONS] departmentId:', departmentId, 'filters:', { academic_year, semester, faculty_id, class_id, status });

    if (!departmentId) {
      return next(new ErrorResponse('Department ID not found in user', 400));
    }

    const where = { status: 'active' };
    if (academic_year) {
      if (academic_year.includes('-')) {
        where.academic_year = academic_year;
      } else {
        where.academic_year = { [Op.like]: `${academic_year}%` };
      }
    }
    if (semester) where.semester = parseInt(semester);
    if (status === 'all') delete where.status;
    else if (status) where.status = status;
    if (faculty_id) where.faculty_id = parseInt(faculty_id);
    if (class_id) where.class_id = parseInt(class_id);

    // Get subject IDs for this department (including cross-department subjects)
    const subjects = await Subject.findAll({
      where: {
        [Op.or]: [
          { department_id: departmentId },
          { available_to_all_departments: true }
        ]
      },
      attributes: ['id']
    });

    const subjectIds = subjects.map(s => s.id);
    console.log('[GET ALLOCATIONS] Found subjects (including cross-dept):', subjectIds);

    if (subjectIds.length > 0) {
      where.subject_id = { [Op.in]: subjectIds };
    }

    const allocations = await FacultySubjectAssignment.findAll({
      where,
      include: [
        {
          model: Faculty,
          as: 'faculty',
          required: false,  // Allow allocations without faculty (outer join)
          attributes: ['faculty_id', 'Name', 'email', 'designation', 'department_id', 'faculty_college_code'],
          include: [
            {
              model: Department,
              as: 'department',
              required: false,
              attributes: ['id', 'short_name', 'full_name']
            }
          ]
        },
        {
          model: Subject, as: 'subject', required: true, attributes: ['id', 'subject_code', 'subject_name', 'programme', 'semester', 'sem_type', 'type', 'credits', 'year', 'batch'],
          // past (archived) subjects show only when a status filter asks for history
          ...(status && status !== 'active' ? {} : { where: { [Op.and]: [sequelize.literal(`NOT ${oldSubjectSql('subject')}`)] } })
        },
        { model: ClassModel, as: 'class', required: false, attributes: ['id', 'name', 'branch_department_id'] }
      ],
      order: [['academic_year', 'DESC'], ['semester', 'ASC'], ['faculty_id', 'ASC']]
    });

    // Map subject fields to match frontend expectations
    const pg = await pgDepartments();
    const mappedAllocations = allocations.map(allocation => {
      const allocationData = allocation.toJSON();
      if (allocationData.subject) {
        allocationData.subject.programme = programmeOf(allocationData, pg);
        allocationData.subject = {
          id: allocationData.subject.id,
          code: allocationData.subject.subject_code,
          programme: allocationData.subject.programme,
          name: allocationData.subject.subject_name,
          semester: allocationData.subject.semester,
          sem_type: allocationData.subject.sem_type,
          type: allocationData.subject.type,
          credits: allocationData.subject.credits,
          year: allocationData.subject.year,
          batch: allocationData.subject.batch
        };
      }
      return allocationData;
    });

    console.log('[GET ALLOCATIONS] Found allocations:', mappedAllocations.length);
    console.log('[GET ALLOCATIONS] Sample allocation with faculty:', JSON.stringify(mappedAllocations.slice(0, 2), null, 2));

    // Debug - check if faculty field is present for each allocation
    mappedAllocations.forEach((alloc, idx) => {
      if (idx < 2) {
        console.log(`[GET ALLOCATIONS] Alloc ${alloc.id} has faculty?`, Boolean(alloc.faculty), '| Faculty obj:', alloc.faculty ? alloc.faculty.Name : 'MISSING');
      }
    });

    res.status(200).json({
      success: true,
      count: mappedAllocations.length,
      data: mappedAllocations
    });
  } catch (error) {
    console.error('[GET ALLOCATIONS] Error:', error);
    return next(error);
  }
});

// @desc      Get allocation details
// @route     GET /api/v1/department-admin/faculty-allocations/:id
// @access    Private/DepartmentAdmin
export const getAllocationDetails = asyncHandler(async (req, res, next) => {
  const allocation = await FacultySubjectAssignment.findByPk(req.params.id, {
    include: [
      {
        model: Faculty, as: 'faculty', required: false, attributes: ['faculty_id', 'Name', 'email', 'designation', 'department_id', 'faculty_college_code'],
        include: [{ model: Department, as: 'department', required: false, attributes: ['id', 'short_name', 'full_name'] }]
      },
      { model: Subject, as: 'subject', required: true, attributes: ['id', 'subject_code', 'subject_name', 'programme', 'semester', 'sem_type', 'type', 'credits'] },
      { model: ClassModel, as: 'class', required: false, attributes: ['id', 'name', 'capacity'] }
    ]
  });

  if (!allocation) {
    return next(new ErrorResponse('Allocation not found', 404));
  }

  // Verify department access
  const subject = await Subject.findByPk(allocation.subject_id);
  if (subject.department_id !== req.user.department_id) {
    return next(new ErrorResponse('Unauthorized', 403));
  }

  // Map subject fields to match frontend expectations
  const responseData = allocation.toJSON();
  if (responseData.subject) {
    responseData.subject = {
      id: responseData.subject.id,
      code: responseData.subject.subject_code,
      programme: responseData.subject.programme,
      name: responseData.subject.subject_name,
      semester: responseData.subject.semester,
      sem_type: responseData.subject.sem_type,
      type: responseData.subject.type,
      credits: responseData.subject.credits
    };
  }

  res.status(200).json({
    success: true,
    data: responseData
  });
});

// @desc      Update allocation
// @route     PUT /api/v1/department-admin/faculty-allocations/:id
// @access    Private/DepartmentAdmin
export const updateAllocation = asyncHandler(async (req, res, next) => {
  let allocation = await FacultySubjectAssignment.findByPk(req.params.id);

  if (!allocation) {
    return next(new ErrorResponse('Allocation not found', 404));
  }

  // Verify department access
  const subject = await Subject.findByPk(allocation.subject_id);
  if (subject.department_id !== req.user.department_id) {
    return next(new ErrorResponse('Unauthorized', 403));
  }

  const { class_id, status, total_hours, no_of_periods, regulation } = req.body;
  if (regulation && !REGULATIONS.includes(regulation)) {
    return next(new ErrorResponse('Regulation must be 2021 or 2025', 400));
  }

  // If class_id is being updated, verify it exists
  if (class_id) {
    const classExists = await ClassModel.findOne({
      where: { id: class_id, department_id: req.user.department_id }
    });

    if (!classExists) {
      return next(new ErrorResponse('Class not found in your department', 404));
    }
  }

  allocation = await allocation.update({
    class_id: class_id !== undefined ? class_id : allocation.class_id,
    status: status || allocation.status,
    regulation: subject.regulation || regulation || allocation.regulation,
    total_hours: total_hours !== undefined ? parseInt(total_hours) : allocation.total_hours,
    no_of_periods: no_of_periods !== undefined ? parseInt(no_of_periods) : allocation.no_of_periods
  });

  // Reload with associations
  const updatedAllocation = await FacultySubjectAssignment.findByPk(allocation.id, {
    include: [
      { model: Faculty, as: 'faculty', attributes: ['faculty_id', 'Name', 'email', 'designation', 'faculty_college_code'] },
      { model: Subject, as: 'subject', attributes: ['id', 'subject_code', 'subject_name', 'programme', 'semester', 'sem_type', 'type', 'credits', 'year', 'batch'] },
      { model: ClassModel, as: 'class', attributes: ['id', 'name'] }
    ]
  });

  // Map subject fields to match frontend expectations
  const responseData = updatedAllocation.toJSON();
  if (responseData.subject) {
    responseData.subject = {
      id: responseData.subject.id,
      code: responseData.subject.subject_code,
      programme: responseData.subject.programme,
      name: responseData.subject.subject_name,
      semester: responseData.subject.semester,
      sem_type: responseData.subject.sem_type,
      type: responseData.subject.type,
      credits: responseData.subject.credits,
      year: responseData.subject.year,
      batch: responseData.subject.batch
    };
  }

  res.status(200).json({
    success: true,
    data: responseData
  });
});

// @desc      Delete allocation
// @route     DELETE /api/v1/department-admin/faculty-allocations/:id
// @access    Private/DepartmentAdmin
export const deleteAllocation = asyncHandler(async (req, res, next) => {
  const allocation = await FacultySubjectAssignment.findByPk(req.params.id);

  if (!allocation) {
    return next(new ErrorResponse('Allocation not found', 404));
  }

  // Verify department access
  const subject = await Subject.findByPk(allocation.subject_id);
  if (subject.department_id !== req.user.department_id) {
    return next(new ErrorResponse('Unauthorized', 403));
  }

  await allocation.destroy();

  res.status(200).json({
    success: true,
    data: {}
  });
});

// @desc      Get available subjects for faculty allocation
// @route     GET /api/v1/department-admin/allocation-subjects
// @access    Private/DepartmentAdmin
export const getAllocationSubjects = asyncHandler(async (req, res, next) => {
  try {
    const { semester, sem_type } = req.query;
    const departmentId = req.user?.department_id;

    console.log('[GET SUBJECTS] departmentId:', departmentId, 'filters:', { semester, sem_type });

    if (!departmentId) {
      return next(new ErrorResponse('Department ID not found in user', 400));
    }

    const where = {
      [Op.or]: [
        { department_id: departmentId },
        { available_to_all_departments: true }
      ],
      status: 'active'
    };
    if (semester) where.semester = parseInt(semester);
    if (sem_type) where.sem_type = sem_type;

    const subjects = await Subject.findAll({
      where,
      attributes: ['id', 'subject_code', 'subject_name', 'programme', 'semester', 'sem_type', 'type', 'credits', 'batch', 'regulation'],
      order: [['semester', 'ASC'], ['subject_code', 'ASC']]
    });

    // Map database field names to expected frontend field names
    const mappedSubjects = subjects.map(subject => ({
      id: subject.id,
      code: subject.subject_code,
      programme: subject.programme,
      name: subject.subject_name,
      semester: subject.semester,
      sem_type: subject.sem_type,
      type: subject.type,
      credits: subject.credits,
      batch: subject.batch,
      regulation: subject.regulation
    }));

    console.log('[GET SUBJECTS] Found subjects (including cross-dept):', mappedSubjects.length);

    res.status(200).json({
      success: true,
      count: mappedSubjects.length,
      data: mappedSubjects
    });
  } catch (error) {
    console.error('[GET SUBJECTS] Error:', error);
    return next(error);
  }
});

// @desc      Get all departments (for cross-dept faculty filter in allocation form)
// @route     GET /api/v1/department-admin/allocation-departments
// @access    Private/DepartmentAdmin
export const getAllDepartments = asyncHandler(async (req, res, next) => {
  try {
    const departments = await Department.findAll({
      attributes: ['id', 'short_name', 'full_name'],
      order: [['short_name', 'ASC']]
    });
    res.status(200).json({ success: true, count: departments.length, data: departments });
  } catch (error) {
    return next(error);
  }
});

// @desc      Get available faculty for allocation (supports cross-department with optional filter)
// @route     GET /api/v1/department-admin/allocation-faculty?department_id=&all=true
// @access    Private/DepartmentAdmin
export const getAllocationFaculty = asyncHandler(async (req, res, next) => {
  try {
    const myDepartmentId = req.user?.department_id;
    const { department_id, all } = req.query;

    if (!myDepartmentId) {
      return next(new ErrorResponse('Department ID not found in user', 400));
    }

    // Build where clause:
    // - If all=true (no dept filter), return all faculty across all departments
    // - If department_id is specified, filter by that specific department
    // - Default: return own department faculty only
    const where = { status: 'active', staff_type: 'teaching' };
    if (department_id && department_id !== 'all') {
      where.department_id = parseInt(department_id);
    } else if (!all || all !== 'true') {
      where.department_id = myDepartmentId;
    }

    const faculty = await Faculty.findAll({
      where,
      attributes: ['faculty_id', 'Name', 'email', 'designation', 'educational_qualification', 'department_id'],
      include: [
        {
          model: Department,
          as: 'department',
          attributes: ['id', 'short_name', 'full_name'],
        }
      ],
      order: [['department_id', 'ASC'], ['Name', 'ASC']]
    });

    console.log('[GET FACULTY] Found faculty:', faculty.length, 'filter:', where);

    res.status(200).json({
      success: true,
      count: faculty.length,
      data: faculty
    });
  } catch (error) {
    console.error('[GET FACULTY] Error:', error);
    return next(error);
  }
});

// @desc      Get available classes for allocation
// @route     GET /api/v1/department-admin/allocation-classes
// @access    Private/DepartmentAdmin
export const getAllocationClasses = asyncHandler(async (req, res, next) => {
  try {
    const departmentId = req.user?.department_id || req.user?.departmentId;
    const { semester, year, academic_year, batch } = req.query;

    console.log('[GET CLASSES] departmentId:', departmentId, 'semester:', semester, 'year:', year, 'academic_year:', academic_year, 'batch:', batch);

    const where = { status: 'active' };
    if (departmentId) {
      where.department_id = departmentId;
    } else {
      console.warn('[GET CLASSES] No departmentId found on user - returning all active classes');
    }

    if (semester) {
      const semesterNumber = parseInt(semester, 10);
      if (!Number.isNaN(semesterNumber)) {
        where.semester = semesterNumber;
      }
    } else if (year) {
      const yearNumber = parseInt(year, 10);
      if (!Number.isNaN(yearNumber)) {
        const yearSemesterMap = {
          1: [1, 2],
          2: [3, 4],
          3: [5, 6],
          4: [7, 8],
        };
        const semesters = yearSemesterMap[yearNumber];
        if (semesters) {
          where.semester = { [Op.in]: semesters };
        }
      }
    }

    if (academic_year) {
      where.academic_year = academic_year;
    }

    if (batch) {
      where.batch = batch;
    }

    const classes = await ClassModel.findAll({
      where,
      attributes: ['id', 'name', 'capacity', 'room', 'branch_department_id'],
      order: [['name', 'ASC']],
    });

    const pg = await pgDepartments();
    console.log('[GET CLASSES] Found classes:', classes.length);

    res.status(200).json({
      success: true,
      count: classes.length,
      data: classes.map((c) => ({ ...c.toJSON(), programme: isPgClass(c, pg) ? 'PG' : 'UG' }))
    });
  } catch (error) {
    console.error('[GET CLASSES] Error:', error);
    return next(error);
  }
});

// @desc      Get faculty assignments for a specific academic year and semester
// @route     GET /api/v1/department-admin/faculty-allocations/year/:academic_year/sem/:semester
// @access    Private/DepartmentAdmin
export const getFacultyAllocationsBySemester = asyncHandler(async (req, res, next) => {
  const { academic_year, semester } = req.params;
  const departmentId = req.user.department_id;

  // Get subject IDs for this department
  const subjects = await Subject.findAll({
    where: { department_id: departmentId },
    attributes: ['id']
  });

  const subjectIds = subjects.map(s => s.id);

  const allocations = await FacultySubjectAssignment.findAll({
    where: {
      academic_year,
      semester,
      subject_id: { [Op.in]: subjectIds }
    },
    include: [
      {
        model: Faculty, as: 'faculty', required: false, attributes: ['faculty_id', 'Name', 'email', 'designation', 'department_id', 'faculty_college_code'],
        include: [{ model: Department, as: 'department', required: false, attributes: ['id', 'short_name', 'full_name'] }]
      },
      { model: Subject, as: 'subject', required: true, attributes: ['id', 'subject_code', 'subject_name', 'programme', 'type', 'sem_type'] },
      { model: ClassModel, as: 'class', required: false, attributes: ['id', 'name'] }
    ],
    order: [['faculty_id', 'ASC']]
  });

  res.status(200).json({
    success: true,
    count: allocations.length,
    data: allocations
  });
});

// @desc      Get timetable allocations from CSV uploads (TimetableSimple)
// @route     GET /api/v1/department-admin/faculty-allocations/timetable-list
// @access    Private/DepartmentAdmin
export const getTimetableAllocations = asyncHandler(async (req, res, next) => {
  try {
    const { academic_year, faculty_id } = req.query;
    const departmentId = req.user?.department_id || req.user?.departmentId;

    console.log('[GET TIMETABLE ALLOCATIONS] departmentId:', departmentId, 'user:', req.user);

    if (!departmentId) {
      return res.status(400).json({
        success: false,
        error: 'Department ID not found in user'
      });
    }

    const { TimetableSimple } = models;

    // Build query where clause
    const where = {};
    if (academic_year) where.academicYear = academic_year;
    if (faculty_id) where.facultyId = faculty_id;

    // Try to get by department ID first, if that fails, try without filter
    let allocations = [];

    try {
      // Get department to find its name/code
      const department = await Department.findByPk(departmentId, {
        raw: true
      });

      if (department) {
        // Filter by department name or code
        where.department = department.name || department.short_name;
        allocations = await TimetableSimple.findAll({
          where,
          order: [['facultyName', 'ASC'], ['day', 'ASC'], ['hour', 'ASC']],
          raw: true
        });
      } else {
        console.log('[GET TIMETABLE ALLOCATIONS] Department not found for ID:', departmentId);
      }
    } catch (queryError) {
      console.error('[GET TIMETABLE ALLOCATIONS] Query error:', queryError.message);
      // Continue without department filter - may return all data
      allocations = await TimetableSimple.findAll({
        where,
        order: [['facultyName', 'ASC'], ['day', 'ASC'], ['hour', 'ASC']],
        raw: true
      }).catch(err => {
        console.error('[GET TIMETABLE ALLOCATIONS] Fallback query error:', err.message);
        return [];
      });
    }

    console.log('[GET TIMETABLE ALLOCATIONS] Found records:', allocations.length);

    // Group by faculty for display
    const groupedByFaculty = allocations.reduce((acc, alloc) => {
      const key = alloc.facultyId;
      if (!acc[key]) {
        acc[key] = {
          facultyId: alloc.facultyId,
          facultyName: alloc.facultyName,
          department: alloc.department,
          academicYear: alloc.academicYear,
          allocations: []
        };
      }
      acc[key].allocations.push({
        id: alloc.id,
        day: alloc.day,
        hour: alloc.hour,
        subject: alloc.subject,
        section: alloc.section,
        year: alloc.year
      });
      return acc;
    }, {});

    return res.status(200).json({
      success: true,
      count: allocations.length,
      data: Object.values(groupedByFaculty)
    });
  } catch (error) {
    console.error('[GET TIMETABLE ALLOCATIONS] Unexpected error:', error);
    return res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch timetable allocations'
    });
  }
});

// @desc      Update timetable allocation (subject or faculty name)
// @route     PUT /api/v1/department-admin/faculty-allocations/timetable/:id
// @access    Private/DepartmentAdmin
export const updateTimetableAllocation = asyncHandler(async (req, res, next) => {
  try {
    const { id } = req.params;
    const { facultyName, subject } = req.body;
    const { TimetableSimple } = models;
    const departmentId = req.user?.department_id || req.user?.departmentId;

    if (!id) {
      return res.status(400).json({
        success: false,
        error: 'Allocation ID is required'
      });
    }

    if (!facultyName && !subject) {
      return res.status(400).json({
        success: false,
        error: 'Please provide facultyName or subject to update'
      });
    }

    const allocation = await TimetableSimple.findByPk(id);

    if (!allocation) {
      return res.status(404).json({
        success: false,
        error: 'Allocation not found'
      });
    }

    // Verify department access (allocation.department is a string like "AIDS", us department ID)
    // For now, skip the check since TimetableSimple doesn't have department_id
    // Just update the fields

    // Update fields
    if (facultyName) allocation.facultyName = facultyName;
    if (subject) allocation.subject = subject;

    await allocation.save();

    return res.status(200).json({
      success: true,
      data: allocation.toJSON()
    });
  } catch (error) {
    console.error('[UPDATE TIMETABLE ALLOCATION] Error:', error);
    return res.status(500).json({
      success: false,
      error: error.message || 'Failed to update allocation'
    });
  }
});

export default {
  allocateSubjectToFaculty,
  getFacultyAllocations,
  getAllocationDetails,
  updateAllocation,
  deleteAllocation,
  getAllocationSubjects,
  getAllocationFaculty,
  getAllocationClasses,
  getFacultyAllocationsBySemester,
  getTimetableAllocations,
  updateTimetableAllocation
};
