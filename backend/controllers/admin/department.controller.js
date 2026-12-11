import ErrorResponse from '../../utils/errorResponse.js';
import asyncHandler from '../../middleware/async.js';
import { models } from '../../models/index.js';
import { linkedRecords, describeLinks } from '../../utils/linkedRecords.js';
import { Op } from 'sequelize';
import { pgDepartments } from '../../utils/pgDepartments.js';
import { setHeadOfDepartment } from '../../utils/staffChanges.js';
import { awayFaculty } from '../../utils/attendanceHours.js';
import { todayLocal } from '../../utils/dates.js';
const { Department, User, Faculty, Student } = models;

// M.E. students carry their department in branch_department_id and are not counted under the parent
const studentsOf = (dept, pg) => {
    if (dept.parent_id) return { branch_department_id: dept.id };
    const child = pg.childOf.get(dept.id);
    return { departmentId: dept.id, ...(child && { [Op.or]: [{ branch_department_id: null }, { branch_department_id: { [Op.ne]: child.id } }] }) };
};

// @desc      Get all departments
// @route     GET /api/v1/departments
// @access    Private/Admin
export const getDepartments = asyncHandler(async (req, res, next) => {
    // order by short_name since the table doesn't have a "name" column
    const departments = await Department.findAll({
        order: [['short_name', 'ASC']]
    });

    // Fetch counts for each department
    const pg = await pgDepartments();
    const departmentsWithInfo = await Promise.all(departments.map(async (dept) => {
        const staffedBy = dept.parent_id || dept.id; // an M.E. department has its parent's staff and head
        const facultyCount = await Faculty.count({ where: { department_id: staffedBy, status: ['active', 'on_leave'] } });
        const studentCount = await Student.count({ where: studentsOf(dept, pg) });
        const hod = await Faculty.findOne({ where: { department_id: staffedBy, role_id: 7 }, attributes: ['faculty_id', 'Name'] });

        return {
            ...dept.toJSON(),
            name: dept.short_name || dept.full_name,
            code: dept.short_name,
            parentName: departments.find((d) => d.id === dept.parent_id)?.short_name || null,
            hodId: hod?.faculty_id || null,
            headOfDepartment: hod?.Name || 'Not Assigned',
            hodCount: hod ? 1 : 0,
            facultyCount: facultyCount,
            studentCount: studentCount
        };
    }));

    res.status(200).json({
        success: true,
        count: departmentsWithInfo.length,
        data: departmentsWithInfo
    });
});

// @desc      Get single department
// @route     GET /api/v1/departments/:id
// @access    Private/Admin
export const getDepartment = asyncHandler(async (req, res, next) => {
    const department = await Department.findByPk(req.params.id);

    if (!department) {
        return next(new ErrorResponse(`Department not found with id of ${req.params.id}`, 404));
    }

    const facultyCount = await Faculty.count({ where: { department_id: department.id, status: ['active', 'on_leave'] } });
    const studentCount = await Student.count({ where: { departmentId: department.id } });
    const hod = await Faculty.findOne({ where: { department_id: department.id, role_id: 7 }, attributes: ['Name'] });

    res.status(200).json({
        success: true,
        data: {
            ...department.toJSON(),
            name: department.short_name || department.full_name,
            headOfDepartment: hod?.Name || 'Not Assigned',
            hodCount: hod ? 1 : 0,
            facultyCount: facultyCount,
            studentCount: studentCount
        }
    });
});

const buildDepartmentPayload = (body = {}) => {
    const shortName = (body.code ?? body.short_name ?? '').toString().trim();
    const fullName = (body.name ?? body.full_name ?? '').toString().trim();
    return {
        short_name: shortName,
        full_name: fullName
    };
};

// @desc      Create department
// @route     POST /api/v1/departments
// @access    Private/Admin
export const createDepartment = asyncHandler(async (req, res, next) => {
    const payload = buildDepartmentPayload(req.body);
    if (!payload.short_name || !payload.full_name) {
        return next(new ErrorResponse('Department code and name are required', 400));
    }

    const department = await Department.create(payload);

    res.status(201).json({
        success: true,
        data: department
    });
});

// @desc      Update department
// @route     PUT /api/v1/departments/:id
// @access    Private/Admin
export const updateDepartment = asyncHandler(async (req, res, next) => {
    const payload = buildDepartmentPayload(req.body);
    if (!payload.short_name || !payload.full_name) {
        return next(new ErrorResponse('Department code and name are required', 400));
    }

    const department = await Department.findByPk(req.params.id);

    if (!department) {
        return next(new ErrorResponse(`Department not found with id of ${req.params.id}`, 404));
    }

    await department.update(payload);

    res.status(200).json({
        success: true,
        data: department
    });
});

// @desc      Delete department
// @route     DELETE /api/v1/departments/:id
// @access    Private/Admin
export const deleteDepartment = asyncHandler(async (req, res, next) => {
    const department = await Department.findByPk(req.params.id);

    if (!department) {
        return next(new ErrorResponse(`Department not found with id of ${req.params.id}`, 404));
    }

    const links = await linkedRecords('department', department.id);
    if (links.length) {
        return next(new ErrorResponse(`${department.short_name} cannot be deleted while it still has ${describeLinks(links)}. Move or remove these first.`, 409));
    }

    await department.destroy();

    res.status(200).json({
        success: true,
        data: {}
    });
});

// @desc      Appoint, replace or remove the head of a department
// @route     PUT /api/v1/departments/:id/hod   body: { faculty_id } (null leaves it vacant)
// @access    Private/SuperAdmin
export const setDepartmentHod = asyncHandler(async (req, res, next) => {
    const department = await Department.findByPk(req.params.id);
    if (!department) {
        return next(new ErrorResponse(`Department not found with id of ${req.params.id}`, 404));
    }
    if (department.parent_id) {
        return next(new ErrorResponse(`${department.short_name} has the head of its parent department. Change it there.`, 400));
    }
    const head = await setHeadOfDepartment(department.id, req.body.faculty_id || null);
    res.status(200).json({ success: true, data: { headOfDepartment: head?.Name || null } });
});

// @desc      Get department statistics
// @route     GET /api/v1/departments/statistics
// @access    Private/DepartmentAdmin
export const getDepartmentStatistics = asyncHandler(async (req, res, next) => {
    // Get department ID from logged in user
    const departmentId = req.user.department_id || req.user.departmentId || (req.user.department && req.user.department.id);

    // Pending approvals, attendance and syllabus come from the Leave and Reports pages' own endpoints
    const data = { totalStudents: 0, totalFaculty: 0, facultyOnLeave: 0, activeProjects: 0 };
    if (departmentId) {
        const [totalStudents, staff, away, activeProjects] = await Promise.all([
            Student.count({ where: { departmentId } }),
            Faculty.findAll({ where: { department_id: departmentId, status: ['active', 'on_leave'] }, attributes: ['faculty_id'], raw: true }),
            awayFaculty(todayLocal()),
            models.StudentProject.count({
                where: { status: 'in-progress', approvalStatus: { [Op.ne]: 'rejected' } },
                include: [{ model: Student, as: 'student', where: { departmentId }, attributes: [] }],
            }),
        ]);
        Object.assign(data, {
            totalStudents,
            totalFaculty: staff.length,
            facultyOnLeave: staff.filter((f) => away.has(Number(f.faculty_id))).length,
            activeProjects,
        });
    }

    res.status(200).json({ success: true, data });
});
