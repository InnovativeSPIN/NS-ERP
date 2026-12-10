/// The website's pages, one description each. Menus at the bottom mirror each login's sidebar.
library;

import 'admin_tools.dart';
import '../staff/first_hour.dart';
import '../staff/attendance_tools.dart' hide Json;
import 'package:flutter/material.dart';

import '../../core/form_page.dart';
import '../../core/api.dart';
import '../../core/widgets.dart' show showSnack;
import '../../core/resource.dart';
import '../staff/timetable_edit.dart' hide Json;
import 'promotion.dart';

const _area = FieldKind.multiline;
const _date = FieldKind.date;
const _file = FieldKind.file;
const _yesNo = ['Yes', 'No'];
const _gender = ['Male', 'Female', 'Other'];

const _department = In('department_id', 'Department', from: '/departments', show: '{full_name}', number: true);

// ---------------- people ----------------

const _facultyFields = [
  In('Name', 'Name', required: true),
  In('email', 'Email', required: true),
  In('faculty_college_code', 'Staff code', required: true),
  In('department_id', 'Department', from: '/departments', show: '{full_name}', number: true, required: true),
  In('designation', 'Designation', required: true),
  In('phone_number', 'Phone'),
  In('gender', 'Gender', options: _gender),
  In('date_of_birth', 'Date of birth', kind: _date),
  In('date_of_joining', 'Date of joining', kind: _date),
  In('educational_qualification', 'Qualification'),
  In('phd_status', 'PhD', options: ['Yes', 'No', 'Pursuing']),
  In('staff_type', 'Staff type', options: ['teaching', 'non_teaching']),
];

Widget faculty({bool edit = false, bool upload = false, bool delete = true}) => ResourcePage(Res(
      'Faculty',
      '/faculty',
      query: const {'limit': 2000},
      line: '{Name}',
      sub: '{faculty_college_code} • {designation} • {department.short_name}{department}',
      filters: const ['department.short_name', 'designation', 'status'],
      detail: '/faculty/{faculty_id}',
      idKey: 'faculty_id',
      add: edit ? _facultyFields : const [],
      edit: edit ? _facultyFields : const [],
      deletePath: edit && delete ? '/faculty/{faculty_id}' : null,
      bulk: null,
      top: [if (upload) const Act('Upload faculty file', '/faculty/upload', method: 'POST', inputs: [In('file', 'File', kind: _file, required: true)])],
      actions: [
        if (edit) ...const [
          Act('Change status', '/faculty/{faculty_id}/status', inputs: [In('status', 'Status', options: ['active', 'on_leave', 'retired'], required: true)]),
          Act('Reset password', '/faculty/{faculty_id}/reset-password', method: 'POST'),
          Act('Relieve', '/faculty/{faculty_id}/relieve',
              method: 'POST', inputs: [In('handover_to', 'Hand over to', from: '/faculty?limit=2000&status=active', show: '{Name}', value: 'faculty_id', number: true)]),
        ],
      ],
    ));

const _studentFields = [
  In('firstName', 'First name', required: true),
  In('lastName', 'Last name', required: true),
  In('email', 'Email', required: true),
  In('phone', 'Phone', required: true),
  In('gender', 'Gender', options: ['male', 'female', 'other']),
  In('departmentId', 'Department', from: '/departments', show: '{full_name}', number: true, required: true),
  In('classId', 'Class', from: '/classes', show: '{name}', number: true),
  In('batch', 'Batch (e.g. 2026-2030)', required: true),
  In('semester', 'Semester', options: ['1', '2', '3', '4', '5', '6', '7', '8'], number: true),
  In('rollNumber', 'Roll number'),
  In('admissionNo', 'Admission number'),
  In('emisNo', 'EMIS number'),
];

Widget students({bool edit = false, bool delete = true}) => ResourcePage(Res(
      'Students',
      '/students',
      query: const {'limit': 5000},
      line: '{firstName} {lastName}',
      sub: '{rollNumber} • {department.short_name} • Sem {semester}',
      filters: const ['department.short_name', 'semester', 'batch', 'status'],
      detail: '/students/{id}',
      add: edit ? _studentFields : const [],
      edit: edit ? _studentFields : const [],
      deletePath: edit && delete ? '/students/{id}' : null,
      bulk: null,
      top: [
        if (edit) ...const [
          Act('Upload students file', '/students/bulk/upload', method: 'POST', inputs: [In('file', 'File', kind: _file, required: true)]),
          Act('Students file template', '/students/bulk/template', method: 'GET', confirm: false),
        ]
      ],
      actions: [
        if (edit) const Act('Change photo', '/students/{id}/photo', inputs: [In('photo', 'Photo', kind: _file, required: true)]),
        const Act('Performance', '/performance/{id}', method: 'GET', confirm: false),
        const Act('Attendance', '/student/attendance/student/{id}', method: 'GET', confirm: false),
        const Act('Projects', '/student/projects/student/{id}', method: 'GET', confirm: false),
        if (edit) ...const [
          Act('Change status', '/students/{id}/status',
              inputs: [In('status', 'Status', options: ['active', 'inactive', 'graduated', 'discontinued'], required: true)]),
          Act('Change password', '/students/{id}/change-password', inputs: [In('password', 'New password', required: true)]),
        ],
      ],
    ));

