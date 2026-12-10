import { models } from '../models/index.js';

const { TimetableMaster, TimetableMasterSlots, ClassIncharge } = models;

// True when the faculty member has an hour in the class's active timetable or is its class in-charge
export const teachesClass = async (facultyId, classId) => {
  if (!facultyId) return false;
  const slot = await TimetableMasterSlots.findOne({
    where: { faculty_id: facultyId },
    include: [{ model: TimetableMaster, as: 'master', where: { class_id: classId, status: 'active' }, required: true, attributes: ['id'] }],
    attributes: ['id'],
  });
  if (slot) return true;
  return Boolean(await ClassIncharge.findOne({
    where: { faculty_id: facultyId, class_id: classId, status: 'active' },
    attributes: ['id'],
  }));
};

export const isSameDepartment = (user, departmentId) =>
  Boolean(user.department_id && departmentId) && Number(user.department_id) === Number(departmentId);

// For HOD and faculty routes: the HOD of the class's department, or faculty who teach it
export const canAccessClass = async (user, classRow) => {
  if (user.role === 'department-admin' && isSameDepartment(user, classRow.department_id)) return true;
  return teachesClass(user.faculty_id, classRow.id);
};
