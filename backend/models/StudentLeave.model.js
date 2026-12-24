import { DataTypes } from 'sequelize';
import ErrorResponse from '../utils/errorResponse.js';

const StudentLeave = (sequelize) => {
    const StudentLeaveModel = sequelize.define('StudentLeave', {
        id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
        studentId: { type: DataTypes.INTEGER, allowNull: false },
        classId: { type: DataTypes.INTEGER, allowNull: true },
        leaveType: {
            type: DataTypes.ENUM('Medical', 'Casual', 'On-Duty', 'Special', 'Other', 'Leave', 'Personal', 'Earned'),
            defaultValue: 'Casual',
            allowNull: false
        },
        leaveSubType: {
            type: DataTypes.STRING(100),
            allowNull: true
        },
        attachment: {
            type: DataTypes.STRING(255),
            allowNull: true,
            // the website used to save only the file's name; every screen gets the full address
            get() {
                const file = this.getDataValue('attachment');
                return file && !/[\\/]/.test(file) ? `/uploads/students/${file}` : file;
            }
        },
        startDate: { type: DataTypes.DATEONLY, allowNull: false },
        endDate: { type: DataTypes.DATEONLY, allowNull: false },
        totalDays: { type: DataTypes.DECIMAL(4, 1), allowNull: false },
        reason: { type: DataTypes.TEXT, allowNull: false },
        // Multi-level approval fields
        overall_status: {
            type: DataTypes.ENUM('pending', 'approved', 'rejected', 'cancelled'),
            defaultValue: 'pending',
        },
        submitted_to: {
            type: DataTypes.ENUM('Class Incharge', 'Faculty Advisor', 'HOD'),
            defaultValue: 'Class Incharge',
        },
        // Approval tracking: mentor, then class incharge, then HOD
        mentor_approval_status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'approved' },
        mentor_id: { type: DataTypes.INTEGER, allowNull: true },
        mentor_remarks: { type: DataTypes.TEXT, allowNull: true },
        mentor_approval_date: { type: DataTypes.DATE, allowNull: true },
        class_incharge_approval_status: {
            type: DataTypes.ENUM('pending', 'approved', 'rejected'),
            defaultValue: 'pending',
        },
        class_incharge_id: { type: DataTypes.INTEGER, allowNull: true },
        class_incharge_remarks: { type: DataTypes.TEXT, allowNull: true },
        class_incharge_approval_date: { type: DataTypes.DATE, allowNull: true },
        
        department_admin_approval_status: {
            type: DataTypes.ENUM('pending', 'approved', 'rejected'),
            defaultValue: 'pending',
        },
        department_admin_id: { type: DataTypes.INTEGER, allowNull: true },
        department_admin_remarks: { type: DataTypes.TEXT, allowNull: true },
        department_admin_approval_date: { type: DataTypes.DATE, allowNull: true },
        // the student asks the HOD to cancel an approved leave; it stays approved until the HOD agrees
        cancel_status: { type: DataTypes.STRING(10), allowNull: true }, // requested | approved | refused
        cancel_reason: { type: DataTypes.TEXT, allowNull: true },
        cancel_remarks: { type: DataTypes.TEXT, allowNull: true },
        cancel_requested_at: { type: DataTypes.DATE, allowNull: true },
        cancel_decided_at: { type: DataTypes.DATE, allowNull: true },
    }, {
        tableName: 'student_leaves',
        timestamps: true
    });

    // Mentor first, then the class incharge, then the HOD. Set here so every way of applying or approving follows it.
    StudentLeaveModel.addHook('beforeCreate', async (leave) => {
        const mentor = await sequelize.models.MentorAllocation.findOne({ where: { student_id: leave.studentId, status: 'active' }, order: [['id', 'DESC']] });
        leave.mentor_id = mentor?.faculty_id || null;
        leave.mentor_approval_status = mentor ? 'pending' : 'approved';
        leave.class_incharge_approval_status = 'pending';
        // the class's own incharge; the timetable's coordinator only where none is assigned
        const incharge = await sequelize.models.ClassIncharge.findOne({ where: { class_id: leave.classId || 0, status: 'active' }, order: [['id', 'DESC']] });
        if (incharge) leave.class_incharge_id = incharge.faculty_id;
    });
    StudentLeaveModel.addHook('beforeUpdate', (leave) => {
        if (leave.changed('class_incharge_approval_status') && leave.mentor_approval_status !== 'approved') {
            throw new ErrorResponse('The mentor has not approved this leave yet', 400);
        }
    });

    StudentLeaveModel.associate = (models) => {
        StudentLeaveModel.belongsTo(models.Student, { foreignKey: 'studentId', as: 'student' });
        StudentLeaveModel.belongsTo(models.Class, { foreignKey: 'classId', as: 'class' });
        StudentLeaveModel.belongsTo(models.Faculty, { 
            foreignKey: 'class_incharge_id', 
            as: 'classInchargeApprover',
            targetKey: 'faculty_id'
        });
        StudentLeaveModel.belongsTo(models.Faculty, { foreignKey: 'mentor_id', as: 'mentorApprover', targetKey: 'faculty_id', constraints: false });
        StudentLeaveModel.belongsTo(models.Faculty, { 
            foreignKey: 'department_admin_id', 
            as: 'deptAdminApprover',
            targetKey: 'faculty_id'
        });
    };

    return StudentLeaveModel;
};

export default StudentLeave;
