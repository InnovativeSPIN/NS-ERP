// History of promotions: what makes undo and per-semester class history possible.
import { DataTypes as T } from 'sequelize';

const id = () => ({ type: T.INTEGER, primaryKey: true, autoIncrement: true });
const int = () => ({ type: T.INTEGER, allowNull: false });
const optionalInt = () => ({ type: T.INTEGER, allowNull: true });
const str = (n, allowNull = true) => ({ type: T.STRING(n), allowNull });

export default (sequelize) => ({
  // one row per "Confirm" on the promotion screen
  PromotionRun: sequelize.define('PromotionRun', {
    id: id(), departmentId: int(), batch: str(20, false), fromSemester: int(), toSemester: int(), academicYear: str(9, false),
    performedBy: str(150, false), status: { type: T.ENUM('done', 'undone'), defaultValue: 'done' },
    undoneBy: str(150), undoneAt: { type: T.DATE },
  }, { tableName: 'promotion_runs' }),

  // one row per student in a run, with the values before and after
  StudentSemesterHistory: sequelize.define('StudentSemesterHistory', {
    id: id(), runId: int(), studentId: int(), academicYear: str(9, false),
    fromSemester: int(), fromYear: str(10), fromClassId: optionalInt(), fromStatus: str(20, false),
    toSemester: int(), toYear: str(10), toClassId: optionalInt(), toStatus: str(20, false),
    outcome: { type: T.ENUM('promoted', 'graduated', 'detained'), allowNull: false },
    undoneBy: str(150), undoneAt: { type: T.DATE },
  }, { tableName: 'student_semester_history', indexes: [{ fields: ['studentId', 'fromSemester'] }, { fields: ['runId'] }] }),
});

export const PROMOTION_MODELS = ['PromotionRun', 'StudentSemesterHistory'];
