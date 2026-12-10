import { hourNames } from '../../utils/hourLabels.js';
import { Op } from 'sequelize';
import initModels from '../../models/index.js';
import { seesPast, ownRecords, floorOf, limit, currentSql } from '../../utils/pastRecords.js';
import { InternalExamCycle, periodOf } from '../../utils/internalExams.js';
import { ATTENDED, medicalStudents, minimumFor } from '../../utils/attendanceRules.js';

const { StudentAttendance, AttendanceStudent, Student, Subject, Class, PeriodSlot, TimetableMasterSlots, TimetableMaster, CourseLessonPlan } = initModels();

// Simple error response helper
const errorResponse = (res, statusCode, message) => {
  return res.status(statusCode).json({ success: false, error: message });
};

/**
 * Get period slots configuration
 */
export const getPeriodSlots = async (req, res) => {
  try {
    const periods = await PeriodSlot.findAll({
      order: [['id', 'ASC']],
    });

    const hours = await hourNames();
    const formattedPeriods = periods.map(p => ({
      id: p.id,
      label: hours.ofClass(req.user?.classId, p.id),
      startTime: p.start_time,
      endTime: p.end_time,
      isTeachingPeriod: p.slot_type !== 'break',
      type: p.slot_type === 'break' ? 'break' : 'teaching'
    }));

    res.json({
      success: true,
      data: formattedPeriods,
    });
  } catch (error) {
    console.error('[getPeriodSlots] Error:', error);
    return errorResponse(res, 500, 'Failed to fetch period slots');
  }
};

/**
 * Get student attendance for a semester/subject
 */
