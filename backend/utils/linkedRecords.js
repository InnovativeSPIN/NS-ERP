// Deleting a department, class, staff member or student would silently remove or orphan
// whatever points at it (several foreign keys cascade). These checks look first.
import { sequelize } from '../config/db.js';

const KINDS = {
  department: { table: 'departments', columns: ['department_id', 'departmentId', 'branch_department_id', 'parent_id'], ignore: [] },
  class: { table: 'classes', columns: ['class_id', 'classId'], ignore: [] },
  // A person's own profile entries and notifications go with the account; real work does not
  faculty: {
    table: 'faculty_profiles',
    columns: ['faculty_id', 'facultyId', 'class_incharge_id', 'class_coordinator_id', 'substitute_faculty_id'],
    ignore: [/^faculy_edu_qualification$/, /^faculty_(experience|industry_experience|phd|events|research)$/,
      /notification/, /^staff_leave_balance$/],
  },
  student: {
    table: 'student_profile',
    columns: ['student_id', 'studentId'],
    // semester history is written by promotion for everyone; it is deleted with the student
    ignore: [/^student_bio$/, /^student_semester_history$/, /notification/],
  },
};

const NAMES = {
  student_profile: 'students', faculty_profiles: 'staff', timetable_master: 'timetables',
  timetable_master_slots: 'timetable hours', timetable_details: 'timetable hours',
  student_attendance: 'attendance entries', class_incharges: 'class in-charge records',
  faculty_subject_assignments: 'subject assignments',
};

// [{ what, count }] for every table that still refers to this record
export async function linkedRecords(kind, id) {
  const { table, columns, ignore } = KINDS[kind];
  const [refs] = await sequelize.query(
    `SELECT c.TABLE_NAME t, c.COLUMN_NAME c FROM information_schema.COLUMNS c
       JOIN information_schema.TABLES tb ON tb.TABLE_SCHEMA = c.TABLE_SCHEMA AND tb.TABLE_NAME = c.TABLE_NAME
      WHERE c.TABLE_SCHEMA = DATABASE() AND tb.TABLE_TYPE = 'BASE TABLE' AND c.EXTRA NOT LIKE '%VIRTUAL GENERATED%'
        AND c.DATA_TYPE IN ('int', 'bigint') AND c.COLUMN_NAME IN (:columns)
     UNION
     SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = :table`,
    { replacements: { columns, table } },
  );

  const found = new Map();
  for (const { t, c } of refs) {
    if (t === table || ignore.some((pattern) => pattern.test(t))) continue;
    const [[row]] = await sequelize.query(`SELECT COUNT(*) n FROM \`${t}\` WHERE \`${c}\` = :id`, { replacements: { id } });
    if (Number(row.n)) {
      const what = NAMES[t] || t.replace(/_/g, ' ');
      found.set(what, Math.max(found.get(what) || 0, Number(row.n)));
    }
  }
  return [...found].map(([what, count]) => ({ what, count }));
}

export const describeLinks = (links) => links.map(({ what, count }) => `${count} ${what}`).join(', ');
