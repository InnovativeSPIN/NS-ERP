import { todayLocal, parseDateOnly, weekdayOf } from '../../utils/dates.js';
import { models, sequelize } from '../../models/index.js';

// @desc    Get executive dashboard statistics
// @route   GET /api/v1/executive/stats
// @access  Private (Executive Admin / Principal)
export const getExecutiveStats = async (req, res) => {
  try {
    const { Student, Faculty, Department } = models;

    const [totalStudents, totalFaculty, totalDepartments] = await Promise.all([
      Student ? Student.count() : Promise.resolve(0),
      Faculty ? Faculty.count({ where: { status: ['active', 'on_leave'] } }) : Promise.resolve(0),
      Department ? Department.count() : Promise.resolve(0)
    ]);

    res.status(200).json({
      success: true,
      data: {
        totalStudents,
        totalFaculty,
        totalDepartments,
        totalPrograms: Number((await sequelize.query('SELECT COUNT(*) n FROM classes', { type: sequelize.QueryTypes.SELECT }))[0].n),
        placementRate: Number((await sequelize.query(
          "SELECT LEAST(100, ROUND(100 * COALESCE(SUM(students_placed), 0) / NULLIF((SELECT COUNT(*) FROM student_profile WHERE year = '4'), 0), 1)) n FROM placement_drives",
          { type: sequelize.QueryTypes.SELECT }))[0].n) || 0,
        researchFunding: 1.25
      }
    });
  } catch (error) {
    console.error('[EXECUTIVE STATS ERROR]:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch executive stats',
      error: error.message
    });
  }
};

// @desc    Get pending approvals for executive
// @route   GET /api/v1/executive/pending-approvals
// @access  Private
export const getPendingApprovals = async (req, res) => {
  try {
    const { Leave, Faculty, Department } = models;
    let pendingLeaves = [];

    if (Leave) {
      pendingLeaves = await Leave.findAll({
        where: { status: 'pending' },
        include: [
          ...(Faculty ? [{ model: Faculty, as: 'applicant', attributes: ['faculty_id', 'Name', 'email'] }] : []),
          ...(Department ? [{ model: Department, as: 'department', attributes: ['id', 'short_name', 'full_name'] }] : [])
        ],
        limit: 10
      });
    }

    res.status(200).json({
      success: true,
      data: {
        leaveApplications: pendingLeaves
      }
    });
  } catch (error) {
    console.error('[EXECUTIVE APPROVALS ERROR]:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch pending approvals',
      error: error.message
    });
  }
};

// @desc    Get charts data
// @route   GET /api/v1/executive/charts
// @access  Private
export const getExecutiveCharts = async (req, res) => {
  try {
    // Current-semester results (internal assessments, pass mark 50) and attendance per department and year
    const rows = await sequelize.query(`
      SELECT d.short_name dept, c.semester,
        (SELECT ROUND(100 * SUM(m.totalScore >= 50) / COUNT(*)) FROM student_internal_marks m JOIN student_profile s ON s.id = m.studentId
          WHERE s.classId = c.id AND m.semester = c.semester AND m.status <> 'draft') result,
        (SELECT ROUND(100 * SUM(a.status IN ('present','late','od','duty_leave')) / COUNT(*)) FROM student_attendance a WHERE a.class_id = c.id) attendance
      FROM classes c JOIN departments d ON d.id = c.department_id WHERE c.status = 'active' ORDER BY c.semester, d.id`,
      { type: sequelize.QueryTypes.SELECT });
    const label = { 'AI&DS': 'AI & DS', CIVIL: 'Civil', MECH: 'Mech' };
    const suffix = (n) => `${n}${['th', 'st', 'nd', 'rd'][n < 4 ? n : 0]}`;
    const now = new Date();
    const odd = rows[0] ? rows[0].semester % 2 === 1 : true;
    const key = `${odd ? 'Odd' : 'Even'} Semester ${now.getFullYear()}`;
    const records = rows.filter((r) => r.dept !== 'MBA').map((r) => ({
      dept: label[r.dept] || r.dept, year: `${['I', 'II', 'III', 'IV'][Math.ceil(r.semester / 2) - 1]} Year`,
      semester: `${suffix(r.semester)} Semester`, result: Number(r.result) || 0, attendance: Number(r.attendance) || 0,
    }));
    res.status(200).json({ success: true, data: { academicDataBySemester: records.length ? { [key]: records } : {} } });
  } catch (error) {
    console.error('[EXECUTIVE CHARTS ERROR]:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch chart data' });
  }
};

