import { pgDepartments, programmeOf } from '../../utils/pgDepartments.js';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models, sequelize } from '../../models/index.js';
import { Op } from 'sequelize';
import { oldSubjectSql } from '../../utils/pastRecords.js';

const { SubjectClassMapping, Subject, Class, Department } = models;

// Credits and subject type belong to the subject itself; the HOD can set them from the mapping form.
const SUBJECT_TYPE_CHOICES = ['Theory', 'Theory+Practical', 'Project'];

// Returns the changes to make to the subject (checked before anything is written).
const subjectChanges = (subject, body, departmentId) => {
  const changes = {};
  const { credits, subject_type: type } = body;
  if (credits !== undefined && credits !== null && credits !== '') {
    const value = Number(credits);
    if (!Number.isFinite(value) || value < 0 || value > 20) throw new ErrorResponse('Credits must be a number from 0 to 20', 400);
    if (value !== Number(subject.credits)) changes.credits = value;
  }
  if (type && type !== subject.type) {
    if (!SUBJECT_TYPE_CHOICES.includes(type)) throw new ErrorResponse('Subject type must be Theory, Theory cum Lab or Project', 400);
    changes.type = type;
  }
  if (Object.keys(changes).length && subject.department_id !== departmentId) {
    throw new ErrorResponse('Credits and type of a subject from another department can only be changed by that department', 403);
  }
  return changes;
};

// @desc      Get all subject-class mappings for a department
// @route     GET /api/v1/department-admin/subject-class-mappings
// @access    Private/DepartmentAdmin
export const getMappings = asyncHandler(async (req, res, next) => {
  const { semester, academic_year, class_id, period } = req.query;
  const departmentId = req.user?.department_id;

  if (!departmentId) {
    return next(new ErrorResponse('Department ID not found in user', 400));
  }

  const where = { department_id: departmentId };
  if (period !== 'all') where.status = 'active'; // retired mappings are history

  // Filter by class_id if provided
  if (class_id && class_id !== 'undefined' && class_id !== 'null') {
    where.class_id = parseInt(class_id);
  }

  if (semester && semester !== 'undefined' && semester !== 'null') {
    const semNumber = parseInt(semester);
    if (!Number.isNaN(semNumber)) {
      where.semester = semNumber;
    }
  }

  if (academic_year && academic_year !== 'undefined' && academic_year !== 'null') {
    // Allow partial year input (e.g. "2025") to match "2025-2026"
    if (academic_year.includes('-')) {
      where.academic_year = academic_year;
    } else {
      where.academic_year = { [Op.like]: `${academic_year}%` };
    }
  }

  console.log('[GET MAPPINGS] where', where);

  // an unallocated row left behind by an allocation saved under a later academic year is not listed
  if (period !== 'all') {
    where[Op.and] = [sequelize.literal(`NOT (
      NOT EXISTS (SELECT 1 FROM faculty_subject_assignments a
        WHERE a.subject_id = SubjectClassMapping.subject_id AND a.class_id = SubjectClassMapping.class_id
          AND a.academic_year = SubjectClassMapping.academic_year AND a.status = 'active')
      AND EXISTS (SELECT 1 FROM faculty_subject_assignments a
        WHERE a.subject_id = SubjectClassMapping.subject_id AND a.class_id = SubjectClassMapping.class_id
          AND a.semester = SubjectClassMapping.semester
          AND a.academic_year > SubjectClassMapping.academic_year AND a.status = 'active'))`)];
  }

  const mappings = await SubjectClassMapping.findAll({
    where,
    include: [
      {
        model: Subject,
        as: 'subject',
        attributes: ['id', 'subject_name', 'subject_code', 'credits', 'programme', 'type', 'department_id'],
        // mappings of past (archived) subjects are kept but only listed with ?period=all
        required: true,
        ...(period === 'all' ? {} : { where: { [Op.and]: [sequelize.literal(`NOT ${oldSubjectSql('subject')}`)] } })
      },
      {
        model: Class,
        as: 'class',
        attributes: ['id', 'name', 'semester', 'branch_department_id']
      },
      {
        model: Department,
        as: 'department',
        attributes: ['id', 'short_name', 'full_name']
      }
    ],
    order: [['semester', 'ASC'], ['academic_year', 'DESC']]
  });

  // Transform response to match frontend expectations
  const pg = await pgDepartments();
  const transformedMappings = mappings.map(mapping => {
    const data = mapping.toJSON();
    if (data.subject) {
      data.subject.programme = programmeOf(data, pg);
      data.subject = {
        id: data.subject.id,
        name: data.subject.subject_name,
        code: data.subject.subject_code,
        programme: data.subject.programme,
        credits: data.subject.credits,
        type: data.subject.type,
        department_id: data.subject.department_id
      };
    }
    return data;
  });

  res.status(200).json({
    success: true,
    count: transformedMappings.length,
    data: transformedMappings
  });
});

