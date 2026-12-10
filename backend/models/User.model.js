import { DataTypes } from 'sequelize';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const User = (sequelize) => {
  const UserModel = sequelize.define('User', {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    name: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    email: {
      type: DataTypes.STRING(150),
      allowNull: false,
      unique: true,
    },
    password: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    role_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'roles',
        key: 'role_id'
      }
    },
    designation: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    phone: {
      type: DataTypes.STRING(20),
      allowNull: true,
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    avatar: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },
    department_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'departments',
        key: 'id'
      }
    },
  }, {
    tableName: 'users',
    timestamps: true,
    validate: {
      oneSuperAdmin() {
        if (Number(this.role_id) === 2 && String(this.email).toLowerCase() !== 'superadmin@nscet.org') {
          throw new Error('superadmin@nscet.org is the only Super Admin account');
        }
      },
    },
    hooks: {
      beforeCreate: async (user) => {
        if (user.password) {
          const salt = await bcrypt.genSalt(10);
          user.password = await bcrypt.hash(user.password, salt);
        }
      },
      beforeUpdate: async (user) => {
        if (user.changed('password')) {
          const salt = await bcrypt.genSalt(10);
          user.password = await bcrypt.hash(user.password, salt);
        }
      },
    },
  });

  UserModel.prototype.matchPassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
  };

  UserModel.prototype.getSignedJwtToken = function (sid) {
    return jwt.sign(
      { 
        id: this.id,
        sid,
        department_id: this.department_id
      }, 
      process.env.JWT_SECRET, 
      { expiresIn: process.env.JWT_EXPIRE }
    );
  };

  UserModel.associate = (models) => {
    UserModel.belongsTo(models.Role, { foreignKey: 'role_id', targetKey: 'role_id', as: 'role' });
    UserModel.belongsTo(models.Department, { foreignKey: 'department_id', as: 'department' });
    UserModel.hasMany(models.Announcement, {
      foreignKey: 'createdById',
      as: 'announcements'
    });
    // if a user is a student, link to profile
    UserModel.hasOne(models.Student, {
      foreignKey: 'userId',
      as: 'student'
    });
  };

  return UserModel;
};

export default User;