Widget principalStudents() => const ResourcePage(Res(
      'Students',
      '/principal/students',
      line: '{name}',
      sub: '{rollNo} • {department} • Year {year} {section}',
      filters: ['department', 'year', 'section', 'gender', 'status'],
      detail: '/principal/students/{id}',
    ));

/// The same list as the Student Directory, with every nominal-roll column in the CSV export.
Widget nominalRoll() => const ResourcePage(Res(
      'Nominal Roll',
      '/principal/students',
      line: '{regNo}  {name}',
      sub: '{programme} • {department} • Year {year} {section} • {gender} • {status}',
      filters: ['programme', 'department', 'branch', 'batch', 'year', 'semester', 'section', 'gender', 'status'],
      detail: '/principal/students/{id}',
    ));

/// The website shows these as "coming soon" until marks and fees are connected.
const iaResults = _SoonPage('IA1 / IA2 Result Analysis',
    "Each student's internal marks with percentage, filtered by department, year, section and gender, will appear here after MarkHub is connected.");
const feesPending = _SoonPage('Fees Pending', 'The department-wise fee view is not part of this release.');

class _SoonPage extends StatelessWidget {
  final String title, text;
  const _SoonPage(this.title, this.text);
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(title)),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: Text('Coming soon\n\n$text', textAlign: TextAlign.center),
          ),
        ),
      );
}

Widget principalFaculty() => const ResourcePage(Res(
      'Faculty',
      '/principal/faculty',
      line: '{name}',
      sub: '{code} • {designation} • {department}',
      filters: ['department', 'designation', 'type', 'status'],
      detail: '/principal/faculty/{id}',
    ));

const _userFields = [
  In('name', 'Name', required: true),
  In('email', 'Email', required: true),
  In('role_id', 'Role', from: '/users/roles', show: '{role_name}', value: 'role_id', number: true, required: true),
  In('phone', 'Phone'),
  In('designation', 'Designation'),
  _department,
];

const admins = ResourcePage(Res(
  'Admins',
  '/users',
  query: {'limit': 500},
  sub: '{email} • {role.role_name}{role}',
  filters: ['role.role_name', 'isActive'],
  add: [..._userFields, In('faculty_college_code', 'Staff code (HOD and in-charge)'), In('password', 'Initial password', required: true)],
  edit: _userFields,
  deletePath: '/users/{id}',
  bulk: 'admins',
  actions: [
    Act('Change photo', '/users/{id}/photo', inputs: [In('photo', 'Photo', kind: _file, required: true)]),
    Act('Deactivate', '/users/{id}/deactivate'),
    Act('Activate', '/users/{id}/activate'),
  ],
));

const _supportFields = [
  In('name', 'Name', required: true),
  In('category', 'Category', options: ['Office', 'Lab & Technical', 'Attender', 'Electrician', 'Gardener', 'Cleaning', 'Other'], required: true),
  In('staff_code', 'Staff code'),
  In('designation', 'Designation'),
  In('department', 'Department'),
  In('gender', 'Gender', options: _gender),
  In('phone', 'Phone'),
  In('alternate_phone', 'Other phone'),
  In('email', 'Email'),
  In('qualification', 'Qualification'),
  In('date_of_birth', 'Date of birth', kind: _date),
  In('blood_group', 'Blood group'),
  In('father_name', "Father's name"),
  In('address', 'Address', kind: _area),
  In('status', 'Status', options: ['active', 'inactive']),
];

Widget supportStaff({bool edit = false}) => ResourcePage(Res(
      'Support Staff',
      '/support-staff',
      sub: '{category} • {designation} • {phone}',
      filters: const ['category', 'department', 'status'],
      add: edit ? _supportFields : const [],
      edit: edit ? _supportFields : const [],
      deletePath: edit ? '/support-staff/{id}' : null,
    ));

// ---------------- structure ----------------

const _departmentFields = [In('short_name', 'Code', required: true), In('full_name', 'Name', required: true)];

Widget departments({bool edit = false, bool delete = true}) => ResourcePage(Res(
      'Departments',
      '/departments',
      line: '{full_name}',
      sub: '{short_name} • HOD {headOfDepartment} • {facultyCount} faculty • {studentCount} students',
      add: edit ? _departmentFields : const [],
      edit: edit ? _departmentFields : const [],
      deletePath: edit && delete ? '/departments/{id}' : null,
      bulk: edit ? 'departments' : null,
      actions: [
        if (edit)
          const Act('Assign HOD', '/departments/{id}/hod',
              inputs: [In('faculty_id', 'Head of department', from: '/faculty?limit=2000&status=active&department_id={id}', show: '{Name} ({faculty_college_code})', value: 'faculty_id', number: true)]),
      ],
    ));

const _classFields = [
  In('name', 'Class name', required: true),
  In('department_id', 'Department', from: '/departments', show: '{full_name}', number: true, required: true),
  In('semester', 'Semester', options: ['1', '2', '3', '4', '5', '6', '7', '8'], number: true),
  In('batch', 'Batch'),
  In('section', 'Section'),
  In('academic_year', 'Academic year'),
  In('room', 'Room'),
  In('capacity', 'Capacity', number: true),
  In('status', 'Status', options: ['active', 'inactive']),
];

