import { DataTypes } from 'sequelize';

/**
 * Models supporting Priority 1, 3, and 6 ERP workflows:
 * - AttendanceCorrectionRequest: faculty correction requests & HOD approval
 * - HourAlteration: standalone faculty hour alteration & substitute allocation
 * - PushNotification: unified role/user notifications including pending attendance
 */
export default (sequelize) => {
  const AttendanceCorrectionRequest = sequelize.define('AttendanceCorrectionRequest', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    department_id: { type: DataTypes.INTEGER, allowNull: false },
    class_id: { type: DataTypes.INTEGER, allowNull: false },
    subject_id: { type: DataTypes.INTEGER, allowNull: false },
    faculty_id: { type: DataTypes.INTEGER, allowNull: false },
    attendance_date: { type: DataTypes.DATEONLY, allowNull: false },
    period_slot_id: { type: DataTypes.INTEGER, allowNull: false },
    reason: { type: DataTypes.TEXT, allowNull: false },
    proposed_changes: { type: DataTypes.JSON, allowNull: false },
    status: {
      type: DataTypes.ENUM('pending', 'approved', 'rejected'),
      allowNull: false,
      defaultValue: 'pending',
    },
    reviewed_by: { type: DataTypes.INTEGER, allowNull: true },
    reviewed_at: { type: DataTypes.DATE, allowNull: true },
    review_remarks: { type: DataTypes.TEXT, allowNull: true },
  }, {
    tableName: 'attendance_correction_requests',
    timestamps: true,
  });

  AttendanceCorrectionRequest.associate = (models) => {
    AttendanceCorrectionRequest.belongsTo(models.Class, { foreignKey: 'class_id', as: 'class' });
    AttendanceCorrectionRequest.belongsTo(models.Subject, { foreignKey: 'subject_id', as: 'subject' });
    AttendanceCorrectionRequest.belongsTo(models.Faculty, { foreignKey: 'faculty_id', as: 'faculty', targetKey: 'faculty_id' });
  };

  const HourAlteration = sequelize.define('HourAlteration', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    department_id: { type: DataTypes.INTEGER, allowNull: false },
    class_id: { type: DataTypes.INTEGER, allowNull: false },
    master_id: { type: DataTypes.INTEGER, allowNull: false },
    subject_id: { type: DataTypes.INTEGER, allowNull: false },
    period_slot_id: { type: DataTypes.INTEGER, allowNull: false },
    alteration_date: { type: DataTypes.DATEONLY, allowNull: false },
    requesting_faculty_id: { type: DataTypes.INTEGER, allowNull: false },
    substitute_faculty_id: { type: DataTypes.INTEGER, allowNull: false },
    substitute_subject_id: { type: DataTypes.INTEGER, allowNull: true },
    reason: { type: DataTypes.TEXT, allowNull: false },
    substitute_status: {
      type: DataTypes.ENUM('pending', 'accepted', 'rejected'),
      allowNull: false,
      defaultValue: 'pending',
    },
    hod_status: {
      type: DataTypes.ENUM('pending', 'approved', 'rejected'),
      allowNull: false,
      defaultValue: 'pending',
    },
    reviewed_by: { type: DataTypes.INTEGER, allowNull: true },
    reviewed_at: { type: DataTypes.DATE, allowNull: true },
    review_remarks: { type: DataTypes.TEXT, allowNull: true },
    overlay_id: { type: DataTypes.INTEGER, allowNull: true },
    form_id: { type: DataTypes.INTEGER, allowNull: true }, // the staff leave form that handed this class over
  }, {
    tableName: 'hour_alterations',
    timestamps: true,
  });

  HourAlteration.associate = (models) => {
    HourAlteration.belongsTo(models.Class, { foreignKey: 'class_id', as: 'class' });
    HourAlteration.belongsTo(models.Subject, { foreignKey: 'subject_id', as: 'subject' });
    HourAlteration.belongsTo(models.Faculty, { foreignKey: 'requesting_faculty_id', as: 'requestingFaculty', targetKey: 'faculty_id' });
    HourAlteration.belongsTo(models.Faculty, { foreignKey: 'substitute_faculty_id', as: 'substituteFaculty', targetKey: 'faculty_id' });
    HourAlteration.belongsTo(models.PeriodSlot, { foreignKey: 'period_slot_id', as: 'period' });
  };

  const PushNotification = sequelize.define('PushNotification', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    recipient_type: {
      type: DataTypes.ENUM('faculty', 'department-admin', 'student', 'executiveadmin', 'superadmin', 'all', 'vice-principal', 'leave-admin', 'secretary'),
      allowNull: false,
    },
    recipient_id: { type: DataTypes.INTEGER, allowNull: true },
    department_id: { type: DataTypes.INTEGER, allowNull: true },
    category: {
      type: DataTypes.ENUM('pending_attendance', 'attendance_correction', 'attendance_approval', 'hour_alteration', 'course_plan', 'leave', 'general'),
      allowNull: false,
      defaultValue: 'general',
    },
    title: { type: DataTypes.STRING(200), allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false },
    action_url: { type: DataTypes.STRING(300), allowNull: true },
    reference_id: { type: DataTypes.INTEGER, allowNull: true },
    is_read: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    read_at: { type: DataTypes.DATE, allowNull: true },
  }, {
    tableName: 'push_notifications',
    timestamps: true,
  });

  return { AttendanceCorrectionRequest, HourAlteration, PushNotification };
};

export const ATTENDANCE_WORKFLOW_MODELS = ['AttendanceCorrectionRequest', 'HourAlteration', 'PushNotification'];
