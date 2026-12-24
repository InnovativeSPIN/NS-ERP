import { DataTypes } from 'sequelize';
import { models } from '../models/index.js';

// Columns added to tables that already exist (sync() only creates whole tables).
const ADDED = [
  ['hour_alterations', 'form_id', { type: DataTypes.INTEGER, allowNull: true }],
  // default 'approved': leaves filed before the mentor step do not wait for one
  ['student_leaves', 'mentor_approval_status', { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'approved' }],
  ['student_leaves', 'mentor_id', { type: DataTypes.INTEGER, allowNull: true }],
  ['student_leaves', 'mentor_remarks', { type: DataTypes.TEXT, allowNull: true }],
  ['student_leaves', 'mentor_approval_date', { type: DataTypes.DATE, allowNull: true }],
  // an approved leave the student wants to cancel: requested, then approved or refused by the HOD
  ['student_leaves', 'cancel_status', { type: DataTypes.STRING(10), allowNull: true }],
  ['student_leaves', 'cancel_reason', { type: DataTypes.TEXT, allowNull: true }],
  ['student_leaves', 'cancel_remarks', { type: DataTypes.TEXT, allowNull: true }],
  ['student_leaves', 'cancel_requested_at', { type: DataTypes.DATE, allowNull: true }],
  ['student_leaves', 'cancel_decided_at', { type: DataTypes.DATE, allowNull: true }],
  ['subjects', 'short_name', { type: DataTypes.STRING(20), allowNull: true }], // shown on timetables; empty: made from the name
  ['subjects', 'syllabus_type', { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'syllabus' }],
  ['timetable_master', 'name', { type: DataTypes.STRING(100), allowNull: true }], // empty: shown as class - academic year
  ['users', 'designation', { type: DataTypes.STRING(100), allowNull: true }],
  ['faculty_events', 'end_date', { type: DataTypes.DATE, allowNull: true }], // event_date is the From date
  ['faculty_subject_assignments', 'regulation', { type: DataTypes.STRING(4), allowNull: false, defaultValue: '2021' }],
  ['subjects', 'regulation', { type: DataTypes.STRING(4), allowNull: true }], // set with the subject; empty: chosen at allocation
  // internal marks by regulation: which rule set, and the marks as entered (empty: a row saved before)
  ['student_internal_marks', 'scheme', { type: DataTypes.STRING(20), allowNull: true }],
  ['student_internal_marks', 'parts', { type: DataTypes.JSON, allowNull: true }],
  ['principal_events', 'owner_key', { type: DataTypes.STRING(60), allowNull: true }], // empty: a college event; otherwise one person's own
  ['faculty_research', 'end_date', { type: DataTypes.STRING(50), allowNull: true }], // publication_date is the From date
];

export default async function addMissingColumns() {
  const query = models.User.sequelize.getQueryInterface();
  for (const [table, column, definition] of ADDED) {
    let columns;
    try { columns = await query.describeTable(table); } catch { continue; } // table not created yet
    if (!columns[column]) await query.addColumn(table, column, definition);
  }
  // PhD status was Yes / No / Pursuing only; it now takes any stage (Synopsis submitted, Viva completed...)
  const phd = (await query.describeTable('faculty_profiles')).phd_status;
  if (phd && /enum/i.test(phd.type)) {
    await query.changeColumn('faculty_profiles', 'phd_status', { type: DataTypes.STRING(100), allowNull: true, defaultValue: 'No' });
  }
}