Widget classes({bool edit = false}) => ResourcePage(Res(
      'Classes',
      '/classes',
      sub: '{department.short_name} • Sem {semester} • {batch} • {room}',
      filters: const ['department.short_name', 'semester', 'status'],
      add: edit ? _classFields : const [],
      edit: edit ? _classFields : const [],
      deletePath: edit ? '/classes/{id}' : null,
      bulk: edit ? 'classes' : null,
    ));

const _subjectFields = [
  In('code', 'Subject code', required: true),
  In('name', 'Subject name', required: true),
  _department,
  In('semester', 'Semester', options: ['1', '2', '3', '4', '5', '6', '7', '8'], number: true),
  In('sem_type', 'Odd or even', options: ['odd', 'even']),
  In('academic_year', 'Academic year'),
  In('year', 'Year of study', number: true),
  In('batch', 'Batch'),
  In('credits', 'Credits', number: true),
  In('type', 'Type', options: ['Theory', 'Practical', 'Theory+Practical', 'Project']),
  In('is_elective', 'Elective', options: _yesNo),
  In('is_laboratory', 'Laboratory', options: _yesNo),
  In('lab_name', 'Lab name'),
  In('description', 'Description', kind: _area),
];

const subjects = ResourcePage(Res(
  'Subjects',
  '/admin/subjects',
  line: '{code}  {name}',
  sub: '{department.short_name} • Sem {semester} • {type} • {credits} credits',
  filters: ['department.short_name', 'semester', 'type', 'batch'],
  add: _subjectFields,
  edit: _subjectFields,
  deletePath: '/admin/subjects/{id}',
));

// ---------------- records and communication ----------------

const holidays = ResourcePage(Res(
  'Holidays',
  '/holidays',
  line: '{date}',
  sub: '{name} • {addedBy}',
  add: [In('date', 'Date', kind: _date, required: true), In('name', 'Holiday name', required: true)],
  deletePath: '/holidays/{date}',
));

const _announcementFields = [
  In('title', 'Title', required: true),
  In('message', 'Message', kind: _area, required: true),
  In('type', 'Type', options: ['general', 'academic', 'exam', 'event', 'urgent']),
  In('priority', 'Priority', options: ['low', 'medium', 'high']),
  In('targetRole', 'Send to', options: ['all', 'student', 'faculty', 'department-admin'], multi: true, required: true),
];

Widget announcements({bool post = true, bool all = false}) => ResourcePage(Res(
      'Announcements',
      all ? '/announcements/admin' : '/announcements',
      line: '{title}',
      sub: '{creatorName} • {priority} • {createdAt}',
      filters: const ['type', 'priority'],
      add: post ? _announcementFields : const [],
      addPath: '/announcements',
      deletePath: post ? '/announcements/{id}' : null,
    ));

const accessRequests = ResourcePage(Res(
  'Past Record Access Requests',
  '/past-access',
  line: '{hod}  •  {department}',
  sub: '{status} • {reason} • {createdAt}',
  filters: ['status'],
  actions: [
    Act('Approve', '/past-access/{id}', body: {'action': 'approve'}, when: _pending),
    Act('Reject', '/past-access/{id}', body: {'action': 'reject'}, when: _pending),
  ],
));

bool _pending(Json r) => r['status'] == 'pending';

const _pastParams = [
  In('academicYear', 'Academic year', from: '/past-records/options', root: 'data.periods', show: '{academicYear}', value: 'academicYear', required: true),
  In('semester', 'Semester', options: ['1', '2', '3', '4', '5', '6', '7', '8'], required: true),
  In('departmentId', 'Department', from: '/past-records/options', root: 'data.departments', show: '{name}{full_name}', required: true),
];

const pastRecords = DataPage('Past Records', '/past-records', params: _pastParams);

const settings = DataPage('College Settings', '/college-settings', footer: _HourLimitsButton(), top: [
  Act('Change attendance percentages', '/college-settings', inputs: [
    In('percentages.minimum', 'Minimum %', number: true, required: true),
    In('percentages.medical', 'Medical %', number: true, required: true),
    In('percentages.condonation', 'Condonation %', number: true, required: true),
  ]),
]);

class _HourLimitsButton extends StatelessWidget {
  const _HourLimitsButton();
  @override
  Widget build(BuildContext context) => OutlinedButton.icon(
        icon: const Icon(Icons.schedule),
        label: const Text('Time limits for marking attendance'),
        onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const HourLimitsPage())),
      );
}

const courseTemplates = ResourcePage(Res(
  'Course Plan Templates',
  '/course-templates',
  line: '{label}',
  sub: 'Uploaded {updatedAt}',
  actions: [Act('Upload new file', '/course-templates/{key}', inputs: [In('file', 'Word or PDF file', kind: _file, required: true)])],
));

// ---------------- system ----------------

const auditLogs = ResourcePage(Res(
  'Audit Log',
  '/executive/audit/logs',
  line: '{action}',
  sub: '{user_name} • {module} • {severity} • {timestamp}',
  filters: ['module', 'severity', 'role'],
));

const auditSummary = DataPage('Audit Summary', '/executive/audit/stats');

const auditReports = AuditReportsPage();

const securityLogs = DataPage('Security Log', '/executive/backup-security/logs');

const backup = DataPage('Backup & Security', '/executive/backup-security/status', top: [
  Act('Back up now', '/executive/backup-security/backup-now', method: 'POST'),
  Act('Run security scan', '/executive/backup-security/scan', method: 'POST'),
]);