// @desc      Get single subject-class mapping
// @route     GET /api/v1/department-admin/subject-class-mappings/:id
// @access    Private/DepartmentAdmin
export const getMapping = asyncHandler(async (req, res, next) => {
  const mapping = await SubjectClassMapping.findByPk(req.params.id, {
    include: [
      {
        model: Subject,
        as: 'subject',
        attributes: ['id', 'subject_name', 'subject_code', 'credits', 'programme']
      },
      {
        model: Class,
        as: 'class',
        attributes: ['id', 'name', 'semester']
      }
    ]
  });

  if (!mapping) {
    return next(new ErrorResponse(`Mapping not found with id of ${req.params.id}`, 404));
  }

  if (mapping.department_id !== req.user.department_id) {
    return next(new ErrorResponse('Not authorized to access this mapping', 403));
  }

  // Transform response to match frontend expectations
  const data = mapping.toJSON();
  if (data.subject) {
    data.subject = {
      id: data.subject.id,
      name: data.subject.subject_name,
      code: data.subject.subject_code,
      programme: data.subject.programme,
      credits: data.subject.credits
    };
  }

  res.status(200).json({
    success: true,
    data
  });
});

// @desc      Create subject-class mapping
// @route     POST /api/v1/department-admin/subject-class-mappings
// @access    Private/DepartmentAdmin
export const createMapping = asyncHandler(async (req, res, next) => {
  const { subject_id, class_id, semester, academic_year, is_core, status } = req.body;
  const departmentId = req.user.department_id;

  // Validate required fields
  if (!subject_id || !class_id || !semester || !academic_year) {
    return next(new ErrorResponse('Subject ID, Class ID, Semester, and Academic Year are required', 400));
  }

  // Verify subject belongs to department OR is available to all departments
  const subject = await Subject.findByPk(subject_id);
  if (!subject || (subject.department_id !== departmentId && !subject.available_to_all_departments)) {
    return next(new ErrorResponse('Subject not found or does not belong to your department', 404));
  }

  // Verify class belongs to department
  const classRecord = await Class.findByPk(class_id);
  if (!classRecord || classRecord.department_id !== departmentId) {
    return next(new ErrorResponse('Class not found or does not belong to your department', 404));
  }

  // Check if mapping already exists
  const existingMapping = await SubjectClassMapping.findOne({
    where: {
      subject_id,
      class_id,
      semester,
      academic_year,
      department_id: departmentId
    }
  });

  if (existingMapping && existingMapping.status === 'active') {
    return next(new ErrorResponse('This subject-class mapping already exists for this semester and academic year', 409));
  }

  const changes = subjectChanges(subject, req.body, departmentId);

  // a retired mapping for the same class and term is switched back on (one row per term)
  const mapping = existingMapping ? await existingMapping.update({
    is_core: is_core !== undefined ? is_core : true,
    status: status || 'active'
  }) : await SubjectClassMapping.create({
    subject_id,
    class_id,
    department_id: departmentId,
    semester,
    academic_year,
    is_core: is_core !== undefined ? is_core : true,
    status: status || 'active'
  });
  if (Object.keys(changes).length) await subject.update(changes);

  const createdMapping = await SubjectClassMapping.findByPk(mapping.id, {
    include: [
      {
        model: Subject,
        as: 'subject',
        attributes: ['id', 'subject_name', 'subject_code', 'credits', 'programme']
      },
      {
        model: Class,
        as: 'class',
        attributes: ['id', 'name', 'semester']
      }
    ]
  });

  // Transform response to match frontend expectations
  const responseData = createdMapping.toJSON();
  if (responseData.subject) {
    responseData.subject = {
      id: responseData.subject.id,
      name: responseData.subject.subject_name,
      code: responseData.subject.subject_code,
      programme: responseData.subject.programme,
      credits: responseData.subject.credits
    };
  }

  res.status(201).json({
    success: true,
    data: responseData
  });
});

