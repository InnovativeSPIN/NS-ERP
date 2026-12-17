import { pgDepartments } from '../../utils/pgDepartments.js';
import { placeClass } from '../../utils/firstYear.js';
import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models, sequelize } from '../../models/index.js';
import { Op } from 'sequelize';
import { linkedRecords, describeLinks } from '../../utils/linkedRecords.js';

const { Class, Department } = models;

// @desc      Get all classes
// @route     GET /api/v1/admin/classes
// @access    Private/Admin
export const getAllClasses = asyncHandler(async (req, res, next) => {
  const { department_id } = req.query;
  let where = {};
  if (department_id) {
    where.department_id = department_id;
  }
  // an HOD gets their own department's classes (first years are S&H's)
  if (req.user.role === 'department-admin') where.department_id = req.user.department_id;
  // timetable viewers list only the classes whose timetable is activated
  if (req.query.active_timetable) {
    where.id = { [Op.in]: sequelize.literal("(SELECT class_id FROM timetable_master WHERE status = 'active')") };
  }

  const classes = await Class.findAll({
    where,
    include: [
      {
        model: Department,
        as: 'department',
        attributes: ['id', 'short_name', 'full_name']
      }
    ],
    order: [['name', 'ASC']]
  });

  res.status(200).json({
    success: true,
    count: classes.length,
    data: classes
  });
});

// @desc      Get single class
// @route     GET /api/v1/admin/classes/:id
// @access    Private/Admin
export const getClass = asyncHandler(async (req, res, next) => {
  const classRecord = await Class.findByPk(req.params.id, {
    include: [
      {
        model: Department,
        as: 'department',
        attributes: ['id', 'short_name', 'full_name']
      }
    ]
  });

  if (!classRecord) {
    return next(new ErrorResponse(`Class not found with id of ${req.params.id}`, 404));
  }

  res.status(200).json({
    success: true,
    data: classRecord
  });
});

// @desc      Create class
// @route     POST /api/v1/admin/classes
// @access    Private/Admin
export const createClass = asyncHandler(async (req, res, next) => {
  const { name, room, department_id, capacity, status, batch, semester, academic_year, section, branch_department_id } = req.body;

  // Validate required fields
  if (!name) {
    return next(new ErrorResponse('Class name is required', 400));
  }

  if (!department_id) {
    return next(new ErrorResponse('Department is required', 400));
  }

  // Check if class already exists
  const existingClass = await Class.findOne({
    where: { name }
  });

  if (existingClass) {
    return next(new ErrorResponse('Class with this name already exists', 409));
  }

  const pg = (await pgDepartments()).byId.get(Number(department_id));

  const classRecord = await Class.create({
    name,
    room,
    department_id: pg ? pg.parent_id : department_id,
    capacity,
    status: status || 'active',
    batch,
    semester,
    academic_year,
    section,
    branch_department_id: pg ? pg.id : branch_department_id || null,
    ...(!pg && await placeClass({ name, department_id, semester, batch }))
  });

  res.status(201).json({
    success: true,
    data: classRecord
  });
});

// @desc      Update class
// @route     PUT /api/v1/admin/classes/:id
// @access    Private/Admin
export const updateClass = asyncHandler(async (req, res, next) => {
  const { name, room, department_id, capacity, status, batch, semester, academic_year, section, branch_department_id } = req.body;

  // Check if class exists
  const classRecord = await Class.findByPk(req.params.id);

  if (!classRecord) {
    return next(new ErrorResponse(`Class not found with id of ${req.params.id}`, 404));
  }

  // Check if updated name already exists (excluding current class)
  if (name && name !== classRecord.name) {
    const existingClass = await Class.findOne({
      where: { name }
    });

    if (existingClass) {
      return next(new ErrorResponse('Class with this name already exists', 409));
    }
  }

  const updatedClass = await classRecord.update({
    name: name || classRecord.name,
    room: room !== undefined ? room : classRecord.room,
    department_id: department_id || classRecord.department_id,
    capacity: capacity !== undefined ? capacity : classRecord.capacity,
    status: status || classRecord.status,
    batch: batch !== undefined ? batch : classRecord.batch,
    semester: semester !== undefined ? semester : classRecord.semester,
    academic_year: academic_year || classRecord.academic_year,
    section: section || classRecord.section,
    ...(await placeClass({
      name: name || classRecord.name,
      department_id: department_id || classRecord.department_id,
      semester: semester !== undefined ? semester : classRecord.semester,
      batch: batch !== undefined ? batch : classRecord.batch,
      branch_department_id: classRecord.branch_department_id
    }))
  });

  res.status(200).json({
    success: true,
    data: updatedClass
  });
});

// @desc      Delete class
// @route     DELETE /api/v1/admin/classes/:id
// @access    Private/Admin
export const deleteClass = asyncHandler(async (req, res, next) => {
  const classRecord = await Class.findByPk(req.params.id);

  if (!classRecord) {
    return next(new ErrorResponse(`Class not found with id of ${req.params.id}`, 404));
  }

  const links = await linkedRecords('class', classRecord.id);
  if (links.length) {
    return next(new ErrorResponse(`${classRecord.name} cannot be deleted while it still has ${describeLinks(links)}. Move or remove these first, or set the class to Inactive.`, 409));
  }

  await classRecord.destroy();

  res.status(200).json({
    success: true,
    data: {}
  });
});