const automation = DataPage('Automation', '/executive/automation', top: [
  Act('Change', '/executive/automation', inputs: [
    In('autoBackup', 'Automatic backup', options: ['off', 'daily', 'weekly']),
    In('backupTime', 'Backup time (HH:MM)'),
    In('reminders', 'Attendance reminders', options: _yesNo),
    In('reminderTime', 'Reminder time (HH:MM)'),
  ]),
]);

// ---------------- dashboards and reports ----------------

const userStats = DataPage('Overview', '/users/stats/dashboard');
const collegeStats = DataPage('College Statistics', '/executive/stats');
const dailyAttendance = DataPage('Daily Attendance', '/executive/daily-attendance');
const charts = DataPage('Academic Data', '/executive/charts');
const activities = DataPage('Recent Activity', '/executive/activities');
const pendingApprovals = ResourcePage(Res(
  'Pending Approvals',
  '/executive/pending-approvals',
  root: 'data.leaveApplications',
  line: '{applicant.Name}  •  {leaveType}',
  sub: '{department.short_name} • {startDate} • {endDate} • {reason}',
  actions: [
    Act('Approve', '/executive/approve/leave/{id}', body: {'action': 'approve'}),
    Act('Reject', '/executive/approve/leave/{id}', body: {'action': 'reject'}),
  ],
));
const reports = DataPage('Reports', '/insights/reports', footer: _ReportDownloads());

/// The website's Reports page downloads.
class _ReportDownloads extends StatelessWidget {
  const _ReportDownloads();

  static const _files = {
    'Student Enrollment Report': ('/students', 'data'),
    'Faculty Report': ('/faculty', 'data'),
    'Department Report': ('/departments', 'data'),
    'Performance Report': ('/insights/reports', 'data.departments'),
  };

  @override
  Widget build(BuildContext context) => Wrap(spacing: 8, runSpacing: 8, children: [
        for (final f in _files.entries)
          OutlinedButton.icon(
            icon: const Icon(Icons.download_outlined, size: 18),
            label: Text(f.key),
            onPressed: () async {
              try {
                final body = await Api.instance.get(f.value.$1, query: {'limit': 0});
                final rows = asRows(dig(body, f.value.$2));
                if (!context.mounted) return;
                if (rows.isEmpty) return showSnack(context, 'There is no data to download', error: true);
                await openText(context, '${f.key.toLowerCase().replaceAll(' ', '-')}.csv', toCsv(rows));
              } on ApiException catch (e) {
                if (context.mounted) showSnack(context, e.message, error: true);
              }
            },
          ),
      ]);
}
const staffAttendance = DataPage('Staff Attendance', '/insights/staff-attendance');
const academicPerformance = DataPage('Academic Performance', '/insights/academic-performance');
const semesterResults = DataPage('Semester Results', '/principal/results');
const hourAttendance = DataPage('Hour-wise Attendance', '/principal/attendance/hours');
const studentAttendanceToday = DataPage('Student Attendance', '/principal/attendance');
const attendanceOverview = DataPage('Class Attendance Overview', '/principal/classes');
const globalSearch = DataPage('Search', '/principal/search', params: [In('q', 'Name, register number or code', required: true)]);

const _eventFields = [
  In('title', 'Title', required: true),
  In('category', 'Category', options: ['Examination', 'Academic', 'Department', 'Events', 'Administration', 'Holidays'], required: true),
  In('event_date', 'Date', kind: _date, required: true),
  In('start_time', 'Time (HH:MM)'),
  In('venue', 'Venue'),
  In('notes', 'Notes', kind: _area),
];

Widget planner({bool edit = false}) => ResourcePage(Res(
      'Planner',
      '/principal/events',
      root: 'data.events',
      line: '{title}',
      sub: '{category} • {event_date} {start_time} • {venue}',
      filters: const ['category'],
      add: edit ? _eventFields : const [],
      addPath: '/principal/events',
      edit: edit ? _eventFields : const [],
      deletePath: edit ? '/principal/events/{id}' : null,
    ));

// ---------------- menus ----------------

Entry _e(IconData icon, String label, Widget page) => (icon, label, () => page);

