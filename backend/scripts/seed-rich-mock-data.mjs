#!/usr/bin/env node
import dotenv from 'dotenv';
dotenv.config();

import { sequelize } from '../config/db.js';
import initModels, { models } from '../models/index.js';
import { EXTRA_MODELS } from '../models/Extras.model.js';
import { PROMOTION_MODELS } from '../models/Promotion.model.js';

const ACADEMIC_YEAR = '2025-2026';
const DEFAULT_PASSWORD = 'password';

const isoDateOffset = (daysOffset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
};

async function run() {
  try {
    console.log('\n🔌 Connecting to MySQL...');
    await sequelize.authenticate();
    initModels();

    // Ensure extra & promotion tables exist
    for (const name of [...EXTRA_MODELS, ...PROMOTION_MODELS]) {
      if (models[name]) await models[name].sync();
    }

    const {
      User, Role, Department, Class: ClassModel, Subject, Faculty, Student,
      PeriodSlot, YearBreakTiming, Room, Lab, FacultySubjectAssignment,
      SubjectClassMapping, ClassIncharge, MentorAllocation,
      TimetableMaster, TimetableMasterSlots, Timetable, TimetableSlot,
      CourseLessonPlan, PeriodTopicLog, StudentAttendance, AttendanceStudent,
      FacultyAttendance, Leave, LeaveBalance, StudentLeave, StudentMarks,
      StudentInternalMark, StudentProject, StudentCertification, StudentEvent,
      StudentSport, StudentNotification, StudentBio, Announcement,
      FacultyEduQualification, FacultyExperience, FacultyResearch, FacultyEvents,
      ExamCellSubmission, PlacementDrive, DisciplinaryRecord, StudentQuery,
      InvigilationDuty, QuestionPaper, AuditLog, BackupRecord, SystemSetting,
    } = models;

    // 1. Roles & Departments
    console.log('📚 Seeding roles & departments...');
    const roleRows = [
      [1, 'student'], [2, 'super-admin'], [3, 'executiveadmin'],
      [4, 'academicadmin'], [5, 'faculty'], [6, 'department-admin'],
      [7, 'timetable-incharge'], [8, 'exam-cell-admin'], [9, 'secretary']
    ];
    for (const [role_id, role_name] of roleRows) {
      await Role.findOrCreate({ where: { role_id }, defaults: { role_id, role_name } });
    }

    const deptRows = [
      [1, 'CSE', 'Computer Science and Engineering'],
      [2, 'ECE', 'Electronics and Communication Engineering'],
      [3, 'EEE', 'Electrical and Electronics Engineering'],
      [4, 'MECH', 'Mechanical Engineering'],
      [5, 'CIVIL', 'Civil Engineering'],
      [6, 'IT', 'Information Technology'],
      [7, 'AI&DS', 'Artificial Intelligence and Data Science'],
      [8, 'MBA', 'Master of Business Administration'],
      [9, 'S&H', 'Science and Humanities']
    ];
    for (const [id, short_name, full_name] of deptRows) {
      await Department.findOrCreate({ where: { id }, defaults: { id, short_name, full_name } });
    }

    // 2. Period Slots (1..10, breaks at 3, 5, 8 per PeriodSlot.model.js)
    console.log('⏱️  Seeding period slots & break timings...');
    const periodSlotsData = [
      { id: 1, slot_order: 1, slot_type: 'teaching', period_number: 1, period_label: 'I', start_time: '08:45:00', end_time: '09:35:00', duration_minutes: 50, break_name: null, is_active: true },
      { id: 2, slot_order: 2, slot_type: 'teaching', period_number: 2, period_label: 'II', start_time: '09:35:00', end_time: '10:25:00', duration_minutes: 50, break_name: null, is_active: true },
      { id: 3, slot_order: 3, slot_type: 'break', period_number: null, period_label: 'Tea Break', start_time: '10:25:00', end_time: '10:40:00', duration_minutes: 15, break_name: 'Morning Tea Break', is_active: true },
      { id: 4, slot_order: 4, slot_type: 'teaching', period_number: 3, period_label: 'III', start_time: '10:40:00', end_time: '11:30:00', duration_minutes: 50, break_name: null, is_active: true },
      { id: 5, slot_order: 5, slot_type: 'break', period_number: null, period_label: 'Short Break', start_time: '11:30:00', end_time: '11:35:00', duration_minutes: 5, break_name: 'Short Break', is_active: true },
      { id: 6, slot_order: 6, slot_type: 'teaching', period_number: 4, period_label: 'IV', start_time: '11:35:00', end_time: '12:25:00', duration_minutes: 50, break_name: null, is_active: true },
      { id: 7, slot_order: 7, slot_type: 'teaching', period_number: 5, period_label: 'V', start_time: '13:10:00', end_time: '14:00:00', duration_minutes: 50, break_name: null, is_active: true },
      { id: 8, slot_order: 8, slot_type: 'break', period_number: null, period_label: 'Lunch', start_time: '12:25:00', end_time: '13:10:00', duration_minutes: 45, break_name: 'Lunch Break', is_active: true },
      { id: 9, slot_order: 9, slot_type: 'teaching', period_number: 6, period_label: 'VI', start_time: '14:00:00', end_time: '14:50:00', duration_minutes: 50, break_name: null, is_active: true },
      { id: 10, slot_order: 10, slot_type: 'teaching', period_number: 7, period_label: 'VII', start_time: '14:50:00', end_time: '15:40:00', duration_minutes: 50, break_name: null, is_active: true },
    ];
    for (const slot of periodSlotsData) {
      await PeriodSlot.findOrCreate({ where: { id: slot.id }, defaults: slot });
    }

    for (const deptId of [1, 2, 4, 6, 7]) {
      for (const yearGroup of ['year_1', 'year_2', 'year_3_4']) {
        const yearStr = yearGroup === 'year_1' ? '1st' : yearGroup === 'year_2' ? '2nd' : '3rd';
        await YearBreakTiming.findOrCreate({
          where: { department_id: deptId, year_group: yearGroup, break_number: 1 },
          defaults: {
            department_id: deptId, year_group: yearGroup, year: yearStr,
            break_number: 1, break_name: 'Morning Break', break_type: 'short',
            period_after: 2, start_time: '10:25:00', end_time: '10:40:00', duration_minutes: 15
          }
        });
        await YearBreakTiming.findOrCreate({
          where: { department_id: deptId, year_group: yearGroup, break_number: 2 },
          defaults: {
            department_id: deptId, year_group: yearGroup, year: yearStr,
            break_number: 2, break_name: 'Lunch Break', break_type: 'lunch',
            period_after: 4, start_time: '12:25:00', end_time: '13:10:00', duration_minutes: 45
          }
        });
      }
    }

    // 3. Admin Users (including secretary)
    console.log('👤 Seeding admin & staff users...');
    const adminUsers = [
      { name: 'Super Admin', email: 'superadmin@nscet.org', role_id: 2, phone: '9876543210' },
      { name: 'Executive Admin', email: 'principal@nscet.org', role_id: 3, phone: '9876543212' },
      { name: 'Academic Admin', email: 'academicadmin@nscet.org', role_id: 4, phone: '9876543213' },
      { name: 'Exam Cell Admin', email: 'examcell@nscet.org', role_id: 8, phone: '9876543211' },
      { name: 'College Secretary', email: 'secretary@nscet.org', role_id: 9, phone: '9876543214' },
    ];
    for (const u of adminUsers) {
      await User.findOrCreate({
        where: { email: u.email },
        defaults: { ...u, password: DEFAULT_PASSWORD, isActive: true }
      });
    }

    // 4. Faculty Members
    console.log('👩‍🏫 Seeding faculty profiles & credentials...');
    const facultySeed = [
      { faculty_college_code: 'FAC001', Name: 'Dr. Mathalai Raj', email: 'drmathalai.raj@nscet.org', role_id: 7, designation: 'Professor & HOD', department_id: 1, phd_status: 'Yes', gender: 'Male', educational_qualification: 'Ph.D., M.E. (CSE)', phone_number: '9443011221', is_timetable_incharge: false, is_placement_coordinator: false },
      { faculty_college_code: 'FAC002', Name: 'Prof. Arun Kumar S', email: 'faculty@nscet.org', role_id: 5, designation: 'Assistant Professor', department_id: 1, phd_status: 'Pursuing', gender: 'Male', educational_qualification: 'M.E. (CSE)', phone_number: '9443011222', is_timetable_incharge: false, is_placement_coordinator: true },
      { faculty_college_code: 'TTIC001', Name: 'Prof. Divya Bharathi', email: 'timetableincharge@nscet.org', role_id: 5, designation: 'Assistant Professor & TT Incharge', department_id: 1, phd_status: 'No', gender: 'Female', educational_qualification: 'M.E. (CSE)', phone_number: '9443011223', is_timetable_incharge: true, is_placement_coordinator: false },
      { faculty_college_code: 'FAC003', Name: 'Dr. Kavitha Devi R', email: 'kavitha.cse@nscet.org', role_id: 5, designation: 'Associate Professor', department_id: 1, phd_status: 'Yes', gender: 'Female', educational_qualification: 'Ph.D., M.Tech (IT)', phone_number: '9443011224', is_timetable_incharge: false, is_placement_coordinator: false },
      { faculty_college_code: 'FAC004', Name: 'Prof. Karthikeyan M', email: 'karthik.cse@nscet.org', role_id: 5, designation: 'Assistant Professor', department_id: 1, phd_status: 'No', gender: 'Male', educational_qualification: 'M.E. (CSE)', phone_number: '9443011225', is_timetable_incharge: false, is_placement_coordinator: false },
      { faculty_college_code: 'FAC005', Name: 'Prof. Meenakshi S', email: 'meenakshi.cse@nscet.org', role_id: 5, designation: 'Assistant Professor', department_id: 1, phd_status: 'Pursuing', gender: 'Female', educational_qualification: 'M.E. (Software Engg)', phone_number: '9443011226', is_timetable_incharge: false, is_placement_coordinator: false },
      { faculty_college_code: 'FAC006', Name: 'Prof. Vigneshwaran P', email: 'vignesh.cse@nscet.org', role_id: 5, designation: 'Assistant Professor', department_id: 1, phd_status: 'No', gender: 'Male', educational_qualification: 'M.E. (CSE)', phone_number: '9443011227', is_timetable_incharge: false, is_placement_coordinator: false },
      { faculty_college_code: 'FAC010', Name: 'Dr. Senthil Nathan V', email: 'hod.ece@nscet.org', role_id: 7, designation: 'Professor & HOD', department_id: 2, phd_status: 'Yes', gender: 'Male', educational_qualification: 'Ph.D., M.E. (VLSI)', phone_number: '9443011230', is_timetable_incharge: false, is_placement_coordinator: false },
      { faculty_college_code: 'FAC011', Name: 'Prof. Priya Dharshini', email: 'priya.ece@nscet.org', role_id: 5, designation: 'Assistant Professor', department_id: 2, phd_status: 'No', gender: 'Female', educational_qualification: 'M.E. (Communication)', phone_number: '9443011231', is_timetable_incharge: true, is_placement_coordinator: false },
      { faculty_college_code: 'FAC012', Name: 'Dr. Ramesh Babu K', email: 'hod.it@nscet.org', role_id: 7, designation: 'Professor & HOD', department_id: 6, phd_status: 'Yes', gender: 'Male', educational_qualification: 'Ph.D., M.Tech (IT)', phone_number: '9443011232', is_timetable_incharge: false, is_placement_coordinator: false },
      { faculty_college_code: 'FAC013', Name: 'Prof. Anitha Lakshmi', email: 'anitha.it@nscet.org', role_id: 5, designation: 'Assistant Professor', department_id: 6, phd_status: 'Pursuing', gender: 'Female', educational_qualification: 'M.E. (CSE)', phone_number: '9443011233', is_timetable_incharge: true, is_placement_coordinator: true },
      { faculty_college_code: 'FAC014', Name: 'Dr. Vignesh L S', email: 'hod.aids@nscet.org', role_id: 7, designation: 'Professor & HOD', department_id: 7, phd_status: 'Yes', gender: 'Male', educational_qualification: 'Ph.D., M.E. (AI)', phone_number: '9443011234', is_timetable_incharge: true, is_placement_coordinator: false },
      { faculty_college_code: 'FAC015', Name: 'Prof. Nagajothi P', email: 'nagajothi.aids@nscet.org', role_id: 5, designation: 'Assistant Professor', department_id: 7, phd_status: 'No', gender: 'Female', educational_qualification: 'M.Tech (Data Science)', phone_number: '9443011235', is_timetable_incharge: false, is_placement_coordinator: false },
      { faculty_college_code: 'FAC016', Name: 'Dr. Balasubramanian T', email: 'hod.mech@nscet.org', role_id: 7, designation: 'Professor & HOD', department_id: 4, phd_status: 'Yes', gender: 'Male', educational_qualification: 'Ph.D., M.E. (Thermal)', phone_number: '9443011236', is_timetable_incharge: false, is_placement_coordinator: false },
    ];

    const facultyMap = {};
    for (const f of facultySeed) {
      await User.findOrCreate({
        where: { email: f.email },
        defaults: {
          name: f.Name, email: f.email, password: DEFAULT_PASSWORD,
          role_id: f.role_id, department_id: f.department_id, phone: f.phone_number, isActive: true
        }
      });
      const [fac] = await Faculty.findOrCreate({
        where: { email: f.email },
        defaults: {
          ...f, password: DEFAULT_PASSWORD, status: 'active',
          date_of_joining: new Date('2020-06-15'), date_of_birth: new Date('1988-04-12'),
          blood_group: 'O+', curr_address: 'Theni, Tamil Nadu', perm_address: 'Theni, Tamil Nadu'
        }
      });
      // Ensure flags are updated if already existed
      await fac.update({
        is_timetable_incharge: f.is_timetable_incharge,
        is_placement_coordinator: f.is_placement_coordinator,
        designation: f.designation,
      });
      facultyMap[f.faculty_college_code] = fac;
    }

    // Faculty Qualifications, Experience, Research, Events, Leave Balances
    const cseFaculty = ['FAC001', 'FAC002', 'TTIC001', 'FAC003', 'FAC004', 'FAC005', 'FAC006'];
    for (const code of cseFaculty) {
      const fac = facultyMap[code];
      const existingQual = await FacultyEduQualification.count({ where: { faculty_id: fac.faculty_id } });
      if (existingQual === 0) {
        await FacultyEduQualification.bulkCreate([
          { faculty_id: fac.faculty_id, degree: 'B.E.', branch: 'Computer Science and Engineering', college: 'NSCET', university: 'Anna University', year: '2012', percentage: '84.5%', society_name: 'CSI', status: 'Active' },
          { faculty_id: fac.faculty_id, degree: 'M.E.', branch: 'Computer Science and Engineering', college: 'Thiagarajar College of Engineering', university: 'Anna University', year: '2014', percentage: '88.2%', society_name: 'IEEE', status: 'Active' },
        ]);
      }
      const existingExp = await FacultyExperience.count({ where: { faculty_id: fac.faculty_id } });
      if (existingExp === 0) {
        await FacultyExperience.create({
          faculty_id: fac.faculty_id, designation: fac.designation, institution_name: 'Nadar Saraswathi College of Engineering and Technology',
          university: 'Anna University', department: 'CSE', from_date: '2020-06-15', to_date: null, period: '6 Years', is_current: true
        });
      }
      const existingRes = await FacultyResearch.count({ where: { faculty_id: fac.faculty_id } });
      if (existingRes === 0) {
        await FacultyResearch.create({
          faculty_id: fac.faculty_id, category: 'Journal',
          title: `Deep Learning Approaches for Academic Analytics (${fac.faculty_college_code})`,
          author_names: `${fac.Name}, Dr. Mathalai Raj`, abstract: 'Novel ensemble model for student outcome prediction and curriculum alignment.',
          keywords: 'Machine Learning, Academic Analytics, NLP', publication_date: '2025-09-10',
          publisher_organizer: 'IEEE Access', issn_isbn: '2169-3536', volume_issue: 'Vol. 13, Issue 4', pages: '112-124', type: 'International', status: 'Published'
        });
      }
      const existingEv = await FacultyEvents.count({ where: { faculty_id: fac.faculty_id } });
      if (existingEv === 0) {
        await FacultyEvents.create({
          faculty_id: fac.faculty_id, category: 'FDP', organizer_type: 'participated',
          event_name: 'AICTE ATAL FDP on Generative AI & Cloud Native Systems', organizer: 'IIT Madras / AICTE',
          event_date: new Date('2025-11-18')
        });
      }
      // Leave Balances
      const leaveAlloc = [
        ['Medical', 10, 1, 9],
        ['Casual', 12, 2, 10],
        ['Earned', 15, 0, 15],
        ['On-Duty', 10, 1, 9],
        ['Personal', 5, 0, 5],
      ];
      for (const [leave_type, total_allowed, used_leaves, remaining_leaves] of leaveAlloc) {
        await LeaveBalance.findOrCreate({
          where: { staff_id: fac.faculty_id, leave_type },
          defaults: { staff_id: fac.faculty_id, leave_type, total_allowed, used_leaves, remaining_leaves }
        });
      }
    }

    // 5. Rooms & Labs
    console.log('🏫 Seeding rooms & labs...');
    const roomsData = [
      { room_number: 'CR-101', room_name: 'CSE Lecture Hall 1', department_id: 1, room_type: 'classroom', capacity: 64, floor_number: 1, building: 'Main Block', has_projector: true, has_ac: false, has_smart_board: true },
      { room_number: 'CR-102', room_name: 'CSE Lecture Hall 2', department_id: 1, room_type: 'classroom', capacity: 64, floor_number: 1, building: 'Main Block', has_projector: true, has_ac: false, has_smart_board: false },
      { room_number: 'CR-103', room_name: 'CSE Lecture Hall 3', department_id: 1, room_type: 'classroom', capacity: 60, floor_number: 2, building: 'Main Block', has_projector: true, has_ac: true, has_smart_board: true },
      { room_number: 'LAB-CSE1', room_name: 'AI & Cloud Computing Lab', department_id: 1, room_type: 'lab', capacity: 40, floor_number: 2, building: 'IT Block', has_projector: true, has_ac: true, has_smart_board: false },
      { room_number: 'LAB-CSE2', room_name: 'Networks & IoT Lab', department_id: 1, room_type: 'lab', capacity: 40, floor_number: 2, building: 'IT Block', has_projector: true, has_ac: true, has_smart_board: false },
      { room_number: 'CR-201', room_name: 'ECE Lecture Hall 1', department_id: 2, room_type: 'classroom', capacity: 60, floor_number: 2, building: 'ECE Block', has_projector: true, has_ac: false, has_smart_board: false },
      { room_number: 'CR-301', room_name: 'IT Lecture Hall 1', department_id: 6, room_type: 'classroom', capacity: 60, floor_number: 3, building: 'IT Block', has_projector: true, has_ac: true, has_smart_board: true },
      { room_number: 'CR-401', room_name: 'AI&DS Smart Classroom', department_id: 7, room_type: 'classroom', capacity: 60, floor_number: 1, building: 'AI Block', has_projector: true, has_ac: true, has_smart_board: true },
      { room_number: 'SEM-01', room_name: 'APJ Abdul Kalam Seminar Hall', department_id: 1, room_type: 'seminar_hall', capacity: 200, floor_number: 0, building: 'Admin Block', has_projector: true, has_ac: true, has_smart_board: true },
    ];
    const roomMap = {};
    for (const r of roomsData) {
      const [room] = await Room.findOrCreate({ where: { room_number: r.room_number }, defaults: r });
      roomMap[r.room_number] = room;
    }

    const labsData = [
      { lab_name: 'AI & Full Stack Development Lab', lab_code: 'CSE-LAB-01', department_id: 1, room_id: roomMap['LAB-CSE1'].id, max_batch_size: 35, equipment_details: '40 High-Performance Workstations (i7, 32GB RAM, RTX 4060)', software_installed: 'VS Code, Python 3.12, Docker, Node.js, MySQL, TensorFlow', lab_incharge_id: facultyMap['FAC002'].faculty_id },
      { lab_name: 'Embedded & IoT Systems Lab', lab_code: 'CSE-LAB-02', department_id: 1, room_id: roomMap['LAB-CSE2'].id, max_batch_size: 35, equipment_details: '35 Raspberry Pi 5 Kits, ESP32 Nodes, Oscilloscopes', software_installed: 'Arduino IDE, Keil uVision, Wireshark, MATLAB', lab_incharge_id: facultyMap['FAC004'].faculty_id },
      { lab_name: 'Data Science & Analytics Lab', lab_code: 'AIDS-LAB-01', department_id: 7, room_id: roomMap['LAB-CSE1'].id, max_batch_size: 35, equipment_details: '35 GPU Nodes', software_installed: 'JupyterLab, PyTorch, PowerBI', lab_incharge_id: facultyMap['FAC015'].faculty_id },
    ];
    for (const l of labsData) {
      await Lab.findOrCreate({ where: { lab_code: l.lab_code }, defaults: l });
    }

    // 6. Classes
    console.log('🏛️  Seeding classes...');
    const classesSeed = [
      { name: 'III CSE A', room: 'CR-101', department_id: 1, capacity: 60, status: 'active', batch: '2023-2027', semester: 6, academic_year: ACADEMIC_YEAR, section: 'A' },
      { name: 'III CSE B', room: 'CR-102', department_id: 1, capacity: 60, status: 'active', batch: '2023-2027', semester: 6, academic_year: ACADEMIC_YEAR, section: 'B' },
      { name: 'II CSE A', room: 'CR-103', department_id: 1, capacity: 60, status: 'active', batch: '2024-2028', semester: 4, academic_year: ACADEMIC_YEAR, section: 'A' },
      { name: 'IV CSE A', room: 'CR-101', department_id: 1, capacity: 60, status: 'active', batch: '2022-2026', semester: 8, academic_year: ACADEMIC_YEAR, section: 'A' },
      { name: 'III ECE A', room: 'CR-201', department_id: 2, capacity: 60, status: 'active', batch: '2023-2027', semester: 6, academic_year: ACADEMIC_YEAR, section: 'A' },
      { name: 'III IT A', room: 'CR-301', department_id: 6, capacity: 60, status: 'active', batch: '2023-2027', semester: 6, academic_year: ACADEMIC_YEAR, section: 'A' },
      { name: 'III AI&DS A', room: 'CR-401', department_id: 7, capacity: 60, status: 'active', batch: '2023-2027', semester: 6, academic_year: ACADEMIC_YEAR, section: 'A' },
    ];
    const classMap = {};
    for (const c of classesSeed) {
      const [cls] = await ClassModel.findOrCreate({
        where: { name: c.name, department_id: c.department_id, semester: c.semester },
        defaults: c
      });
      classMap[c.name] = cls;
    }

    // Class Incharges
    const incharges = [
      { class_id: classMap['III CSE A'].id, faculty_id: facultyMap['FAC002'].faculty_id },
      { class_id: classMap['III CSE B'].id, faculty_id: facultyMap['FAC003'].faculty_id },
      { class_id: classMap['II CSE A'].id, faculty_id: facultyMap['FAC004'].faculty_id },
      { class_id: classMap['IV CSE A'].id, faculty_id: facultyMap['FAC005'].faculty_id },
      { class_id: classMap['III ECE A'].id, faculty_id: facultyMap['FAC011'].faculty_id },
      { class_id: classMap['III IT A'].id, faculty_id: facultyMap['FAC013'].faculty_id },
      { class_id: classMap['III AI&DS A'].id, faculty_id: facultyMap['FAC015'].faculty_id },
    ];
    for (const ci of incharges) {
      await ClassIncharge.findOrCreate({
        where: { class_id: ci.class_id, academic_year: ACADEMIC_YEAR },
        defaults: { ...ci, academic_year: ACADEMIC_YEAR, assigned_by: 1, status: 'active' }
      });
    }

    // 7. Subjects
    console.log('📖 Seeding subjects, class mappings, and faculty allocations...');
    const subjectsSeed = [
      // CSE Sem 6
      { subject_code: 'CCS356', subject_name: 'Object Oriented Software Engineering', department_id: 1, semester: 6, sem_type: 'even', year: 3, credits: 4.00, type: 'Theory+Practical', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC002' },
      { subject_code: 'CS3691', subject_name: 'Embedded Systems and IoT', department_id: 1, semester: 6, sem_type: 'even', year: 3, credits: 4.00, type: 'Theory+Practical', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC004' },
      { subject_code: 'CCS332', subject_name: 'App Development', department_id: 1, semester: 6, sem_type: 'even', year: 3, credits: 4.00, type: 'Theory+Practical', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC003' },
      { subject_code: 'CCS341', subject_name: 'Data Warehousing and Mining', department_id: 1, semester: 6, sem_type: 'even', year: 3, credits: 3.00, type: 'Theory', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC005' },
      { subject_code: 'CCS354', subject_name: 'Network Security', department_id: 1, semester: 6, sem_type: 'even', year: 3, credits: 3.00, type: 'Theory', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'TTIC001' },
      { subject_code: 'CCS356L', subject_name: 'OOSE & Full Stack Laboratory', department_id: 1, semester: 6, sem_type: 'even', year: 3, credits: 2.00, type: 'Practical', is_laboratory: true, lab_name: 'AI & Full Stack Development Lab', subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC002' },
      { subject_code: 'CS3691L', subject_name: 'Embedded & IoT Laboratory', department_id: 1, semester: 6, sem_type: 'even', year: 3, credits: 2.00, type: 'Practical', is_laboratory: true, lab_name: 'Embedded & IoT Systems Lab', subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC004' },
      { subject_code: 'PL3601', subject_name: 'Placement & Aptitude Training', department_id: 1, semester: 6, sem_type: 'even', year: 3, credits: 1.00, type: 'Seminar', is_laboratory: false, subject_category: 'placement', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC006' },
      // CSE Sem 4
      { subject_code: 'CS3452', subject_name: 'Theory of Computation', department_id: 1, semester: 4, sem_type: 'even', year: 2, credits: 4.00, type: 'Theory', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC003' },
      { subject_code: 'CS3492', subject_name: 'Database Management Systems', department_id: 1, semester: 4, sem_type: 'even', year: 2, credits: 4.00, type: 'Theory+Practical', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC002' },
      { subject_code: 'CS3401', subject_name: 'Algorithms', department_id: 1, semester: 4, sem_type: 'even', year: 2, credits: 4.00, type: 'Theory', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC006' },
      // ECE Sem 6
      { subject_code: 'EC3651', subject_name: 'VLSI and Chip Design', department_id: 2, semester: 6, sem_type: 'even', year: 3, credits: 4.00, type: 'Theory+Practical', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC010' },
      { subject_code: 'EC3652', subject_name: 'Wireless Communication', department_id: 2, semester: 6, sem_type: 'even', year: 3, credits: 3.00, type: 'Theory', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC011' },
      // IT Sem 6
      { subject_code: 'IT3601', subject_name: 'Cloud Service Management', department_id: 6, semester: 6, sem_type: 'even', year: 3, credits: 4.00, type: 'Theory', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC012' },
      { subject_code: 'IT3602', subject_name: 'Web Engineering & DevOps', department_id: 6, semester: 6, sem_type: 'even', year: 3, credits: 4.00, type: 'Theory+Practical', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC013' },
      // AI&DS Sem 6
      { subject_code: 'AD3601', subject_name: 'Deep Learning Architectures', department_id: 7, semester: 6, sem_type: 'even', year: 3, credits: 4.00, type: 'Theory+Practical', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC014' },
      { subject_code: 'AD3602', subject_name: 'Big Data & Distributed Systems', department_id: 7, semester: 6, sem_type: 'even', year: 3, credits: 4.00, type: 'Theory', is_laboratory: false, subject_category: 'academic', academic_year: ACADEMIC_YEAR, facultyCode: 'FAC015' },
    ];

    const subjectMap = {};
    for (const s of subjectsSeed) {
      const { facultyCode, ...attrs } = s;
      const [sub] = await Subject.findOrCreate({
        where: { subject_code: attrs.subject_code, department_id: attrs.department_id },
        defaults: { ...attrs, status: 'active' }
      });
      subjectMap[attrs.subject_code] = { sub, facultyCode };
    }

    const cseSem6Codes = ['CCS356', 'CS3691', 'CCS332', 'CCS341', 'CCS354', 'CCS356L', 'CS3691L', 'PL3601'];
    for (const clsName of ['III CSE A', 'III CSE B']) {
      const cls = classMap[clsName];
      for (const code of cseSem6Codes) {
        const { sub, facultyCode } = subjectMap[code];
        await SubjectClassMapping.findOrCreate({
          where: { subject_id: sub.id, class_id: cls.id, semester: 6, academic_year: ACADEMIC_YEAR },
          defaults: { subject_id: sub.id, class_id: cls.id, department_id: 1, semester: 6, academic_year: ACADEMIC_YEAR, is_core: true, status: 'active' }
        });
        await FacultySubjectAssignment.findOrCreate({
          where: { faculty_id: facultyMap[facultyCode].faculty_id, subject_id: sub.id, class_id: cls.id, academic_year: ACADEMIC_YEAR },
          defaults: {
            faculty_id: facultyMap[facultyCode].faculty_id, subject_id: sub.id, class_id: cls.id,
            academic_year: ACADEMIC_YEAR, semester: 6, assigned_by: 1, status: 'active',
            total_hours: sub.is_laboratory ? 36 : 45, batch: '2023-2027', no_of_periods: sub.is_laboratory ? 3 : 4
          }
        });
      }
    }

    // Other class mappings
    const extraMappings = [
      { cls: classMap['II CSE A'], codes: ['CS3452', 'CS3492', 'CS3401'], dept: 1, sem: 4, batch: '2024-2028' },
      { cls: classMap['III ECE A'], codes: ['EC3651', 'EC3652'], dept: 2, sem: 6, batch: '2023-2027' },
      { cls: classMap['III IT A'], codes: ['IT3601', 'IT3602'], dept: 6, sem: 6, batch: '2023-2027' },
      { cls: classMap['III AI&DS A'], codes: ['AD3601', 'AD3602'], dept: 7, sem: 6, batch: '2023-2027' },
    ];
    for (const m of extraMappings) {
      for (const code of m.codes) {
        const { sub, facultyCode } = subjectMap[code];
        await SubjectClassMapping.findOrCreate({
          where: { subject_id: sub.id, class_id: m.cls.id, semester: m.sem, academic_year: ACADEMIC_YEAR },
          defaults: { subject_id: sub.id, class_id: m.cls.id, department_id: m.dept, semester: m.sem, academic_year: ACADEMIC_YEAR, is_core: true, status: 'active' }
        });
        await FacultySubjectAssignment.findOrCreate({
          where: { faculty_id: facultyMap[facultyCode].faculty_id, subject_id: sub.id, class_id: m.cls.id, academic_year: ACADEMIC_YEAR },
          defaults: {
            faculty_id: facultyMap[facultyCode].faculty_id, subject_id: sub.id, class_id: m.cls.id,
            academic_year: ACADEMIC_YEAR, semester: m.sem, assigned_by: 1, status: 'active',
            total_hours: 45, batch: m.batch, no_of_periods: 4
          }
        });
      }
    }

    // 8. Students
    console.log('🎓 Seeding students, bios & mentor allocations...');
    const cse3ANames = [
      ['John', 'Doe', 'male', 'student@nscet.org', '2026CSE001'],
      ['Aarav', 'Krishnan', 'male', 'aarav.cse@nscet.org', '2026CSE002'],
      ['Priya', 'Sundaram', 'female', 'priya.cse@nscet.org', '2026CSE003'],
      ['Karthik', 'Raja', 'male', 'karthik.s@nscet.org', '2026CSE004'],
      ['Sneha', 'Lakshmi', 'female', 'sneha.cse@nscet.org', '2026CSE005'],
      ['Vikram', 'Natarajan', 'male', 'vikram.cse@nscet.org', '2026CSE006'],
      ['Harini', 'Balaji', 'female', 'harini.cse@nscet.org', '2026CSE007'],
      ['Dinesh', 'Kumar', 'male', 'dinesh.cse@nscet.org', '2026CSE008'],
      ['Nandhini', 'Selvam', 'female', 'nandhini.cse@nscet.org', '2026CSE009'],
      ['Surya', 'Prakash', 'male', 'surya.cse@nscet.org', '2026CSE010'],
      ['Keerthana', 'Murugan', 'female', 'keerthana.cse@nscet.org', '2026CSE011'],
      ['Logesh', 'waran', 'male', 'logesh.cse@nscet.org', '2026CSE012'],
    ];

    const studentsList = [];
    for (let i = 0; i < cse3ANames.length; i++) {
      const [firstName, lastName, gender, email, studentId] = cse3ANames[i];
      await User.findOrCreate({
        where: { email },
        defaults: { name: `${firstName} ${lastName}`, email, password: DEFAULT_PASSWORD, role_id: 1, department_id: 1, isActive: true }
      });
      const [stu] = await Student.findOrCreate({
        where: { email },
        defaults: {
          role_id: 1,
          studentId, rollNumber: studentId, admissionNo: `ADM${2023001 + i}`,
          firstName, lastName, email, phone: `98765001${String(i + 10)}`,
          gender, departmentId: 1, classId: classMap['III CSE A'].id,
          batch: '2023-2027', semester: 6, year: '3',
          admissionType: i % 5 === 0 ? 'lateral' : 'regular',
          feeStatus: i === 4 || i === 9 ? 'partial' : 'paid',
          status: 'active', password: DEFAULT_PASSWORD
        }
      });
      await stu.update({ classId: classMap['III CSE A'].id, departmentId: 1, semester: 6, batch: '2023-2027', year: '3' });
      studentsList.push(stu);
    }

    // Additional students in III CSE B, II CSE A, IV CSE A, III ECE A, III IT A, III AI&DS A
    const extraStudentsSeed = [
      { firstName: 'Rohan', lastName: 'Verma', gender: 'male', email: 'rohan.cseb@nscet.org', studentId: '2026CSE101', dept: 1, cls: 'III CSE B', sem: 6, year: '3', batch: '2023-2027' },
      { firstName: 'Ananya', lastName: 'Sharma', gender: 'female', email: 'ananya.cseb@nscet.org', studentId: '2026CSE102', dept: 1, cls: 'III CSE B', sem: 6, year: '3', batch: '2023-2027' },
      { firstName: 'Varun', lastName: 'Tej', gender: 'male', email: 'varun.cse2@nscet.org', studentId: '2027CSE001', dept: 1, cls: 'II CSE A', sem: 4, year: '2', batch: '2024-2028' },
      { firstName: 'Swathi', lastName: 'Menon', gender: 'female', email: 'swathi.cse2@nscet.org', studentId: '2027CSE002', dept: 1, cls: 'II CSE A', sem: 4, year: '2', batch: '2024-2028' },
      { firstName: 'Arjun', lastName: 'Reddy', gender: 'male', email: 'arjun.cse4@nscet.org', studentId: '2025CSE001', dept: 1, cls: 'IV CSE A', sem: 8, year: '4', batch: '2022-2026' },
      { firstName: 'Divya', lastName: 'Nair', gender: 'female', email: 'divya.cse4@nscet.org', studentId: '2025CSE002', dept: 1, cls: 'IV CSE A', sem: 8, year: '4', batch: '2022-2026' },
      { firstName: 'Manoj', lastName: 'Prabhu', gender: 'male', email: 'manoj.cse4@nscet.org', studentId: '2025CSE003', dept: 1, cls: 'IV CSE A', sem: 8, year: '4', batch: '2022-2026' },
      { firstName: 'Deepika', lastName: 'Rao', gender: 'female', email: 'deepika.cse4@nscet.org', studentId: '2025CSE004', dept: 1, cls: 'IV CSE A', sem: 8, year: '4', batch: '2022-2026' },
      { firstName: 'Santhosh', lastName: 'V', gender: 'male', email: 'santhosh.ece@nscet.org', studentId: '2026ECE001', dept: 2, cls: 'III ECE A', sem: 6, year: '3', batch: '2023-2027' },
      { firstName: 'Pavithra', lastName: 'K', gender: 'female', email: 'pavithra.ece@nscet.org', studentId: '2026ECE002', dept: 2, cls: 'III ECE A', sem: 6, year: '3', batch: '2023-2027' },
      { firstName: 'Gokul', lastName: 'Nath', gender: 'male', email: 'gokul.it@nscet.org', studentId: '2026IT001', dept: 6, cls: 'III IT A', sem: 6, year: '3', batch: '2023-2027' },
      { firstName: 'Nivetha', lastName: 'R', gender: 'female', email: 'nivetha.it@nscet.org', studentId: '2026IT002', dept: 6, cls: 'III IT A', sem: 6, year: '3', batch: '2023-2027' },
      { firstName: 'Kavin', lastName: 'Raj', gender: 'male', email: 'kavin.aids@nscet.org', studentId: '2026ADS001', dept: 7, cls: 'III AI&DS A', sem: 6, year: '3', batch: '2023-2027' },
      { firstName: 'Janani', lastName: 'Sri', gender: 'female', email: 'janani.aids@nscet.org', studentId: '2026ADS002', dept: 7, cls: 'III AI&DS A', sem: 6, year: '3', batch: '2023-2027' },
    ];
    for (let i = 0; i < extraStudentsSeed.length; i++) {
      const s = extraStudentsSeed[i];
      await User.findOrCreate({
        where: { email: s.email },
        defaults: { name: `${s.firstName} ${s.lastName}`, email: s.email, password: DEFAULT_PASSWORD, role_id: 1, department_id: s.dept, isActive: true }
      });
      const [stu] = await Student.findOrCreate({
        where: { email: s.email },
        defaults: {
          role_id: 1,
          studentId: s.studentId, rollNumber: s.studentId, admissionNo: `ADM${2024100 + i}`,
          firstName: s.firstName, lastName: s.lastName, email: s.email, phone: `98765111${String(i + 10)}`,
          gender: s.gender, departmentId: s.dept, classId: classMap[s.cls].id,
          batch: s.batch, semester: s.sem, year: s.year,
          admissionType: 'regular', feeStatus: 'paid', status: 'active', password: DEFAULT_PASSWORD
        }
      });
      studentsList.push(stu);
    }

    // Student Bio for primary student & top few
    for (const stu of studentsList.slice(0, 6)) {
      await StudentBio.findOrCreate({
        where: { studentId: stu.id },
        defaults: {
          studentId: stu.id,
          alternatePhone: '9842100001',
          linkedinUrl: `https://linkedin.com/in/${stu.firstName.toLowerCase()}-${stu.lastName.toLowerCase()}`,
          dateOfBirth: '2005-05-14',
          bloodGroup: 'B+',
          nationality: 'Indian',
          motherTongue: 'Tamil',
          residenceType: stu.id % 2 === 0 ? 'hosteller' : 'day_scholar',
          address: { street: '12 Anna Salai', city: 'Theni', state: 'Tamil Nadu', pincode: '625531' },
          permanentAddress: { street: '12 Anna Salai', city: 'Theni', state: 'Tamil Nadu', pincode: '625531' },
          parentInfo: { fatherName: 'Rajesh Kumar', fatherOccupation: 'Business', fatherPhone: '9443099881', motherName: 'Lakshmi', motherPhone: '9443099882' },
          previousEducation: { tenthPercent: '92.4%', twelfthPercent: '91.0%', schoolName: 'Velammal Matric HSS' },
        }
      });
    }

    // Mentor allocations: assign FAC002 to first 6 students of III CSE A, FAC003 to remaining 6
    for (let i = 0; i < cse3ANames.length; i++) {
      const stu = studentsList[i];
      const mentorFac = i < 6 ? facultyMap['FAC002'] : facultyMap['FAC003'];
      await MentorAllocation.findOrCreate({
        where: { student_id: stu.id, academic_year: ACADEMIC_YEAR },
        defaults: { faculty_id: mentorFac.faculty_id, student_id: stu.id, academic_year: ACADEMIC_YEAR, assigned_by: 1, status: 'active' }
      });
    }

    // 9. Timetable Master & Slots (III CSE A + III CSE B + II CSE A)
    console.log('📅 Seeding active timetable master & weekly slots...');
    const [masterCse3A] = await TimetableMaster.findOrCreate({
      where: { class_id: classMap['III CSE A'].id, academic_year: ACADEMIC_YEAR, semester: 6 },
      defaults: {
        class_id: classMap['III CSE A'].id,
        department_id: 1,
        academic_year: ACADEMIC_YEAR,
        semester: 6,
        semester_type: 'even',
        batch: '2023-2027',
        room_no: 'CR-101',
        effective_from: new Date('2026-07-01'),
        revision_no: '01.07.2026/01',
        status: 'active',
        class_coordinator_id: facultyMap['FAC002'].faculty_id,
        asst_coordinator_id: facultyMap['FAC004'].faculty_id,
        timetable_incharge_id: facultyMap['TTIC001'].faculty_id,
        hod_id: facultyMap['FAC001'].faculty_id,
        created_by: 1
      }
    });

    const teachingPeriods = [1, 2, 4, 6, 7, 9, 10];
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const weekSchedule = {
      Monday:    ['CCS356', 'CS3691', 'CCS332', 'CCS341', 'CCS354', 'CCS356L', 'CCS356L'],
      Tuesday:   ['CS3691', 'CCS332', 'CCS356', 'CCS354', 'CCS341', 'CS3691L', 'CS3691L'],
      Wednesday: ['CCS332', 'CCS341', 'CCS354', 'CCS356', 'CS3691', 'PL3601', 'CCS356'],
      Thursday:  ['CCS341', 'CCS356', 'CS3691', 'CCS332', 'CCS354', 'CCS356L', 'CCS356L'],
      Friday:    ['CCS354', 'CS3691', 'CCS341', 'CCS356', 'CCS332', 'CS3691L', 'CS3691L'],
      Saturday:  ['CCS356', 'CCS332', 'CS3691', 'PL3601', 'CCS341', 'CCS354', 'CCS332'],
    };

    for (const day of days) {
      const codes = weekSchedule[day];
      for (let idx = 0; idx < teachingPeriods.length; idx++) {
        const periodSlotId = teachingPeriods[idx];
        const code = codes[idx];
        const { sub, facultyCode } = subjectMap[code];
        const isLab = sub.is_laboratory;
        await TimetableMasterSlots.findOrCreate({
          where: { master_id: masterCse3A.id, day, period_slot_id: periodSlotId },
          defaults: {
            master_id: masterCse3A.id,
            day,
            period_slot_id: periodSlotId,
            subject_id: sub.id,
            faculty_id: facultyMap[facultyCode].faculty_id,
            session_type: isLab ? 'lab' : code === 'PL3601' ? 'activity' : 'theory',
            is_lab_session: isLab,
            room: isLab ? 'LAB-CSE1' : 'CR-101',
            notes: sub.subject_code,
          }
        });
      }
    }

    // Legacy timetables + timetable_slots for backward-compatible screens
    const [legacyTT] = await Timetable.findOrCreate({
      where: { name: 'III CSE A - Even Sem 2025-26', department_id: 1, class_id: classMap['III CSE A'].id },
      defaults: {
        name: 'III CSE A - Even Sem 2025-26', academic_year: ACADEMIC_YEAR, semester: 'even',
        year: '3', department_id: 1, class_id: classMap['III CSE A'].id, status: 'active', created_by: 1
      }
    });
    const slotTimes = [
      ['08:45:00', '09:35:00'], ['09:35:00', '10:25:00'], ['10:40:00', '11:30:00'],
      ['11:35:00', '12:25:00'], ['13:10:00', '14:00:00'], ['14:00:00', '14:50:00'], ['14:50:00', '15:40:00']
    ];
    for (const day of days) {
      const codes = weekSchedule[day];
      for (let idx = 0; idx < 7; idx++) {
        const code = codes[idx];
        const { sub, facultyCode } = subjectMap[code];
        await TimetableSlot.findOrCreate({
          where: { timetable_id: legacyTT.id, day, period_number: idx + 1 },
          defaults: {
            timetable_id: legacyTT.id, day, period_number: idx + 1,
            start_time: slotTimes[idx][0], end_time: slotTimes[idx][1],
            subject_id: sub.id, faculty_id: facultyMap[facultyCode].faculty_id,
            class_id: classMap['III CSE A'].id, room: sub.is_laboratory ? 'LAB-CSE1' : 'CR-101',
            type: sub.is_laboratory ? 'lab' : 'lecture', status: 'active'
          }
        });
      }
    }

    // 10. Course Lesson Plans & Period Topic Logs
    console.log('📝 Seeding course lesson plans & topic coverage...');
    const lessonTopics = [
      'Software Process Models & Agile SDLC',
      'Requirements Engineering & SRS Specification',
      'System Modeling: UML Use Case & Class Diagrams',
      'Architectural Design & Design Patterns',
      'Component-Level Design & Refactoring',
      'Unit Testing, Integration & TDD',
      'DevOps CI/CD Pipelines & Quality Assurance',
      'Software Project Estimation & Risk Management',
    ];
    const primaryFaculty = facultyMap['FAC002'];
    const ooseSubject = subjectMap['CCS356'].sub;
    const lessonPlans = [];
    for (let i = 0; i < lessonTopics.length; i++) {
      const unitNum = Math.floor(i / 2) + 1;
      const isCompleted = i < 5;
      const [lp] = await CourseLessonPlan.findOrCreate({
        where: { faculty_id: primaryFaculty.faculty_id, subject_id: ooseSubject.id, class_id: classMap['III CSE A'].id, sno: i + 1 },
        defaults: {
          faculty_id: primaryFaculty.faculty_id, subject_id: ooseSubject.id, class_id: classMap['III CSE A'].id,
          academic_year: ACADEMIC_YEAR, semester: 6, sno: i + 1,
          unit_number: unitNum, unit_label: `UNIT ${['I', 'II', 'III', 'IV'][unitNum - 1]}`,
          topic: lessonTopics[i], co_number: `CO${unitNum}`, btl: `BT${(i % 3) + 1}`,
          tentative_date: isoDateOffset(-25 + i * 3), actual_date: isCompleted ? isoDateOffset(-24 + i * 3) : null,
          periods_required: 1, periods_taken: isCompleted ? 1 : 0, is_completed: isCompleted,
          completed_date: isCompleted ? new Date(isoDateOffset(-24 + i * 3)) : null,
          approval_status: 'approved', approved_by: facultyMap['FAC001'].faculty_id, approved_date: new Date(isoDateOffset(-30))
        }
      });
      lessonPlans.push(lp);
    }

    for (let i = 0; i < 5; i++) {
      const lp = lessonPlans[i];
      await PeriodTopicLog.findOrCreate({
        where: { lesson_plan_id: lp.id, faculty_id: primaryFaculty.faculty_id },
        defaults: {
          attendance_date: new Date(isoDateOffset(-24 + i * 3)),
          period_slot_id: 1, faculty_id: primaryFaculty.faculty_id,
          class_id: classMap['III CSE A'].id, subject_id: ooseSubject.id,
          lesson_plan_id: lp.id, co_number: lp.co_number, btl: lp.btl,
          is_deviation: false, status: 'completed', total_students: 12, present_count: 11, absent_count: 1
        }
      });
    }

    // 11. Student Attendance (last 18 weekdays for III CSE A across subjects)
    console.log('✅ Seeding student & faculty attendance...');
    const existingAttCount = await StudentAttendance.count({ where: { class_id: classMap['III CSE A'].id } });
    if (existingAttCount === 0) {
      const cse3AStudents = studentsList.slice(0, cse3ANames.length);
      const attRecords = [];
      const legacyAttRecords = [];
      const subjList = ['CCS356', 'CS3691', 'CCS332', 'CCS341', 'CCS354'];

      for (let dayOff = 1; dayOff <= 18; dayOff++) {
        const dStr = isoDateOffset(-dayOff);
        const dayObj = new Date(dStr);
        if (dayObj.getDay() === 0) continue; // skip Sunday

        for (let sIdx = 0; sIdx < subjList.length; sIdx++) {
          const code = subjList[sIdx];
          const { sub, facultyCode } = subjectMap[code];
          const facId = facultyMap[facultyCode].faculty_id;
          const periodSlotId = teachingPeriods[sIdx];

          for (let stuIdx = 0; stuIdx < cse3AStudents.length; stuIdx++) {
            const stu = cse3AStudents[stuIdx];
            // Students 8 and 10 have lower attendance (~68%) for shortage report visibility
            const isLowAtt = stuIdx === 8 || stuIdx === 10;
            const isAbsent = isLowAtt ? ((dayOff + sIdx) % 3 === 0) : ((dayOff + sIdx + stuIdx) % 9 === 0);
            const isOd = !isAbsent && ((dayOff === 4 && stuIdx === 0) || (dayOff === 7 && stuIdx === 2));
            const status = isAbsent ? 'absent' : isOd ? 'od' : 'present';
            const legacyStatus = isAbsent ? 'Absent' : isOd ? 'On-Duty' : 'Present';

            attRecords.push({
              student_id: stu.id,
              class_id: classMap['III CSE A'].id,
              subject_id: sub.id,
              faculty_id: facId,
              attendance_date: dStr,
              period_slot_id: periodSlotId,
              period_number: sIdx + 1,
              academic_year: ACADEMIC_YEAR,
              semester: 6,
              status,
              is_lab_session: 0,
              session_type: 'theory',
              marked_by: facId,
              marked_at: dayObj,
              is_modified: 0,
            });
            legacyAttRecords.push({
              student_id: stu.id,
              subject_id: sub.id,
              class_section_id: classMap['III CSE A'].id,
              faculty_id: facId,
              class_date: dayObj,
              period_session_number: periodSlotId,
              attendance_status: legacyStatus,
              marked_timestamp: dayObj,
            });
          }
        }
      }
      await StudentAttendance.bulkCreate(attRecords, { ignoreDuplicates: true });
      await AttendanceStudent.bulkCreate(legacyAttRecords, { ignoreDuplicates: true });
    }

    // Faculty Attendance
    const existingFacAtt = await FacultyAttendance.count();
    if (existingFacAtt === 0) {
      const facAttRows = [];
      for (const code of cseFaculty) {
        const fac = facultyMap[code];
        for (let dayOff = 1; dayOff <= 10; dayOff++) {
          const dStr = isoDateOffset(-dayOff);
          const dayObj = new Date(dStr);
          if (dayObj.getDay() === 0) continue;
          facAttRows.push({
            staff_id: fac.faculty_id,
            department_id: 1,
            work_date: dayObj,
            attendance_status: dayOff === 5 && code === 'FAC004' ? 'On-Leave' : 'Present',
            check_in_time: '08:35:00',
            check_out_time: '16:15:00',
          });
        }
      }
      await FacultyAttendance.bulkCreate(facAttRows);
    }

    // 12. Student Marks & Internal Marks & Exam Cell Submissions
    console.log('📊 Seeding student marks, internal assessments & exam cell submissions...');
    const existingMarksCount = await StudentMarks.count();
    if (existingMarksCount === 0) {
      const marksRows = [];
      const cse3AStudents = studentsList.slice(0, cse3ANames.length);
      const subjList = ['CCS356', 'CS3691', 'CCS332', 'CCS341', 'CCS354'];
      const semYears = { 1: '2023-2024', 2: '2023-2024', 3: '2024-2025', 4: '2024-2025', 5: '2025-2026', 6: '2025-2026' };

      for (let stuIdx = 0; stuIdx < cse3AStudents.length; stuIdx++) {
        const stu = cse3AStudents[stuIdx];
        for (let sem = 1; sem <= 6; sem++) {
          for (let sIdx = 0; sIdx < subjList.length; sIdx++) {
            const sub = subjectMap[subjList[sIdx]].sub;
            const isFail = sem === 5 && stuIdx === 7 && sIdx === 2;
            const total = isFail ? 42 : 72 + ((stuIdx * 7 + sIdx * 5 + sem * 3) % 24);
            const internal = Math.round(total * 0.4);
            const external = Math.round(total * 0.6);
            const grade = isFail ? 'F' : total >= 90 ? 'A+' : total >= 82 ? 'A' : total >= 75 ? 'B+' : 'B';
            const gp = isFail ? 0 : total >= 90 ? 10 : total >= 82 ? 9 : total >= 75 ? 8 : 7;
            marksRows.push({
              studentId: stu.id, subjectId: sub.id, semester: sem, academicYear: semYears[sem],
              internalMarks: internal, externalMarks: external, totalMarks: total,
              grade, gradePoints: gp, credits: Number(sub.credits) || 4,
              status: isFail ? 'fail' : 'pass',
              remarks: isFail ? 'Arrear - Reappear scheduled' : 'Cleared'
            });
          }
        }
      }
      await StudentMarks.bulkCreate(marksRows);
    }

    const existingInternalCount = await StudentInternalMark.count();
    if (existingInternalCount === 0) {
      const internalRows = [];
      const cse3AStudents = studentsList.slice(0, cse3ANames.length);
      const subjList = ['CCS356', 'CS3691', 'CCS332', 'CCS341', 'CCS354'];
      for (const internalNo of [1, 2, 3]) {
        for (let sIdx = 0; sIdx < subjList.length; sIdx++) {
          const { sub, facultyCode } = subjectMap[subjList[sIdx]];
          const facId = facultyMap[facultyCode].faculty_id;
          for (let stuIdx = 0; stuIdx < cse3AStudents.length; stuIdx++) {
            const stu = cse3AStudents[stuIdx];
            const score100 = 62 + ((stuIdx * 9 + sIdx * 6 + internalNo * 4) % 35);
            const status = internalNo < 3 ? 'published' : 'submitted';
            internalRows.push({
              studentId: stu.id, subjectId: sub.id, semester: 6, academicYear: ACADEMIC_YEAR,
              internalNumber: internalNo, internalScore: Math.round(score100 * 0.6),
              assessmentScore: Math.round(score100 * 0.4), totalScore: score100,
              classId: classMap['III CSE A'].id, internal100: score100,
              assignment1: 8 + (stuIdx % 3), assignment2: 8 + ((stuIdx + 1) % 3),
              presentHours: 48 - (stuIdx % 6), attendancePercentage: 88 - (stuIdx % 12),
              workHours: 54, status,
              submittedBy: facId, submittedAt: new Date(isoDateOffset(-10 + internalNo * 2)),
              verifiedBy: status === 'published' ? 1 : null,
              verifiedAt: status === 'published' ? new Date(isoDateOffset(-8 + internalNo * 2)) : null,
              publishedAt: status === 'published' ? new Date(isoDateOffset(-7 + internalNo * 2)) : null,
            });
          }
        }
      }
      await StudentInternalMark.bulkCreate(internalRows);
    }

    const existingExamSub = await ExamCellSubmission.count();
    if (existingExamSub === 0) {
      await ExamCellSubmission.bulkCreate([
        { facultyId: facultyMap['FAC002'].faculty_id, subjectId: subjectMap['CCS356'].sub.id, classId: classMap['III CSE A'].id, semester: 6, academicYear: ACADEMIC_YEAR, batch: '2023-2027', internalNumber: 1, status: 'published', totalStudents: 12 },
        { facultyId: facultyMap['FAC002'].faculty_id, subjectId: subjectMap['CCS356'].sub.id, classId: classMap['III CSE A'].id, semester: 6, academicYear: ACADEMIC_YEAR, batch: '2023-2027', internalNumber: 3, status: 'submitted', totalStudents: 12 },
        { facultyId: facultyMap['FAC004'].faculty_id, subjectId: subjectMap['CS3691'].sub.id, classId: classMap['III CSE A'].id, semester: 6, academicYear: ACADEMIC_YEAR, batch: '2023-2027', internalNumber: 2, status: 'published', totalStudents: 12 },
        { facultyId: facultyMap['FAC003'].faculty_id, subjectId: subjectMap['CCS332'].sub.id, classId: classMap['III CSE A'].id, semester: 6, academicYear: ACADEMIC_YEAR, batch: '2023-2027', internalNumber: 3, status: 'under_review', totalStudents: 12 },
      ]);
    }

    // 13. Student Portfolio (Projects, Certifications, Events, Sports, Leaves, Notifications)
    console.log('🏆 Seeding student projects, certifications, events, sports, leaves & notifications...');
    const primaryStudent = studentsList[0];
    if (await StudentProject.count() === 0) {
      await StudentProject.bulkCreate([
        { studentId: primaryStudent.id, classId: classMap['III CSE A'].id, title: 'Smart Campus IoT Attendance & Energy Monitor', description: 'ESP32 RFID + MQTT dashboard predicting classroom occupancy and energy savings.', role: 'Team Lead & Full Stack Developer', techStack: ['React', 'Node.js', 'MySQL', 'ESP32', 'MQTT'], startDate: '2026-07-10', endDate: '2026-10-15', demoUrl: 'https://campus-iot.demo.local', repoUrl: 'https://github.com/nscet/smart-campus-iot', status: 'completed', approvalStatus: 'approved', approvedById: 1, approvalDate: new Date() },
        { studentId: primaryStudent.id, classId: classMap['III CSE A'].id, title: 'AI Timetable Conflict Resolver', description: 'Constraint-satisfaction engine for automated university timetable generation.', role: 'Backend Engineer', techStack: ['Python', 'FastAPI', 'OR-Tools', 'TypeScript'], startDate: '2026-09-01', status: 'in-progress', approvalStatus: 'pending' },
        { studentId: studentsList[1].id, classId: classMap['III CSE A'].id, title: 'MediTrack Rural Telemedicine Portal', description: 'Low-bandwidth video & prescription tracker for primary health centers.', role: 'Full Stack Developer', techStack: ['Next.js', 'WebRTC', 'PostgreSQL'], startDate: '2026-08-05', endDate: '2026-11-01', status: 'completed', approvalStatus: 'approved', approvedById: 1, approvalDate: new Date() },
        { studentId: studentsList[2].id, classId: classMap['III CSE A'].id, title: 'FinLit Student Expense & Scholarship Copilot', description: 'Automated receipt OCR and scholarship eligibility matcher.', role: 'ML Engineer', techStack: ['React', 'Python', 'Tesseract', 'Tailwind'], startDate: '2026-09-12', status: 'in-progress', approvalStatus: 'pending' },
      ]);
    }

    if (await StudentCertification.count() === 0) {
      await StudentCertification.bulkCreate([
        { studentId: primaryStudent.id, classId: classMap['III CSE A'].id, name: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', issueDate: '2026-08-18', credentialId: 'AWS-CCP-2026-9941', skills: ['AWS', 'IAM', 'EC2', 'S3'], approvalStatus: 'approved', approvedById: facultyMap['FAC002'].faculty_id, approvalDate: new Date() },
        { studentId: primaryStudent.id, classId: classMap['III CSE A'].id, name: 'NPTEL Elite+Gold: Cloud Computing', issuer: 'IIT Kharagpur / NPTEL', issueDate: '2026-10-22', credentialId: 'NPTEL26CS88', skills: ['Virtualization', 'Kubernetes', 'Cloud Security'], approvalStatus: 'pending' },
        { studentId: studentsList[1].id, classId: classMap['III CSE A'].id, name: 'Meta Front-End Developer Professional Certificate', issuer: 'Coursera / Meta', issueDate: '2026-07-30', credentialId: 'META-FE-4412', skills: ['React', 'TypeScript', 'Accessibility'], approvalStatus: 'approved', approvedById: facultyMap['FAC002'].faculty_id, approvalDate: new Date() },
      ]);
    }

    if (await StudentEvent.count() === 0) {
      await StudentEvent.bulkCreate([
        { studentId: primaryStudent.id, classId: classMap['III CSE A'].id, eventName: 'Smart India Hackathon 2026 (Regional Finale)', eventType: 'technical', organizer: 'Ministry of Education Innovation Cell', eventDate: '2026-10-12', role: 'participant', achievement: '1st Runner Up - Smart Automation Track', level: 'national', approvalStatus: 'approved', approvedById: facultyMap['FAC002'].faculty_id, approvalDate: new Date() },
        { studentId: studentsList[2].id, classId: classMap['III CSE A'].id, eventName: 'NSCET TechFest CodeSprint', eventType: 'technical', organizer: 'Dept of CSE, NSCET', eventDate: '2026-09-25', role: 'organizer', achievement: 'Lead Student Coordinator', level: 'college', approvalStatus: 'pending' },
      ]);
    }

    if (await StudentSport.count() === 0) {
      await StudentSport.bulkCreate([
        { studentId: primaryStudent.id, classId: classMap['III CSE A'].id, name: 'Badminton', category: 'Individual Sports', joinedDate: '2024-08-01', status: 'active', achievements: 'Anna University Zone-18 Quarterfinalist', level: 'district', approvalStatus: 'approved', approvedById: facultyMap['FAC002'].faculty_id, approvalDate: new Date() },
        { studentId: studentsList[3].id, classId: classMap['III CSE A'].id, name: 'Cricket', category: 'Team Sports', joinedDate: '2023-09-10', status: 'active', achievements: 'Inter-Collegiate Winners 2026', level: 'state', approvalStatus: 'pending' },
      ]);
    }

    if (await StudentLeave.count() <= 1) {
      await StudentLeave.bulkCreate([
        { studentId: primaryStudent.id, classId: classMap['III CSE A'].id, leaveType: 'On-Duty', leaveSubType: 'Hackathon Participation', startDate: isoDateOffset(3), endDate: isoDateOffset(4), totalDays: 2, reason: 'Attending IEEE Student Congress at Anna University, Chennai', overall_status: 'pending', submitted_to: 'Class Incharge', class_incharge_approval_status: 'pending', department_admin_approval_status: 'pending' },
        { studentId: studentsList[1].id, classId: classMap['III CSE A'].id, leaveType: 'Medical', startDate: isoDateOffset(-6), endDate: isoDateOffset(-5), totalDays: 2, reason: 'Viral fever recovery with medical certificate', overall_status: 'approved', submitted_to: 'HOD', class_incharge_approval_status: 'approved', class_incharge_id: facultyMap['FAC002'].faculty_id, class_incharge_approval_date: new Date(isoDateOffset(-6)), department_admin_approval_status: 'approved', department_admin_id: facultyMap['FAC001'].faculty_id, department_admin_approval_date: new Date(isoDateOffset(-6)) },
      ]);
    }

    if (await StudentNotification.count() <= 2) {
      await StudentNotification.bulkCreate([
        { studentId: primaryStudent.id, title: 'Internal Assessment III Schedule Published', message: 'Internal Assessment III begins next Monday. Check your timetable and syllabus coverage.', type: 'academic', priority: 'high', isRead: false },
        { studentId: primaryStudent.id, title: 'Smart Campus IoT Project Approved', message: 'Your project submission has been verified and approved by your Class Incharge.', type: 'approval', priority: 'medium', isRead: false },
        { studentId: primaryStudent.id, title: 'Zoho Campus Drive Registration Open', message: 'Pre-final year CSE/IT/AI&DS students can register for Zoho internship drive.', type: 'announcement', priority: 'high', isRead: true },
      ]);
    }

    // 14. Faculty Leaves
    console.log('🏖️  Seeding faculty leave requests...');
    if (await Leave.count() === 0) {
      await Leave.bulkCreate([
        { applicantId: facultyMap['FAC004'].faculty_id, departmentId: 1, leaveType: 'Casual', startDate: new Date(isoDateOffset(2)), endDate: new Date(isoDateOffset(3)), totalDays: 2, reason: 'Family function at Madurai', status: 'pending', applicantType: 'faculty', substitute_faculty_code: 'FAC002', substitute_status: 'pending' },
        { applicantId: facultyMap['FAC005'].faculty_id, departmentId: 1, leaveType: 'On-Duty', startDate: new Date(isoDateOffset(5)), endDate: new Date(isoDateOffset(5)), totalDays: 1, reason: 'Anna University Question Paper Scrutiny Duty', status: 'hod_approved', applicantType: 'faculty', substitute_faculty_code: 'FAC003', substitute_status: 'accepted' },
        { applicantId: facultyMap['FAC002'].faculty_id, departmentId: 1, leaveType: 'Medical', startDate: new Date(isoDateOffset(-12)), endDate: new Date(isoDateOffset(-12)), totalDays: 1, reason: 'Medical checkup', status: 'approved', approvedById: facultyMap['FAC001'].faculty_id, approvalDate: new Date(isoDateOffset(-13)), approvalRemarks: 'Approved', applicantType: 'faculty' },
      ]);
    }

    // 15. Announcements, Placement Drives, Disciplinary, Queries, Invigilation, Question Papers, Audit Logs, Backups
    console.log('📢 Seeding announcements, placements, queries, exams & audit logs...');
    if (await Announcement.count() === 0) {
      await Announcement.bulkCreate([
        { title: 'Internal Assessment III Timetable Released', message: 'Internal Assessment III for Even Semester 2025-2026 starts Dec 7, 2026. All faculty are requested to complete Unit IV syllabus coverage and submit question papers.', type: 'exam', priority: 'high', targetRole: ['all'], createdById: 1, creatorRole: 'super-admin', isActive: true },
        { title: 'Campus Placement Drive: Zoho & Freshworks', message: 'Eligible III & IV year CSE, IT, and AI&DS students are invited to attend the pre-placement talk in APJ Seminar Hall on Friday at 10:00 AM.', type: 'placement', priority: 'high', targetRole: ['student', 'faculty'], department: 'CSE', createdById: 1, creatorRole: 'department-admin', isActive: true },
        { title: 'NAAC Accreditation Documentation Audit', message: 'All department coordinators and faculty members must upload Course Files and Lesson Plan completion logs before month-end.', type: 'academic', priority: 'normal', targetRole: ['faculty', 'department-admin'], createdById: 1, creatorRole: 'academicadmin', isActive: true },
      ]);
    }

    if (await PlacementDrive.count() === 0) {
      await PlacementDrive.bulkCreate([
        { company_name: 'Zoho Corporation', position: 'Member Technical Staff', package: '8.4 LPA', date: isoDateOffset(12), description: 'Full-stack product engineering role; 3 rounds (C/DSA, System Design, HR).', department_id: 1, students_placed: 4, created_by: 1 },
        { company_name: 'Freshworks', position: 'Software Engineer Intern', package: '7.5 LPA', date: isoDateOffset(18), description: 'Cloud SaaS engineering internship with PPO conversion.', department_id: 1, students_placed: 3, created_by: 1 },
        { company_name: 'TCS Digital', position: 'Systems Engineer - Digital', package: '7.0 LPA', date: isoDateOffset(-10), description: 'Completed campus recruitment drive across CSE, IT & ECE.', department_id: 1, students_placed: 8, created_by: 1 },
        { company_name: 'Infosys Specialist Programmer', position: 'Specialist Programmer', package: '9.5 LPA', date: isoDateOffset(25), description: 'Competitive programming + system architecture track.', department_id: 6, students_placed: 2, created_by: 1 },
      ]);
    }

    if (await DisciplinaryRecord.count() === 0) {
      await DisciplinaryRecord.create({
        studentId: studentsList[7].id, recordDate: isoDateOffset(-14), type: 'counseling',
        description: 'Attendance fell below 75% threshold in mid-semester review.',
        actionTaken: 'Mentor counseling conducted with parent intimation.',
        staffRemarks: 'Student committed to regular attendance for remaining classes.',
        issuedByFacultyId: facultyMap['FAC002'].faculty_id, resolved: true, resolvedDate: isoDateOffset(-7)
      });
    }

    if (await StudentQuery.count() === 0) {
      await StudentQuery.bulkCreate([
        { studentId: primaryStudent.id, facultyId: facultyMap['FAC002'].faculty_id, subject: 'OOSE Unit IV UML Sequence Diagram Clarification', message: 'Sir, should synchronous return arrows be dashed in our mini-project submission?', reply: 'Yes, use dashed arrows for return messages and solid arrows for synchronous calls. Check Lecture Note 4.', status: 'replied', repliedAt: new Date(isoDateOffset(-2)) },
        { studentId: studentsList[2].id, facultyId: facultyMap['FAC002'].faculty_id, subject: 'On-Duty Request for Smart India Hackathon', message: 'Please let me know the required documents for OD approval.', status: 'pending' },
      ]);
    }

    if (await InvigilationDuty.count() === 0) {
      await InvigilationDuty.bulkCreate([
        { facultyId: facultyMap['FAC002'].faculty_id, date: isoDateOffset(10), time: '09:30 AM - 12:30 PM', hall: 'Exam Hall A - CR-101', exam: 'Internal Assessment III - OOSE', department: 'CSE' },
        { facultyId: facultyMap['FAC003'].faculty_id, date: isoDateOffset(10), time: '09:30 AM - 12:30 PM', hall: 'Exam Hall B - CR-102', exam: 'Internal Assessment III - App Dev', department: 'CSE' },
        { facultyId: facultyMap['FAC004'].faculty_id, date: isoDateOffset(11), time: '01:30 PM - 04:30 PM', hall: 'Exam Hall C - CR-201', exam: 'Internal Assessment III - IoT', department: 'CSE' },
      ]);
    }

    if (await QuestionPaper.count() === 0) {
      await QuestionPaper.bulkCreate([
        { facultyId: facultyMap['FAC002'].faculty_id, subject: 'Object Oriented Software Engineering', code: 'CCS356', semester: '6', uploadedOn: isoDateOffset(-3), status: 'approved' },
        { facultyId: facultyMap['FAC004'].faculty_id, subject: 'Embedded Systems and IoT', code: 'CS3691', semester: '6', uploadedOn: isoDateOffset(-1), status: 'uploaded' },
        { facultyId: facultyMap['FAC003'].faculty_id, subject: 'App Development', code: 'CCS332', semester: '6', status: 'pending' },
      ]);
    }

    if (await AuditLog.count() === 0) {
      await AuditLog.bulkCreate([
        { user_name: 'GOAT', role: 'super-admin', module: 'System Setup', action: 'Database Initialized & Seeded', details: 'Populated departments, faculty, students, timetables, attendance, and marks.', ip_address: '127.0.0.1', severity: 'Low' },
        { user_name: 'Dr. Mathalai Raj', role: 'department-admin', module: 'Timetable Master', action: 'Activated III CSE A Timetable', details: 'Even Semester 2025-2026 timetable activated.', ip_address: '127.0.0.1', severity: 'Medium' },
        { user_name: 'Exam Cell Admin', role: 'exam-cell-admin', module: 'Internal Marks', action: 'Published Internal 1 & 2 Marks', details: 'Published internal marks for CSE Semester 6.', ip_address: '127.0.0.1', severity: 'Low' },
      ]);
    }

    if (await BackupRecord.count() === 0) {
      await BackupRecord.bulkCreate([
        { name: 'eduvertex_daily_2026_11_27.sql', type: 'Full Automated', sizeMb: 42.80, status: 'Success', createdBy: 'System Scheduler' },
        { name: 'eduvertex_pre_exam_2026_11_20.sql', type: 'Manual Snapshot', sizeMb: 41.15, status: 'Success', createdBy: 'Super Admin' },
      ]);
    }

    await SystemSetting.findOrCreate({
      where: { key: 'academic_config' },
      defaults: { key: 'academic_config', value: { currentAcademicYear: ACADEMIC_YEAR, currentSemesterType: 'even', institutionName: 'Nadar Saraswathi College of Engineering and Technology', shortCode: 'NSCET' } }
    });

    console.log('\n🎉 RICH MOCK DATA SEEDING COMPLETE!');
    console.log('Summary of key login credentials (all passwords: password):');
    console.log('  - Super Admin:        superadmin@nscet.org');
    console.log('  - Executive Admin:    principal@nscet.org');
    console.log('  - Academic Admin:     academicadmin@nscet.org');
    console.log('  - Exam Cell Admin:    examcell@nscet.org');
    console.log('  - HOD / Dept Admin:   drmathalai.raj@nscet.org (FAC001)');
    console.log('  - Faculty / Mentor:   faculty@nscet.org (FAC002)');
    console.log('  - Timetable Incharge: timetableincharge@nscet.org (TTIC001)');
    console.log('  - Student:            student@nscet.org (2026CSE001)');

    process.exit(0);
  } catch (err) {
    console.error('\n❌ Rich mock seeding failed:', err.message);
    console.error(err);
    process.exit(1);
  }
}

run();