// @desc    Get recent activities
// @route   GET /api/v1/executive/activities
// @access  Private
export const getExecutiveActivities = async (req, res) => {
  try {
    const rows = await sequelize.query(`
      (SELECT CONCAT('Announcement: ', title) text, message detail, createdAt at FROM announcements ORDER BY createdAt DESC LIMIT 5)
      UNION ALL
      (SELECT CONCAT(f.Name, ' applied for ', l.leaveType, ' leave') text, l.reason detail, l.createdAt at
         FROM leaves l JOIN faculty_profiles f ON f.faculty_id = l.applicantId ORDER BY l.createdAt DESC LIMIT 5)
      ORDER BY at DESC LIMIT 6`, { type: sequelize.QueryTypes.SELECT });
    const ago = (d) => {
      const h = Math.max(0, Math.round((Date.now() - new Date(d)) / 36e5));
      return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
    };
    res.status(200).json({ success: true, data: { recentActivities: rows.map((r) => ({ text: r.text, detail: r.detail, time: ago(r.at) })) } });
  } catch (error) {
    console.error('[EXECUTIVE ACTIVITIES ERROR]:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch activities' });
  }
};

// @desc    Approve/Reject pending request
// @route   PUT /api/v1/executive/approve/:type/:id
// @access  Private
export const processApproval = async (req, res) => {
  try {
    const { type, id } = req.params;
    const { action, remarks } = req.body;
    const { Leave } = models;

    if (type === 'leave' && Leave) {
      const leave = await Leave.findByPk(id);
      if (!leave) return res.status(404).json({ success: false, message: 'Leave request not found' });
      leave.status = action === 'approve' ? 'approved' : 'rejected';
      leave.remarks = remarks || `Executive ${action}d`;
      await leave.save();
      return res.status(200).json({ success: true, message: `Leave ${action}d successfully` });
    }

    res.status(200).json({ success: true, message: `Request ${action}d successfully` });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// @desc    Get daily attendance summary (dept-wise, year-wise, section-wise, first-hour monitoring)
// @route   GET /api/v1/executive/daily-attendance
// @access  Private (Executive Admin / Principal / Super Admin / Secretary)
export const getDailyAttendanceSummary = async (req, res) => {
  try {
    const dateStr = req.query.date ? parseDateOnly(req.query.date) : todayLocal();
    if (!dateStr) {
      return res.status(400).json({ success: false, error: 'A valid date (YYYY-MM-DD) is required' });
    }
    const dayName = weekdayOf(dateStr);

    const [departments, activeClasses, studentCounts, scheduledSlots, dailyAtt, studentDays, staff] = await Promise.all([
      sequelize.query('SELECT id, short_name, full_name FROM departments ORDER BY id', { type: sequelize.QueryTypes.SELECT }),
      sequelize.query("SELECT id, name, section, semester, department_id, branch_department_id FROM classes WHERE status = 'active' ORDER BY department_id, semester, name", { type: sequelize.QueryTypes.SELECT }),
      sequelize.query("SELECT classId, COUNT(*) AS strength, SUM(gender = 'male') AS boys, SUM(gender = 'female') AS girls FROM student_profile WHERE status = 'active' AND classId IS NOT NULL GROUP BY classId", { type: sequelize.QueryTypes.SELECT }),
      sequelize.query(
        `SELECT tm.class_id AS classId, tm.department_id AS departmentId, tms.period_slot_id AS periodSlotId, ps.period_number AS periodNumber,
                COALESCE(tov.substitute_subject_id, tms.subject_id) AS subjectId,
                sub.subject_code AS subjectCode, sub.subject_name AS subjectName,
                COALESCE(tov.substitute_faculty_id, tms.faculty_id) AS facultyId,
                f.Name AS facultyName
         FROM timetable_master tm
         JOIN timetable_master_slots tms ON tms.master_id = tm.id AND tms.day = :dayName
         JOIN period_slots ps ON ps.id = tms.period_slot_id AND ps.slot_type = 'teaching'
         LEFT JOIN timetable_overlay tov
           ON tov.master_id = tm.id AND DATE(tov.overlay_date) = :dateStr AND tov.period_slot_id = tms.period_slot_id AND tov.status = 'active'
         LEFT JOIN subjects sub ON sub.id = COALESCE(tov.substitute_subject_id, tms.subject_id)
         LEFT JOIN faculty_profiles f ON f.faculty_id = COALESCE(tov.substitute_faculty_id, tms.faculty_id)
         WHERE tm.status = 'active' AND COALESCE(tov.substitute_subject_id, tms.subject_id) IS NOT NULL`,
        { replacements: { dayName, dateStr }, type: sequelize.QueryTypes.SELECT }
      ),
      sequelize.query(
        `SELECT class_id AS classId, period_slot_id AS periodSlotId, subject_id AS subjectId,
                COUNT(*) AS markedCount,
                SUM(status IN ('present','late','od','duty_leave')) AS presentCount,
                SUM(status = 'absent') AS absentCount
         FROM student_attendance
         WHERE attendance_date = :dateStr AND approval_status <> 'draft'
         GROUP BY class_id, period_slot_id, subject_id`,
        { replacements: { dateStr }, type: sequelize.QueryTypes.SELECT }
      ),
      // One row per student: marked and attended hours for the day
      sequelize.query(
        `SELECT sa.class_id AS classId, sa.student_id AS studentId, MAX(sp.gender) AS gender,
                COUNT(*) AS markedHours,
                SUM(sa.status IN ('present','late','od','duty_leave')) AS attendedHours
         FROM student_attendance sa
         JOIN student_profile sp ON sp.id = sa.student_id AND sp.classId = sa.class_id AND sp.status = 'active'
         WHERE sa.attendance_date = :dateStr AND sa.approval_status <> 'draft'
         GROUP BY sa.class_id, sa.student_id`,
        { replacements: { dateStr }, type: sequelize.QueryTypes.SELECT }
      ),
      // One row per faculty member: the day's attendance entry and any approved leave (On-Duty is not leave)
      sequelize.query(
        `SELECT f.faculty_id AS facultyId, f.Name AS name, f.gender, f.department_id AS departmentId,
                (SELECT a.attendance_status FROM staff_attendance_entry a
                  WHERE a.staff_id = f.faculty_id AND DATE(a.work_date) = :dateStr LIMIT 1) AS marked,
                (SELECT l.leaveType FROM leaves l
                  WHERE l.applicantId = f.faculty_id AND l.applicantType = 'faculty' AND l.status = 'approved'
                    AND l.leaveType <> 'On-Duty' AND :dateStr BETWEEN DATE(l.startDate) AND DATE(l.endDate) LIMIT 1) AS approvedLeave
         FROM faculty_profiles f
         WHERE COALESCE(f.status, 'active') <> 'retired'`,
        { replacements: { dateStr }, type: sequelize.QueryTypes.SELECT }
      ),
    ]);

    const strengthMap = new Map(studentCounts.map(s => [Number(s.classId), Number(s.strength)]));
    // Boys, girls and others: how many there are, have marked hours, and are absent for the day
    const genderStrength = new Map(studentCounts.map(s => [Number(s.classId), {
      male: Number(s.boys), female: Number(s.girls), other: Number(s.strength) - Number(s.boys) - Number(s.girls),
    }]));
    const GENDERS = ['male', 'female', 'other'];
    const sumGenders = (rows) => Object.fromEntries(GENDERS.map(g => [g, {
      strength: rows.reduce((s, r) => s + r.gender[g].strength, 0),
      marked: rows.reduce((s, r) => s + r.gender[g].marked, 0),
      absent: rows.reduce((s, r) => s + r.gender[g].absent, 0),
    }]));
    const deptMap = new Map(departments.map(d => [Number(d.id), d]));
    const percent = (part, whole) => (whole > 0 ? Math.round((1000 * part) / whole) / 10 : 0);
    const yearLabel = (sem) => `${['I', 'II', 'III', 'IV'][Math.max(0, Math.min(3, Math.ceil((Number(sem) || 1) / 2) - 1))]} Year`;

    // Build section-wise & year-wise summary
    const yearSectionWise = activeClasses.map(cls => {
      const clsSlots = scheduledSlots.filter(s => Number(s.classId) === Number(cls.id));
      const clsAtt = dailyAtt.filter(a => Number(a.classId) === Number(cls.id));
      const strength = strengthMap.get(Number(cls.id)) || 0;
      const key = (row) => `${row.periodSlotId}_${row.subjectId}`;
      const scheduledKeys = new Set(clsSlots.map(key));
      const markedKeys = new Set(clsAtt.map(key));
      const scheduledPeriods = scheduledKeys.size;
      const markedPeriods = [...scheduledKeys].filter(k => markedKeys.has(k)).length;
      const pendingPeriods = scheduledPeriods - markedPeriods;

      // A student is present for the day when they attended at least half of their marked hours
      const clsDays = studentDays.filter(d => Number(d.classId) === Number(cls.id));
      const present = clsDays.filter(d => Number(d.attendedHours) * 2 >= Number(d.markedHours)).length;
      const absent = clsDays.length - present;
      const notMarked = Math.max(0, strength - clsDays.length);
      const markedHours = clsDays.reduce((sum, d) => sum + Number(d.markedHours), 0);
      const attendedHours = clsDays.reduce((sum, d) => sum + Number(d.attendedHours), 0);

      const p1Slots = clsSlots.filter(s => Number(s.periodNumber) === 1);
      const p1Slot = p1Slots[0];
      const p1Keys = new Set(p1Slots.map(key));
      const p1Att = clsAtt.filter(a => p1Keys.has(key(a)));
      const p1Done = p1Keys.size > 0 && [...p1Keys].every(k => markedKeys.has(k));
      const firstHourStatus = p1Done ? 'marked' : p1Slot ? 'pending' : (markedPeriods > 0 ? 'no_class' : 'no_schedule');

      const gender = Object.fromEntries(GENDERS.map(g => {
        const days = clsDays.filter(d => (d.gender || 'other') === g);
        return [g, {
          strength: genderStrength.get(Number(cls.id))?.[g] || 0,
          marked: days.length,
          absent: days.filter(d => Number(d.attendedHours) * 2 < Number(d.markedHours)).length,
        }];
      }));

      return {
        gender,
        classId: cls.id,
        departmentId: cls.department_id,
        branchId: cls.branch_department_id,
        department: deptMap.get(Number(cls.department_id))?.short_name || 'N/A',
        year: yearLabel(cls.semester),
        semester: cls.semester,
        section: cls.section || cls.name,
        className: cls.name,
        strength,
        scheduledPeriods,
        markedPeriods,
        pendingPeriods,
        present,
        absent,
        notMarked,
        markedHours,
        attendedHours,
        percentage: percent(attendedHours, markedHours),
        firstHourStatus,
        firstHourSubject: p1Slot ? `${p1Slot.subjectCode} - ${p1Slot.subjectName}` : null,
        firstHourFaculty: p1Slot?.facultyName || null,
        firstHourPresent: p1Att.reduce((sum, a) => sum + Number(a.presentCount), 0),
        firstHourAbsent: p1Att.reduce((sum, a) => sum + Number(a.absentCount), 0),
      };
    });

    // Aggregate department-wise
    const departmentWise = departments
      .filter(d => d.short_name !== 'MBA' && d.short_name !== 'S&H' || yearSectionWise.some(c => c.departmentId === d.id))
      .map(dept => {
        const rows = yearSectionWise.filter(c => Number(c.departmentId) === Number(dept.id));
        const totalStrength = rows.reduce((s, r) => s + r.strength, 0);
        const scheduledPeriods = rows.reduce((s, r) => s + r.scheduledPeriods, 0);
        const markedPeriods = rows.reduce((s, r) => s + r.markedPeriods, 0);
        const pendingPeriods = rows.reduce((s, r) => s + r.pendingPeriods, 0);
        const present = rows.reduce((s, r) => s + r.present, 0);
        const absent = rows.reduce((s, r) => s + r.absent, 0);
        const notMarked = rows.reduce((s, r) => s + r.notMarked, 0);
        const markedHours = rows.reduce((s, r) => s + r.markedHours, 0);
        const attendedHours = rows.reduce((s, r) => s + r.attendedHours, 0);
        const fhRows = rows.filter(r => r.firstHourStatus === 'marked' || r.firstHourStatus === 'pending');
        const firstHourMarked = fhRows.filter(r => r.firstHourStatus === 'marked').length;
        const fhPresent = fhRows.reduce((s, r) => s + r.firstHourPresent, 0);
        const fhTotal = fhRows.reduce((s, r) => s + r.firstHourPresent + r.firstHourAbsent, 0);

        return {
          gender: sumGenders(rows),
          departmentId: dept.id,
          shortName: dept.short_name,
          fullName: dept.full_name,
          totalStrength,
          scheduledPeriods,
          markedPeriods,
          pendingPeriods,
          present,
          absent,
          notMarked,
          percentage: percent(attendedHours, markedHours),
          firstHourTotal: fhRows.length,
          firstHourMarked,
          firstHourPending: fhRows.length - firstHourMarked,
          firstHourPercentage: fhTotal > 0 ? Math.round((1000 * fhPresent) / fhTotal) / 10 : 0,
        };
      });

    const totalStrength = yearSectionWise.reduce((s, r) => s + r.strength, 0);
    const totalScheduledPeriods = yearSectionWise.reduce((s, r) => s + r.scheduledPeriods, 0);
    const markedPeriods = yearSectionWise.reduce((s, r) => s + r.markedPeriods, 0);
    const pendingPeriods = yearSectionWise.reduce((s, r) => s + r.pendingPeriods, 0);
    const totalPresent = yearSectionWise.reduce((s, r) => s + r.present, 0);
    const totalAbsent = yearSectionWise.reduce((s, r) => s + r.absent, 0);
    const totalNotMarked = yearSectionWise.reduce((s, r) => s + r.notMarked, 0);
    const totalMarkedHours = yearSectionWise.reduce((s, r) => s + r.markedHours, 0);
    const totalAttendedHours = yearSectionWise.reduce((s, r) => s + r.attendedHours, 0);

    const fhClasses = yearSectionWise.filter(r => r.firstHourStatus === 'marked' || r.firstHourStatus === 'pending');
    const fhMarkedClasses = fhClasses.filter(r => r.firstHourStatus === 'marked');
    const fhPresent = fhMarkedClasses.reduce((s, r) => s + r.firstHourPresent, 0);
    const fhAbsent = fhMarkedClasses.reduce((s, r) => s + r.firstHourAbsent, 0);
    const fhStrength = fhClasses.reduce((s, r) => s + r.strength, 0);

    // Faculty on leave: marked Absent or On-Leave, or holding an approved leave request for the day
    const facultyRows = staff.map(f => ({
      ...f,
      group: f.gender === 'Male' ? 'male' : f.gender === 'Female' ? 'female' : 'other',
      recorded: Boolean(f.marked || f.approvedLeave),
      away: f.marked === 'Absent' || f.marked === 'On-Leave' || Boolean(f.approvedLeave),
    }));
    const facultySummary = (rows) => ({
      gender: Object.fromEntries(GENDERS.map(g => {
        const people = rows.filter(r => r.group === g);
        return [g, { strength: people.length, marked: people.filter(r => r.recorded).length, absent: people.filter(r => r.away).length }];
      })),
      onLeave: rows.filter(r => r.away).map(r => ({
        facultyId: r.facultyId,
        name: r.name,
        gender: r.group,
        reason: r.approvedLeave ? `${r.approvedLeave} leave` : r.marked === 'On-Leave' ? 'On leave' : 'Absent',
      })),
    });
    const faculty = {
      college: facultySummary(facultyRows),
      departments: departments
        .map(d => ({ departmentId: d.id, shortName: d.short_name, fullName: d.full_name, ...facultySummary(facultyRows.filter(r => Number(r.departmentId) === Number(d.id))) }))
        .filter(d => GENDERS.some(g => d.gender[g].strength > 0)),
    };

    res.status(200).json({
      success: true,
      data: {
        faculty,
        date: dateStr,
        dayName,
        overview: {
          gender: sumGenders(yearSectionWise),
          totalStrength,
          totalScheduledPeriods,
          markedPeriods,
          pendingPeriods,
          totalPresent,
          totalAbsent,
          totalNotMarked,
          attendancePercentage: percent(totalAttendedHours, totalMarkedHours),
          firstHour: {
            totalClasses: fhClasses.length,
            markedClasses: fhMarkedClasses.length,
            pendingClasses: fhClasses.length - fhMarkedClasses.length,
            totalStrength: fhStrength,
            present: fhPresent,
            absent: fhAbsent,
            percentage: (fhPresent + fhAbsent) > 0 ? Math.round((1000 * fhPresent) / (fhPresent + fhAbsent)) / 10 : 0,
          },
        },
        departmentWise,
        yearSectionWise,
      },
    });
  } catch (error) {
    console.error('[EXECUTIVE DAILY ATTENDANCE ERROR]:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch daily attendance summary' });
  }
};