/// Everything in the super admin's sidebar.
final superMenu = <(String, List<Entry>)>[
  ('Overview', [
    _e(Icons.dashboard_outlined, 'Overview', userStats),
    _e(Icons.search, 'Search', globalSearch),
  ]),
  ('People', [
    _e(Icons.admin_panel_settings_outlined, 'Admins', admins),
    _e(Icons.badge_outlined, 'Faculty', faculty(edit: true, upload: true)),
    _e(Icons.groups_outlined, 'Students', students(edit: true)),
    _e(Icons.engineering_outlined, 'Support Staff', supportStaff(edit: true)),
  ]),
  ('Academic', [
    _e(Icons.apartment_outlined, 'Departments', departments(edit: true)),
    _e(Icons.meeting_room_outlined, 'Classes', classes(edit: true)),
    _e(Icons.menu_book_outlined, 'Subjects', subjects),
    _e(Icons.calendar_view_week_outlined, 'Class Timetables', const TimetableMastersPage()),
    _e(Icons.upgrade, 'Promotion', promotionGroups(superAdmin: true)),
    _e(Icons.keyboard_double_arrow_up, 'Promote All', const PromoteAllPage()),
    _e(Icons.history, 'Promotion History', promotionHistory()),
    _e(Icons.description_outlined, 'Course Plan Templates', courseTemplates),
  ]),
  ('Attendance and results', [
    _e(Icons.fact_check_outlined, 'Daily Attendance', dailyAttendance),
    _e(Icons.insights_outlined, 'Academic Performance', academicPerformance),
    _e(Icons.school_outlined, 'Semester Results', semesterResults),
  ]),
  ('Records', [
    _e(Icons.inventory_2_outlined, 'Past Records', pastRecords),
    _e(Icons.lock_open_outlined, 'Access Requests', accessRequests),
    _e(Icons.beach_access_outlined, 'Holidays', holidays),
    _e(Icons.event_outlined, 'Planner', planner(edit: true)),
    _e(Icons.campaign_outlined, 'Announcements', announcements(all: true)),
  ]),
  ('System', [
    _e(Icons.bar_chart_outlined, 'Reports', reports),
    _e(Icons.tune, 'Settings', settings),
    _e(Icons.backup_outlined, 'Backup & Security', backup),
    _e(Icons.restore, 'Backups & Restore', const BackupsPage()),
    _e(Icons.shield_outlined, 'Security Log', securityLogs),
    _e(Icons.schedule, 'Automation', automation),
    _e(Icons.receipt_long_outlined, 'Audit Log', auditLogs),
    _e(Icons.summarize_outlined, 'Audit Reports', auditReports),
  ]),
];

/// Principal; the Vice Principal gets the same pages with nothing to change.
List<(String, List<Entry>)> principalMenu({required bool edit}) => [
      ('College', [
        _e(Icons.search, 'Search', globalSearch),
        _e(Icons.badge_outlined, 'Faculty Directory', principalFaculty()),
        _e(Icons.groups_outlined, 'Student Directory', principalStudents()),
    _e(Icons.list_alt_outlined, 'Nominal Roll', nominalRoll()),
    _e(Icons.grading_outlined, 'IA1 / IA2 Results', iaResults),
        _e(Icons.list_alt_outlined, 'Nominal Roll', nominalRoll()),
        _e(Icons.engineering_outlined, 'Support Staff', supportStaff()),
        _e(Icons.event_outlined, 'Planner', planner(edit: edit)),
        _e(Icons.currency_rupee, 'Fees Pending', feesPending),
      ]),
      ('Attendance and results', [
        _e(Icons.fact_check_outlined, 'Daily Attendance', dailyAttendance),
        _e(Icons.table_chart_outlined, 'Class Attendance Overview', attendanceOverview),
        _e(Icons.schedule, 'Hour-wise Attendance', hourAttendance),
        _e(Icons.badge, 'Staff Attendance', staffAttendance),
        _e(Icons.grading_outlined, 'IA1 / IA2 Results', iaResults),
        _e(Icons.insights_outlined, 'Academic Performance', academicPerformance),
        _e(Icons.school_outlined, 'Semester Results', semesterResults),
        _e(Icons.show_chart, 'Academic Data', charts),
      ]),
      ('Office', [
        _e(Icons.bar_chart_outlined, 'Reports', reports),
        _e(Icons.task_alt, 'Pending Approvals', pendingApprovals),
        _e(Icons.history, 'Recent Activity', activities),
        _e(Icons.inventory_2_outlined, 'Past Records', pastRecords),
        if (edit) ...[
          _e(Icons.backup_outlined, 'Backup & Security', backup),
          _e(Icons.restore, 'Backups & Restore', const BackupsPage()),
          _e(Icons.shield_outlined, 'Security Log', securityLogs),
          _e(Icons.receipt_long_outlined, 'Audit Log', auditLogs),
          _e(Icons.summarize_outlined, 'Audit Reports', auditReports),
        ],
      ]),
    ];

final academicMenu = <(String, List<Entry>)>[
  ('Academic office', [
    // like the website: add and change, never delete
    _e(Icons.groups_outlined, 'Students', students(edit: true, delete: false)),
    _e(Icons.badge_outlined, 'Faculty', faculty(edit: true, upload: true, delete: false)),
    _e(Icons.apartment_outlined, 'Departments', departments(edit: true, delete: false)),
    _e(Icons.campaign_outlined, 'Circulars', announcements()),
    _e(Icons.bar_chart_outlined, 'Reports', reports),
    _e(Icons.inventory_2_outlined, 'Past Records', pastRecords),
  ]),
];

// ---------------- HOD and faculty extras ----------------

const _leaveFields = [
  In('leaveType', 'Leave type', options: ['Casual', 'Medical', 'Earned', 'On-Duty', 'Personal', 'Maternity', 'Comp-Off'], required: true),
  In('startDate', 'From', kind: _date, required: true),
  In('endDate', 'To', kind: _date, required: true),
  In('reason', 'Reason', kind: _area, required: true),
];

const myLeaves = ResourcePage(Res(
  'My Leave Records',
  '/leave/my-leaves',
  line: '{leaveType}{leave_type}',
  sub: '{startDate}{start_date} • {endDate}{end_date} • {status}',
  add: _leaveFields,
  addPath: '/leave',
  deletePath: '/leave/{id}',
  top: [Act('Leave balance', '/leave/balance', method: 'GET', confirm: false)],
));