export const getStudentAttendance = async (req, res) => {
  try {
    const studentId = req.params.studentId || req.query.studentId;
    const { semester, academicYear } = req.query;

    if (!studentId) {
      return errorResponse(res, 400, 'Student ID is required');
    }
    if (req.user.role === 'student' && Number(studentId) !== Number(req.user.id)) {
      return errorResponse(res, 403, 'You can only view your own attendance');
    }

    const student = await Student.findByPk(parseInt(studentId));
    if (!student) {
      return errorResponse(res, 404, 'Student not found');
    }

    // Determine target semester
    const targetSemester = semester ? parseInt(semester) : student.semester;
    const targetAcademicYear = academicYear || new Date().getFullYear().toString();
    const allSemesters = seesPast(req.user) || ownRecords(req.user, studentId);
    if (!allSemesters && targetSemester < floorOf(student) && semester) {
      return errorResponse(res, 403, 'Records of past semesters are visible to admins only');
    }

    // Pre-populate stats with all subjects for this semester
    const enrolledSubjects = await Subject.findAll({
      where: {
        department_id: student.departmentId,
        semester: targetSemester
      }
    });

    const subjectWiseStats = {};
    enrolledSubjects.forEach(subject => {
      subjectWiseStats[subject.id] = {
        subjectId: subject.id,
        subjectName: subject.subject_name ? subject.subject_name.trim() : 'Unknown',
        subjectCode: subject.subject_code || 'Unknown',
        totalPeriodsRequired: 0, // Total periods from course plan
        totalConducted: 0,
        attended: 0, // Periods marked present, late, od or duty_leave
        absent: 0,
        percentage: 0,
      };
    });

    // Fetch course plan periods for each subject
    const coursePlans = await CourseLessonPlan.findAll({
      where: {
        semester: targetSemester,
        // Optional: filter by academic year if provided
        ...(academicYear ? { academic_year: academicYear } : {})
      },
      attributes: ['subject_id', 'periods_required'],
      raw: true,
    });

    // Build a map of total periods by subject (sum all periods_required per subject)
    const subjectPeriodsTotalMap = {};
    coursePlans.forEach(plan => {
      if (!subjectPeriodsTotalMap[plan.subject_id]) {
        subjectPeriodsTotalMap[plan.subject_id] = 0;
      }
      subjectPeriodsTotalMap[plan.subject_id] += (plan.periods_required || 1);
    });

    // Initialize with course plan periods
    Object.keys(subjectWiseStats).forEach(subjectId => {
      const periodTotal = subjectPeriodsTotalMap[subjectId] || 0;
      subjectWiseStats[subjectId].totalPeriodsRequired = periodTotal;
    });

    // Get all attendance records for this student and semester
    const wanted = { student_id: parseInt(studentId), semester: targetSemester };
    const query = allSemesters ? wanted : limit(req.user, wanted, currentSql(`\`${StudentAttendance.name}\``));
    
    const records = await StudentAttendance.findAll({
      where: query,
      include: [
        { model: Subject, as: 'subject', attributes: ['id', 'subject_code', 'subject_name'] },
        { model: Class, as: 'class', attributes: ['id', 'section', 'department_id'] },
        { model: PeriodSlot, as: 'period', attributes: ['id', 'period_label', 'start_time', 'end_time'] },
      ],
      order: [['attendance_date', 'DESC'], ['period_slot_id', 'ASC']],
    });

    const cycles = await InternalExamCycle.findAll({ where: { semester: targetSemester }, raw: true });

    // Count attended periods
    records.forEach(record => {
      const subjectId = record.subject_id;
      
      // Initialize if subject not in stats (shouldn't happen, but just in case)
      if (!subjectWiseStats[subjectId]) {
        subjectWiseStats[subjectId] = {
          subjectId,
          subjectName: record.subject?.subject_name || 'Unknown',
          subjectCode: record.subject?.subject_code || 'N/A',
          totalPeriodsRequired: subjectPeriodsTotalMap[subjectId] || 0,
          totalConducted: 0,
          attended: 0,
          absent: 0,
          percentage: 0,
        };
      }

      const stats = subjectWiseStats[subjectId];
      stats.totalConducted++;

      // The same hour also counts towards Internal 1 or Internal 2, by its date
      const part = periodOf(cycles, record.class?.department_id, targetSemester, String(record.attendance_date).slice(0, 10));
      if (part) {
        const key = `internal${part}`;
        stats[key] = stats[key] || { attended: 0, total: 0 };
        stats[key].total++;
        if (ATTENDED.includes(record.status)) stats[key].attended++;
      }

      // Medical leave is not attendance: a medical report lowers the minimum instead
      if (ATTENDED.includes(record.status)) {
        stats.attended++;
      } else {
        stats.absent++;
      }
    });

    // Percentages count held classes only: planned periods are not absences
    Object.keys(subjectWiseStats).forEach(subjectId => {
      const stats = subjectWiseStats[subjectId];
      const denominator = stats.totalConducted;
      if (denominator > 0) {
        const calculatedPercentage = (stats.attended / denominator) * 100;
        stats.percentage = Math.min(Math.round(calculatedPercentage), 100);
      }
    });

    // Return all subjects (even those without course plans)
    const allStats = Object.values(subjectWiseStats);
    const medical = await medicalStudents([student.id]);

    res.json({
      success: true,
      data: {
        studentId,
        studentName: `${student.firstName} ${student.lastName}`,
        rollNumber: student.rollNumber,
        subjectWiseStats: allStats,
        minimumAttendance: minimumFor(medical, student.id),
        medicalReport: medical.has(student.id),
        totalRecords: records.length,
      },
    });
  } catch (error) {
    console.error('[getStudentAttendance] Error:', error);
    return errorResponse(res, 500, 'Failed to fetch student attendance');
  }
};

/**
 * Get attendance report for a class
 */
