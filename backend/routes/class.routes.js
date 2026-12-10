import express from 'express';
import { Op } from 'sequelize';
import { protect, authorize } from '../middleware/auth.js';
import { models } from '../models/index.js';
import asyncHandler from '../middleware/async.js';
import ErrorResponse from '../utils/errorResponse.js';
import { getAllClasses, getClass, createClass, updateClass, deleteClass } from '../controllers/admin/class.controller.js';

const { Class: ClassModel, Department } = models;

const router = express.Router();

// All routes require authentication
router.use(protect);

// @route   GET /api/v1/classes
// @desc    Get all classes (for general use in forms/dropdowns) 
// @access  Private
const getClasses = asyncHandler(async (req, res, next) => {
  const { department_id, semester, year, academic_year, batch } = req.query;

  let where = {};
  
  // If user has department_id in their profile, filter by it
  if (req.user.department_id) {
    where.department_id = req.user.department_id;
  } else if (department_id) {
    where.department_id = department_id;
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
    include: [
      {
        model: Department,
        as: 'department',
        attributes: ['id', 'short_name', 'full_name']
      }
    ],
    attributes: ['id', 'name', 'room', 'capacity', 'branch_department_id'],
    order: [['name', 'ASC']]
  });

  // Disable caching for API responses
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');

  res.status(200).json({
    success: true,
    count: classes.length,
    data: classes
  });
});

// @route   GET /api/v1/classes/:id
// @desc    Get single class
// @access  Private
const getClassDetail = asyncHandler(async (req, res, next) => {
  const classRecord = await ClassModel.findByPk(req.params.id, {
    include: [
      {
        model: Department,
        as: 'department',
        attributes: ['id', 'short_name', 'full_name']
      }
    ]
  });

  if (!classRecord) {
    return next(new ErrorResponse('Class not found', 404));
  }

  res.status(200).json({
    success: true,
    data: classRecord
  });
});

// Admin routes for CRUD operations; only these roles may change classes
const managers = authorize('superadmin', 'super-admin', 'academicadmin');
router.route('/')
  .get(getAllClasses)
  .post(managers, createClass);

router.route('/:id')
  .get(getClass)
  .put(managers, updateClass)
  .delete(managers, deleteClass);

// General routes for dropdowns/forms (same endpoints but for general users)
router.route('/general/list')
  .get(getClasses);

router.route('/general/:id')
  .get(getClassDetail);

export default router;