const coordinators = ResourcePage(Res(
  'Coordinators',
  '/department-admin/coordinators',
  line: '{Name}',
  sub: '{designation} • Timetable in-charge {is_timetable_incharge} • Placement {is_placement_coordinator}',
  idKey: 'faculty_id',
  actions: [
    Act('Make or remove timetable in-charge', '/department-admin/coordinators/{faculty_id}/timetable-incharge',
        inputs: [In('value', 'Timetable in-charge', options: _yesNo, required: true)]),
    Act('Make or remove placement coordinator', '/department-admin/coordinators/{faculty_id}/placement',
        inputs: [In('value', 'Placement coordinator', options: _yesNo, required: true)]),
  ],
));

/// A list of the teacher's own profile records: add, edit and delete, as on the website.
Entry _record(IconData icon, String title, String path, String line, String sub, List<In> fields, {String idKey = 'id'}) =>
    _e(icon, title, ResourcePage(Res(title, path,
        line: line, sub: sub, idKey: idKey, add: fields, addPath: path, edit: fields, editPath: '$path/{$idKey}', deletePath: '$path/{$idKey}')));

final myRecords = <(String, List<Entry>)>[
  ('My profile records', [
    _record(Icons.school_outlined, 'Education & Memberships', '/faculty/education', '{degree}  {branch}{society_name}', '{college} • {university} • {year} • {percentage}', const [
      In('degree', 'Degree'),
      In('branch', 'Branch'),
      In('college', 'College'),
      In('university', 'University'),
      In('year', 'Year'),
      In('percentage', 'Percentage'),
      In('society_name', 'Professional society (membership)'),
      In('status', 'Membership status', options: ['Active', 'Inactive']),
    ]),
    _record(Icons.work_outline, 'Teaching Experience', '/faculty/experience', '{designation}  {institution_name}', '{department} • {from_date} to {to_date} • {period}', const [
      In('designation', 'Designation', required: true),
      In('institution_name', 'Institution', required: true),
      In('university', 'University'),
      In('department', 'Department'),
      In('from_date', 'From', kind: _date),
      In('to_date', 'To', kind: _date),
      In('period', 'Period'),
    ]),
    _record(Icons.factory_outlined, 'Industry Experience', '/faculty/experience/industry', '{job_title}  {company}', '{location} • {from_date} to {to_date} • {period}', const [
      In('job_title', 'Job title', required: true),
      In('company', 'Company', required: true),
      In('location', 'Location'),
      In('from_date', 'From', kind: _date),
      In('to_date', 'To', kind: _date),
      In('period', 'Period'),
    ]),
    _record(Icons.workspace_premium_outlined, 'Ph.D.', '/faculty/phd', '{thesis_title}{status}', '{status} • {guide_name} • {register_no}', const [
      In('status', 'Status', options: ['Yes', 'No', 'Pursuing']),
      In('thesis_title', 'Thesis title'),
      In('register_no', 'Register number'),
      In('guide_name', 'Guide'),
      In('orcid_id', 'ORCID iD'),
    ], idKey: 'phd_id'),
    _record(Icons.event_note_outlined, 'Events', '/faculty/events', '{event_name}', '{category} • {organizer} • {event_date}', const [
      In('category', 'Category', options: ['Resource Person', 'FDP', 'Seminar', 'Workshop'], required: true),
      In('organizer_type', 'I', options: ['organized', 'participated']),
      In('event_name', 'Event', required: true),
      In('organizer', 'Organizer'),
      In('event_date', 'Date', kind: _date),
      In('url', 'Link'),
    ]),
    _record(Icons.science_outlined, 'Research', '/faculty/research', '{title}', '{category} • {publisher_organizer} • {publication_date}', const [
      In('category', 'Category', options: ['Conference', 'Journal', 'Patent', 'Book Chapter'], required: true),
      In('title', 'Title', required: true),
      In('author_names', 'Authors'),
      In('abstract', 'Abstract', kind: _area),
      In('keywords', 'Keywords'),
      In('publication_date', 'Publication date'),
      In('publisher_organizer', 'Publisher / organizer'),
      In('issn_isbn', 'ISSN / ISBN'),
      In('volume_issue', 'Volume / issue'),
      In('pages', 'Pages'),
    ]),
  ]),
];

const _mapPath = '/department-admin/subject-class-mappings';
const subjectClassMappings = ResourcePage(Res(
  'Subjects of Each Class',
  _mapPath,
  line: '{subject.subject_code}{subject.code}  {subject.subject_name}{subject.name}',
  sub: '{class.name} • Sem {semester} • {academic_year} • Core {is_core} • {status}',
  add: [
    In('subject_id', 'Subject', from: '/department-admin/faculty-allocations/subjects', show: '{code}  {name}', required: true, number: true),
    In('class_id', 'Class', from: '/department-admin/faculty-allocations/classes', required: true, number: true),
    In('semester', 'Semester', options: ['1', '2', '3', '4', '5', '6', '7', '8'], required: true),
    In('academic_year', 'Academic year (2026-2027)', required: true),
    In('is_core', 'Core subject', options: ['true', 'false']),
  ],
  addPath: _mapPath,
  edit: [In('is_core', 'Core subject', options: ['true', 'false']), In('status', 'Status', options: ['active', 'inactive'])],
  editPath: '$_mapPath/{id}',
  deletePath: '$_mapPath/{id}',
));

