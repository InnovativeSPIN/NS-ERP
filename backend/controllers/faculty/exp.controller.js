import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models } from '../../models/index.js';
import { Op } from 'sequelize';
import { createOnce, blankDatesToNull } from '../../utils/createOnce.js';

const { Faculty, FacultyExperience } = models;

// Helper to resolve faculty profile reliably
const getFacultyProfile = async (user) => {
    if (!user) return null;
    const targetId = user.faculty_id || user.facultyId || user.id;
    const orConditions = [];
    if (user.faculty_id) {
        orConditions.push({ faculty_id: user.faculty_id });
    } else if (targetId) {
        orConditions.push({ faculty_id: targetId });
    }
    if (user.faculty_college_code) {
        orConditions.push({ faculty_college_code: user.faculty_college_code });
    }
    if (user.email) {
        orConditions.push({ email: user.email });
    }
    if (orConditions.length === 0) return null;
    
    let faculty = await Faculty.findOne({
        where: { [Op.or]: orConditions },
        attributes: ['faculty_id', 'faculty_college_code', 'department_id', 'role_id', 'Name', 'email']
    });

    if (!faculty && user.email) {
        try {
            faculty = await Faculty.create({
                Name: user.name || user.Name || 'Faculty Member',
                email: user.email,
                role_id: user.role_id || 5,
                password: user.password || '$2a$10$7v59r2R3z4XWqY/r92k6eOaQG6B2d0D.uG0wK2X.y9h5G.9a.9.9',
                faculty_college_code: user.faculty_college_code || `FAC_${Date.now()}`
            });
        } catch (err) {
            console.warn('[getFacultyProfile] Auto-create faculty record failed:', err.message);
        }
    }

    return faculty;
};

// @desc      Get current faculty experience
// @route     GET /api/v1/faculty/experience
// @access    Private/Faculty
export const getMyExperience = asyncHandler(async (req, res, next) => {
    const faculty = await getFacultyProfile(req.user);

    if (!faculty) {
        return res.status(200).json({
            success: true,
            data: []
        });
    }

    const experience = await FacultyExperience.findAll({
        where: { faculty_id: faculty.faculty_id }
    });

    res.status(200).json({
        success: true,
        data: experience
    });
});

// @desc      Add new teaching experience
// @route     POST /api/v1/faculty/experience
// @access    Private/Faculty
export const addExperience = asyncHandler(async (req, res, next) => {
    const faculty = await getFacultyProfile(req.user);

    if (!faculty) {
        return next(new ErrorResponse('Faculty profile not found', 404));
    }

    const allowed = ['designation','institution_name','university','department','from_date','to_date','period','is_current'];
    const experienceData = { faculty_id: faculty.faculty_id };
    allowed.forEach(key => { if (req.body[key] !== undefined) experienceData[key] = req.body[key]; });
    
    const experience = await createOnce(FacultyExperience, experienceData);

    res.status(201).json({
        success: true,
        data: experience
    });
});

// @desc      Update experience record
// @route     PUT /api/v1/faculty/experience/:id
// @access    Private/Faculty
export const updateExperience = asyncHandler(async (req, res, next) => {
    let experience = await FacultyExperience.findByPk(req.params.id);

    if (!experience) {
        return next(new ErrorResponse(`Experience record not found with id of ${req.params.id}`, 404));
    }

    const faculty = await getFacultyProfile(req.user);

    if (!faculty || experience.faculty_id !== faculty.faculty_id) {
        return next(new ErrorResponse('Not authorized to update this record', 401));
    }

    experience = await experience.update(blankDatesToNull({ ...req.body }));

    res.status(200).json({
        success: true,
        data: experience
    });
});

// @desc      Delete teaching experience record
// @route     DELETE /api/v1/faculty/experience/:id
// @access    Private/Faculty
export const deleteExperience = asyncHandler(async (req, res, next) => {
    const experience = await FacultyExperience.findByPk(req.params.id);

    if (!experience) {
        return next(new ErrorResponse(`Record not found with id of ${req.params.id}`, 404));
    }

    const faculty = await getFacultyProfile(req.user);

    if (!faculty || experience.faculty_id !== faculty.faculty_id) {
        return next(new ErrorResponse('Not authorized to access this record', 401));
    }

    await experience.destroy();
    
    res.status(200).json({ 
        success: true, 
        message: 'Record deleted successfully',
        data: {} 
    });
});
