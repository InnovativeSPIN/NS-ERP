import { DataTypes, Op } from 'sequelize';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const Student = (sequelize) => {
  const StudentModel = sequelize.define('Student', {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    role_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    studentId: {
      type: DataTypes.STRING(30),
      allowNull: false,
      unique: true,
    },
    rollNumber: {
      type: DataTypes.STRING(30),
      allowNull: false,
    },
    admissionNo: {
      type: DataTypes.STRING(30),
      allowNull: true,
    },
    emisNo: {
      type: DataTypes.STRING(50),
      allowNull: true,
      unique: true,
      comment: 'Education Management Information System Number'
    },
    firstName: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    lastName: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    email: {
      type: DataTypes.STRING(150),
      allowNull: true,
      unique: true,
    },
    phone: {
      type: DataTypes.STRING(20),
      allowNull: false,
    },
    photo: {
      type: DataTypes.STRING(255),
      defaultValue: 'default-student.png',
    },
    gender: {
      type: DataTypes.ENUM('male', 'female', 'other'),
      allowNull: false,
    },
    departmentId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    branch_department_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    classId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    lab_group: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    batch: {
      type: DataTypes.STRING(20),
      allowNull: false,
    },
    semester: {
      type: DataTypes.TINYINT,
      allowNull: false,
    },
    year: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    admissionDate: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    },
    // link to user account (added later via migration)
    userId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    admissionType: {
      type: DataTypes.ENUM('regular', 'lateral', 'management'),
      defaultValue: 'regular',
    },
    feeStatus: {
      type: DataTypes.ENUM('paid', 'pending', 'partial'),
      defaultValue: 'pending',
    },
    status: {
      // active, inactive, graduated, dropped, suspended
      type: DataTypes.ENUM('active', 'inactive', 'graduated', 'dropped', 'suspended'),
      defaultValue: 'active',
    },
    password: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
  }, {
    tableName: 'student_profile',
    // a student who got a Transfer Certificate is 'inactive' and drops out of every roster, count and login
    defaultScope: { where: { status: { [Op.ne]: 'inactive' } } },
    timestamps: true,
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
    hooks: {
      beforeCreate: async (student) => {
        if (student.password) {
          const salt = await bcrypt.genSalt(10);
          student.password = await bcrypt.hash(student.password, salt);
        }
        
        // Auto-assign classId if missing but demographic data exists
        if (!student.classId && student.departmentId && student.semester && student.batch) {
          try {
            const ClassModel = sequelize.models.Classes;
            const matchingClass = (await ClassModel.findAll({
              where: {
                department_id: student.departmentId,
                semester: student.semester,
                batch: student.batch,
                status: 'active'
              }
            })).find((c) => !c.branch_department_id || c.branch_department_id === student.branch_department_id);
            if (matchingClass) {
              student.classId = matchingClass.id;
            }
          } catch (err) {
            console.error('Error auto-mapping classId in Student beforeCreate:', err);
          }
        }
      },
      beforeUpdate: async (student) => {
        if (student.changed('password')) {
          const salt = await bcrypt.genSalt(10);
          student.password = await bcrypt.hash(student.password, salt);
        }
        
        // Re-assign classId if demographics changed natively
        if (student.changed('departmentId') || student.changed('semester') || student.changed('batch')) {
          try {
            const ClassModel = sequelize.models.Classes;
            const matchingClass = (await ClassModel.findAll({
              where: {
                department_id: student.departmentId,
                semester: student.semester,
                batch: student.batch,
                status: 'active'
              }
            })).find((c) => !c.branch_department_id || c.branch_department_id === student.branch_department_id);
            if (matchingClass) {
              student.classId = matchingClass.id;
            } else {
              student.classId = null; // Unmap if no matching active class exists
            }
          } catch (err) {
            console.error('Error auto-mapping classId in Student beforeUpdate:', err);
          }
        }
      },
    },
  });

  StudentModel.prototype.matchPassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
  };

  // The password hash must never leave the server in a JSON response
  StudentModel.prototype.toJSON = function () {
    const { password, ...rest } = this.get({ plain: true });
    return rest;
  };

  StudentModel.prototype.getSignedJwtToken = function (sid) {
    return jwt.sign({ id: this.id, type: 'student', sid }, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRE
    });
  };

  StudentModel.associate = (models) => {
    // Define associations here if needed
    StudentModel.belongsTo(models.Department, {
      foreignKey: 'departmentId',
      as: 'department',
    });
    StudentModel.belongsTo(models.Class, {
      foreignKey: 'classId',
      as: 'class',
    });
    // allow joining back to the user account
    StudentModel.belongsTo(models.User, {
      foreignKey: 'userId',
      as: 'user',
    });

    // One-to-one relationship with extended bio profile
    StudentModel.hasOne(models.StudentBio, {
      foreignKey: 'studentId',
      as: 'bio',
    });
  };

  StudentModel.generateStudentId = async function (batch, departmentCode) {
    // Basic format: YearPrefix + DeptCode + 3-digit random/increment
    // e.g. 21CSE001
    const year = batch ? batch.split('-')[0].substring(2) : '21';
    const dept = departmentCode ? departmentCode.substring(0, 3).toUpperCase() : 'GEN';
    const random = Math.floor(Math.random() * 900) + 100; // 100-999
    return `${year}${dept}${random}`;
  };

  return StudentModel;
};

export default Student;