const approvedPlans = DataPage('Approved Lesson Plans', '/department-admin/academics/course-plans/history');

/// Opens the date and hour pickers, then shows the requests.
class _AskCover extends StatelessWidget {
  const _AskCover();
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Hour Cover')),
        body: Center(
          child: FilledButton.icon(
              icon: const Icon(Icons.event), label: const Text('Pick the day and hour'), onPressed: () => askHourCover(context)),
        ),
      );
}

final substitutionNotices = ResourcePage(Res(
  'Substitution Notices',
  '/faculty/notifications/all',
  line: '{Subject.name}  •  {Class.name}',
  sub: '{requestedByFaculty.first_name} • {message} • {status}',
  filters: const ['status'],
  actions: [
    Act('Accept', '/faculty/notifications/{id}/accept', method: 'POST', when: (r) => r['status'] == 'pending'),
    Act('Reject', '/faculty/notifications/{id}/reject',
        method: 'POST', inputs: const [In('rejection_reason', 'Reason', required: true)], when: (r) => r['status'] == 'pending'),
  ],
));

/// The HOD's view of one teacher's week, with their leave.
class StaffTimetablePage extends StatelessWidget {
  const StaffTimetablePage({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Staff Timetable')),
        body: FutureBuilder<dynamic>(
          future: Api.instance.data('/department-admin/faculty-allocations/faculty', query: {'all': 'true'}),
          builder: (context, snap) {
            if (snap.hasError) return Center(child: Text('${snap.error}'));
            if (!snap.hasData) return const Center(child: CircularProgressIndicator());
            return ListView(children: [
              for (final f in asRows(snap.data))
                ListTile(
                  title: Text('${f['Name'] ?? f['name']}'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(
                      builder: (_) => DataPage('${f['Name'] ?? f['name']}',
                          '/timetable/admin/faculty-timetable/${f['faculty_id'] ?? f['facultyId'] ?? f['id']}'))),
                ),
            ]);
          },
        ),
      );
}

const _mappingFields = [
  In('subject_id', 'Subject', from: '/department-admin/faculty-allocations/subjects', show: '{code}  {name}', number: true, required: true),
  In('class_id', 'Class', from: '/department-admin/faculty-allocations/classes', show: '{name}', number: true, required: true),
  In('semester', 'Semester', options: ['1', '2', '3', '4', '5', '6', '7', '8'], number: true, required: true),
  In('academic_year', 'Academic year (2026-2027)', required: true),
  In('credits', 'Credits', number: true, required: true),
  In('subject_type', 'Type (Theory+Practical = Theory cum Lab)', options: ['Theory', 'Theory+Practical', 'Project'], required: true),
  In('is_core', 'Core subject', options: _yesNo),
  In('status', 'Status', options: ['active', 'inactive']),
];

const curriculumMappings = ResourcePage(Res(
  'Curriculum Mapping',
  '/department-admin/subject-class-mappings',
  line: '{subject.code}  {subject.name}',
  sub: '{class.name} • Sem {semester} • {academic_year} • {status}',
  add: _mappingFields,
  edit: _mappingFields,
  deletePath: '/department-admin/subject-class-mappings/{id}',
));

const dailyMonitor = DataPage('Today\'s Attendance Monitor', '/attendance/hod/daily-monitor', top: [
  Act('Remind staff who have not marked', '/notifications/check-pending-attendance', method: 'POST'),
]);

const correctionRequests = ResourcePage(Res(
  'Attendance Corrections',
  '/attendance/correction-requests',
  line: '{facultyName}{faculty}',
  sub: '{date} • {reason} • {status}',
  actions: [
    Act('Approve', '/attendance/correction-requests/{id}/review', method: 'PATCH', body: {'action': 'approve'}),
    Act('Reject', '/attendance/correction-requests/{id}/review', method: 'PATCH', body: {'action': 'reject'}),
  ],
));

const workload = DataPage('Workload', '/attendance/workload');
const hourAlterations = ResourcePage(Res(
  'Hour Alterations',
  '/hour-alterations',
  line: '{date} • Period {period}',
  sub: '{status} • {reason}',
  actions: [
    Act('Accept', '/hour-alterations/{id}/substitute-response', method: 'PATCH', body: {'action': 'accept'}),
    Act('Decline', '/hour-alterations/{id}/substitute-response', method: 'PATCH', body: {'action': 'reject'}),
  ],
));

const pastAccessMine = DataPage('Past Record Access', '/past-access/mine', top: [
  Act('Ask for access', '/past-access', method: 'POST', inputs: [In('reason', 'Why do you need it?', kind: _area, required: true)]),
]);

const pastStudents = ResourcePage(Res('Past Students', '/past-access/students', line: '{name}{firstName} {lastName}', sub: '{rollNumber} • {batch} • Sem {semester} • {status}', filters: ['batch', 'status']));

const timetableAlterations = ResourcePage(Res(
  'Timetable Alterations',
  '/faculty/timetable/alterations',
  line: '{date}{alteration_date} • {type}{alteration_type}',
  sub: '{status} • {reason}',
  deletePath: '/faculty/timetable/alterations/{id}',
));

const alterationQueue = ResourcePage(Res('Alterations Waiting to be Applied', '/faculty/alteration/apply-queue', line: '{requester}{facultyName}', sub: '{date} • {status}', actions: [
  Act('Apply', '/faculty/alteration/{id}/apply', method: 'POST'),
]));

const myAlterationRequests = ResourcePage(Res('My Alteration Requests', '/faculty/alteration-plan/my-requests', line: '{date} • Period {period}', sub: '{status} • {substitute}'));

const leaveApplications = ResourcePage(Res(
  'My Leave Applications',
  '/faculty/leave-request/my-applications',
  line: '{leaveType}{leave_type}',
  sub: '{startDate}{start_date} • {status}',
  actions: [
    Act('Withdraw', '/faculty/leave-request/{id}/withdraw', method: 'DELETE'),
    Act('Delete', '/faculty/leave-request/{id}', method: 'DELETE'),
  ],
));

const _driveFields = [
  In('company_name', 'Company', required: true),
  In('role', 'Role'),
  In('package', 'Package'),
  In('drive_date', 'Drive date', kind: _date),
  In('description', 'Details', kind: _area),
];

const placement = [
  ResourcePage(Res('Placement Drives', '/faculty/placement/drives', line: '{company_name}{companyName}{company}', sub: '{role} • {drive_date}{date}', add: _driveFields, bulk: 'placement-drives')),
  DataPage('Placement Overview', '/faculty/placement/overview'),
  DataPage('Placement Statistics', '/faculty/placement/stats'),
];

/// The server keeps some of these to one of the two roles.
List<(String, List<Entry>)> teachingExtras({required bool hod}) => [
  ('Leave and alterations', [
    _e(Icons.list_alt, 'My Leave Records', myLeaves),
    _e(Icons.assignment_outlined, 'My Leave Applications', leaveApplications),
    _e(Icons.swap_horiz, 'My Alteration Requests', myAlterationRequests),
    _e(Icons.playlist_add_check, 'Alterations to Apply', alterationQueue),
    if (!hod) _e(Icons.edit_calendar_outlined, 'Timetable Alterations', timetableAlterations),
    _e(Icons.more_time, 'Hour Alterations', hourAlterations),
    _e(Icons.notifications_active_outlined, 'Substitution Notices', substitutionNotices),
    _e(Icons.swap_calls, 'Ask a Colleague to Take My Hour', const _AskCover()),
  ]),
  ('Teaching', [
    _e(Icons.work_history_outlined, 'Workload', workload),
    if (hod) _e(Icons.alarm_on_outlined, 'First Hour & Hours Today', const FirstHourPage()),
    if (hod) _e(Icons.quiz_outlined, 'Internal Exams', internalExamsPage()),
    _e(Icons.event_available_outlined, 'Internal Exam Attendance', examDayPage()),
    if (!hod) _e(Icons.pending_actions_outlined, 'Pending Attendance', pendingHoursPage()),
    _e(Icons.groups_2_outlined, 'Coaching Classes', const CoachingPage()),
    if (hod) _e(Icons.science_outlined, 'Lab Batches', const LabBatchesPage()),
    if (hod) _e(Icons.map_outlined, 'Curriculum Mapping', curriculumMappings),
    _e(Icons.assessment_outlined, 'Attendance Reports', const DataPage('Attendance Reports', '/attendance/reports/comprehensive')),
    _e(Icons.rule, 'Attendance Corrections', correctionRequests),
    _e(Icons.calendar_view_week_outlined, 'Class Timetables', const TimetableMastersPage()),
  ]),
  if (!hod) ('Placement coordinator', [
    _e(Icons.business_center_outlined, 'Placement Drives', placement[0]),
    _e(Icons.pie_chart_outline, 'Placement Overview', placement[1]),
    _e(Icons.query_stats, 'Placement Statistics', placement[2]),
  ]),
];

final hodExtras = <(String, List<Entry>)>[
  ('Department', [
    _e(Icons.groups_outlined, 'Student Directory', principalStudents()),
    _e(Icons.badge_outlined, 'Faculty Directory', principalFaculty()),
    _e(Icons.people_alt_outlined, 'Coordinators', coordinators),
    _e(Icons.link, 'Subjects of Each Class', subjectClassMappings),
    _e(Icons.menu_book_outlined, 'Department Subjects', const DataPage('Department Subjects', '/department-admin/subjects')),
    _e(Icons.calendar_view_week_outlined, 'Staff Timetable', const StaffTimetablePage()),
    _e(Icons.notifications_outlined, 'Department Notifications', const DataPage('Department Notifications', '/department-admin/academics/notifications')),
    _e(Icons.history_edu_outlined, 'Approved Lesson Plans', approvedPlans),
    _e(Icons.monitor_heart_outlined, 'Attendance Monitor', dailyMonitor),
    _e(Icons.table_chart_outlined, 'Department Attendance', attendanceOverview),
    _e(Icons.school_outlined, 'Semester Results', semesterResults),
    _e(Icons.event_outlined, 'Planner', planner()),
    _e(Icons.inventory_2_outlined, 'Past Record Access', pastAccessMine),
    _e(Icons.history_edu, 'Past Students', pastStudents),
    _e(Icons.campaign_outlined, 'Post Announcements', announcements()),
  ]),
  ...teachingExtras(hod: true),
];
