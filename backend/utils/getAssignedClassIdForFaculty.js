import { Op } from 'sequelize';

/**
 * The class a faculty member is in charge of: the class in-charge assignment first,
 * otherwise a timetable role (class coordinator, then assistant, then timetable in-charge).
 */
const getAssignedClassIdForFaculty = async (facultyId, models) => {
    const id = Number(facultyId);
    if (!id) return null;

    const assigned = await models.ClassIncharge?.findOne({
        where: { faculty_id: id, status: 'active' },
        attributes: ['class_id'],
        order: [['assigned_at', 'DESC']],
        raw: true
    });
    if (assigned) return assigned.class_id;

    for (const role of ['class_coordinator_id', 'asst_coordinator_id', 'timetable_incharge_id']) {
        const timetable = await models.TimetableMaster?.findOne({
            where: { [role]: id, status: { [Op.in]: ['active', 'draft', 'pending_approval'] } },
            attributes: ['class_id'],
            order: [['updated_at', 'DESC']],
            raw: true
        });
        if (timetable) return timetable.class_id;
    }
    return null;
};

export default getAssignedClassIdForFaculty;