// @desc      Update subject-class mapping
// @route     PUT /api/v1/department-admin/subject-class-mappings/:id
// @access    Private/DepartmentAdmin
export const updateMapping = asyncHandler(async (req, res, next) => {
  const { is_core, status } = req.body;

  const mapping = await SubjectClassMapping.findByPk(req.params.id);

  if (!mapping) {
    return next(new ErrorResponse(`Mapping not found with id of ${req.params.id}`, 404));
  }

  if (mapping.department_id !== req.user.department_id) {
    return next(new ErrorResponse('Not authorized to update this mapping', 403));
  }

  const subject = await Subject.findByPk(mapping.subject_id);
  const changes = subject ? subjectChanges(subject, req.body, req.user.department_id) : {};
  if (Object.keys(changes).length) await subject.update(changes);

  const updatedMapping = await mapping.update({
    is_core: is_core !== undefined ? is_core : mapping.is_core,
    status: status || mapping.status
  });

  res.status(200).json({
    success: true,
    data: updatedMapping
  });
});

// @desc      Delete subject-class mapping
// @route     DELETE /api/v1/department-admin/subject-class-mappings/:id
// @access    Private/DepartmentAdmin
export const deleteMapping = asyncHandler(async (req, res, next) => {
  const mapping = await SubjectClassMapping.findByPk(req.params.id);

  if (!mapping) {
    return next(new ErrorResponse(`Mapping not found with id of ${req.params.id}`, 404));
  }

  if (mapping.department_id !== req.user.department_id) {
    return next(new ErrorResponse('Not authorized to delete this mapping', 403));
  }

  await mapping.destroy();

  res.status(200).json({
    success: true,
    data: {}
  });
});

// @desc      Get unmapped subjects for a class
// @route     GET /api/v1/department-admin/subject-class-mappings/unmapped/subjects/:classId
// @access    Private/DepartmentAdmin
export const getUnmappedSubjects = asyncHandler(async (req, res, next) => {
  const { classId } = req.params;
  const { semester, academic_year } = req.query;
  const departmentId = req.user.department_id;

  // Build where clause for subjects - include both department-specific and cross-department subjects
  const subjectWhere = {
    [Op.or]: [
      { department_id: departmentId },
      { available_to_all_departments: true }
    ]
  };
  if (semester) {
    subjectWhere.semester = parseInt(semester);
  }

  // Get all subjects for the department and semester
  const allSubjects = await Subject.findAll({
    where: subjectWhere,
    attributes: ['id', 'subject_code', 'subject_name']
  });

  // Get already mapped subjects
  const mappingWhere = {
    class_id: classId,
    department_id: departmentId,
    status: 'active'
  };
  if (semester) {
    mappingWhere.semester = parseInt(semester);
  }
  if (academic_year) {
    mappingWhere.academic_year = academic_year;
  }

  const mappedSubjects = await SubjectClassMapping.findAll({
    where: mappingWhere,
    attributes: ['subject_id']
  });

  const mappedSubjectIds = mappedSubjects.map(m => m.subject_id);

  // Filter unmapped subjects and transform
  const unmappedSubjects = allSubjects
    .filter(s => !mappedSubjectIds.includes(s.id))
    .map(subject => ({
      id: subject.id,
      code: subject.subject_code,
      programme: subject.programme,
      name: subject.subject_name
    }));

  res.status(200).json({
    success: true,
    count: unmappedSubjects.length,
    data: unmappedSubjects
  });
});