export const getClassAttendanceReport = async (req, res) => {
  try {
    const { classId, startDate, endDate } = req.query;

    if (!classId) {
      return errorResponse(res, 400, 'Class ID is required');
    }

    const query = {
      class_section_id: parseInt(classId),
    };

    if (startDate && endDate) {
      query.class_date = {
        [Op.between]: [new Date(startDate), new Date(endDate)],
      };
    }

    const records = await StudentAttendance.findAll({
      where: limit(req.user, {
        class_id: parseInt(classId),
        ...(startDate && endDate ? { attendance_date: { [Op.between]: [startDate, endDate] } } : {}),
      }, currentSql(`\`${StudentAttendance.name}\``)),
      include: [
        { model: Student, as: 'student', attributes: ['id', 'studentId', 'firstName', 'lastName', 'rollNumber'] },
        { model: Subject, as: 'subject', attributes: ['id', 'subject_code', 'subject_name', 'is_laboratory'] },
        { model: PeriodSlot, as: 'period', attributes: ['id', 'period_label'] },
      ],
      order: [['student_id', 'ASC'], ['attendance_date', 'DESC'], ['period_slot_id', 'ASC']],
    });

    // Group by student and calculate statistics
    const studentStats = {};
    records.forEach(record => {
      if (!record.student) return;
      const studentId = record.student_id;
      if (!studentStats[studentId]) {
        studentStats[studentId] = {
          studentId,
          studentName: `${record.student.firstName} ${record.student.lastName}`.trim(),
          rollNumber: record.student.rollNumber,
          totalClasses: 0,
          present: 0,
          absent: 0,
          late: 0,
          onDuty: 0,
          percentage: 0,
          subjectWise: {},
        };
      }

      const stats = studentStats[studentId];
      stats.totalClasses++;

      switch (record.status) {
        case 'present':
          stats.present++;
          break;
        case 'absent':
          stats.absent++;
          break;
        case 'late':
          stats.late++;
          break;
        case 'od':
        case 'duty_leave':
          stats.onDuty++;
          break;
      }

      // Subject-wise tracking
      const subjectId = record.subject_id;
      if (!stats.subjectWise[subjectId]) {
        stats.subjectWise[subjectId] = {
          subjectId,
          subjectName: record.subject?.subject_name || 'Unknown',
          subjectCode: record.subject?.subject_code || 'Unknown',
          isLaboratory: Boolean(record.is_lab_session || record.subject?.is_laboratory),
          total: 0,
          present: 0,
          percentage: 0,
        };
      }

      const subStat = stats.subjectWise[subjectId];
      subStat.total++;
      if (ATTENDED.includes(record.status)) {
        subStat.present++;
      }
    });

    // Calculate percentages
    Object.keys(studentStats).forEach(studentId => {
      const stats = studentStats[studentId];
      const attended = stats.present + stats.late + stats.onDuty;
      if (stats.totalClasses > 0) {
        stats.percentage = Math.round((attended / stats.totalClasses) * 100);
      }

      // Calculate subject-wise percentages
      Object.keys(stats.subjectWise).forEach(subjectId => {
        const subStat = stats.subjectWise[subjectId];
        if (subStat.total > 0) {
          subStat.percentage = Math.round((subStat.present / subStat.total) * 100);
        }
      });
    });

    res.json({
      success: true,
      data: {
        classId,
        startDate,
        endDate,
        studentStats: Object.values(studentStats),
        totalStudents: Object.keys(studentStats).length,
        totalRecords: records.length,
      },
    });
  } catch (error) {
    console.error('[getClassAttendanceReport] Error:', error);
    return errorResponse(res, 500, 'Failed to fetch attendance report');
  }
};

/**
 * Get teaching periods configuration
 */
export const getTeachingPeriods = async (req, res) => {
  try {
    const periods = await PeriodSlot.findAll({
      where: {
        slot_type: { [Op.ne]: 'break' },
      },
      order: [['id', 'ASC']],
      attributes: ['id', 'period_label', 'start_time', 'end_time'],
    });

    res.json({
      success: true,
      data: periods,
      teachingPeriodIds: periods.map((p) => p.id),
    });
  } catch (error) {
    console.error('[getTeachingPeriods] Error:', error);
    return errorResponse(res, 500, 'Failed to fetch teaching periods');
  }
};
