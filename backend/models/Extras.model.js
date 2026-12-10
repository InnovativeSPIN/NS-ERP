// Tables behind screens that previously had no backend: placement, discipline, queries, exams, audit, backups.
import { DataTypes as T } from 'sequelize';

const str = (n = 255) => ({ type: T.STRING(n), allowNull: true });
const req = (n = 255) => ({ type: T.STRING(n), allowNull: false });
const id = { type: T.INTEGER, primaryKey: true, autoIncrement: true };
const int = { type: T.INTEGER, allowNull: true };

const define = (sequelize, name, tableName, fields, associate) => {
  // copy each column definition: sequelize mutates the objects it is given
  const attrs = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { ...v }]));
  const model = sequelize.define(name, attrs, { tableName });
  if (associate) model.associate = (models) => associate(model, models);
  return model;
};

export default (sequelize) => ({
  PlacementDrive: define(sequelize, 'PlacementDrive', 'placement_drives', {
    id, company_name: req(150), position: req(150), package: req(50), date: { type: T.DATEONLY }, description: { type: T.TEXT },
    department_id: int, students_placed: { type: T.INTEGER, defaultValue: 0 }, created_by: int,
  }),
  DisciplinaryRecord: define(sequelize, 'DisciplinaryRecord', 'disciplinary_records', {
    id, studentId: { type: T.INTEGER, allowNull: false }, recordDate: { type: T.DATEONLY, defaultValue: T.NOW },
    type: { type: T.ENUM('warning', 'suspension', 'fine', 'counseling'), defaultValue: 'warning' },
    description: { type: T.TEXT, allowNull: false }, actionTaken: { type: T.TEXT }, staffRemarks: { type: T.TEXT },
    issuedByFacultyId: int, resolved: { type: T.BOOLEAN, defaultValue: false }, resolvedDate: { type: T.DATEONLY },
  }, (m, models) => m.belongsTo(models.Faculty, { foreignKey: 'issuedByFacultyId', as: 'issuedBy' })),
  StudentQuery: define(sequelize, 'StudentQuery', 'student_queries', {
    id, studentId: { type: T.INTEGER, allowNull: false }, facultyId: { type: T.INTEGER, allowNull: false }, subject: req(200),
    message: { type: T.TEXT, allowNull: false }, reply: { type: T.TEXT }, status: { type: T.ENUM('pending', 'replied'), defaultValue: 'pending' }, repliedAt: { type: T.DATE },
  }, (m, models) => m.belongsTo(models.Student, { foreignKey: 'studentId', as: 'student' })),
  InvigilationDuty: define(sequelize, 'InvigilationDuty', 'invigilation_duties', {
    id, facultyId: { type: T.INTEGER, allowNull: false }, date: { type: T.DATEONLY, allowNull: false }, time: req(50), hall: req(100), exam: req(200), department: str(50),
  }),
  QuestionPaper: define(sequelize, 'QuestionPaper', 'question_papers', {
    id, facultyId: { type: T.INTEGER, allowNull: false }, subject: req(255), code: req(20), semester: str(10), uploadedOn: { type: T.DATEONLY },
    status: { type: T.ENUM('pending', 'uploaded', 'approved'), defaultValue: 'pending' },
  }),
  AuditLog: define(sequelize, 'AuditLog', 'audit_logs', {
    id, timestamp: { type: T.DATE, defaultValue: T.NOW }, user_name: str(150), role: str(50), module: str(80), action: str(150),
    details: { type: T.TEXT }, ip_address: str(60), severity: { type: T.ENUM('Low', 'Medium', 'High', 'Critical'), defaultValue: 'Low' },
  }),
  BackupRecord: define(sequelize, 'BackupRecord', 'backup_records', {
    id, name: req(200), type: req(50), sizeMb: { type: T.DECIMAL(10, 2), defaultValue: 0 }, status: { type: T.ENUM('Success', 'Failed'), defaultValue: 'Success' }, createdBy: str(150),
  }),
  SystemSetting: define(sequelize, 'SystemSetting', 'system_settings', { key: { type: T.STRING(80), primaryKey: true }, value: { type: T.JSON } }),
  // One filled-in course plan format per faculty member, subject, class and semester.
  // The lesson plan rows themselves stay in course_lesson_plans.
  CoursePlanDocument: define(sequelize, 'CoursePlanDocument', 'course_plan_documents', {
    id,
    facultyId: { type: T.INTEGER, allowNull: false, unique: 'uq_course_plan_document' },
    subjectId: { type: T.INTEGER, allowNull: false, unique: 'uq_course_plan_document' },
    classId: { type: T.INTEGER, allowNull: false, unique: 'uq_course_plan_document' },
    academicYear: { type: T.STRING(20), allowNull: false, unique: 'uq_course_plan_document' },
    semester: { type: T.INTEGER, allowNull: false, unique: 'uq_course_plan_document' },
    planType: str(20),
    details: { type: T.JSON },
    progress: { type: T.JSON },
    detailsCompletedAt: { type: T.DATE },
  }),
});

export const EXTRA_MODELS = ['PlacementDrive', 'DisciplinaryRecord', 'StudentQuery', 'InvigilationDuty', 'QuestionPaper', 'AuditLog', 'BackupRecord', 'SystemSetting', 'CoursePlanDocument'];
