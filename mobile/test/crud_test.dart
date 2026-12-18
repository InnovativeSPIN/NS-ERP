// Drives the app's own forms and buttons against a LOCAL test server: add, edit, every row button,
// delete. It WRITES data, so it refuses to run against anything but localhost.
//   flutter test test/crud_test.dart --dart-define=SMOKE_LOGINS=<json> --dart-define=API_BASE=http://localhost:3031/api/v1
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/features/web/screens.dart';

import 'harness.dart';

void main() {
  testWidgets('add, edit, buttons, delete', (tester) async {
    final h = Harness(tester);
    await h.run(() async {
      await h.login('super');

      // HOD and in-charge logins are staff records, so (as on the website) they appear under Faculty, not Admins
      await h.open(admins);
      await tester.tap(find.byType(FloatingActionButton));
      await h.settle();
      h.note('Admins: add an in-charge', await h.fill({'name': 'ZZADM Incharge', 'email': 'zzadm@example.test', 'role_id': 'timetable-incharge', 'phone': '9000000001', 'faculty_college_code': 'ZZADMC', 'password': 'Zzqa!Temp-7731'}));
      await h.expectJson('Admins: the new in-charge is listed under Faculty', '/faculty?limit=2000', (x) => jsonEncode(x).contains('ZZADM'));
      await h.rowButton('Admins: edit', () => admins, 'examcell@', 'Edit', {'designation': 'ZZ edited'});
      await h.expectJson('Admins: edit reached the server', '/users?limit=500', (x) => jsonEncode(x).contains('ZZ edited'));
      await h.rowButton('Admins: deactivate', () => admins, 'examcell@', 'Deactivate', {});
      await h.rowButton('Admins: activate', () => admins, 'examcell@', 'Activate', {});
      await h.crud(
        'Faculty',
        () => faculty(edit: true, upload: true),
        add: {
          'Name': 'ZZQA Teacher', 'email': 'zzqa-fac@example.test', 'faculty_college_code': 'ZZQAF', 'designation': 'Assistant Professor',
          'department_id': null, 'phone_number': '9000000002', 'gender': 'Female', 'date_of_birth': '1990-01-05',
          'date_of_joining': '2020-06-01', 'staff_type': 'teaching',
        },
        token: 'ZZQA',
        list: '/faculty?limit=2000',
        edit: {'designation': 'ZZQA edited'},
        buttons: [('Change status', {'status': 'on_leave'}), ('Change password', {'password': 'x1y2z3'}), ('Relieve', {'handover_to': null})],
      );
      await h.crud(
        'Students',
        () => students(edit: true),
        add: {
          'firstName': 'ZZQA', 'lastName': 'Pupil', 'email': 'zzqa-stu@example.test', 'phone': '9000000003', 'gender': 'female',
          'departmentId': null, 'classId': null, 'batch': '2026-2030', 'semester': '1', 'rollNumber': 'ZZQAR1', 'admissionNo': 'ZZQAA1',
          'emisNo': 'ZZQAE1',
        },
        token: 'ZZQA',
        list: '/students?limit=5000',
        edit: {'phone': '9000000004'},
        buttons: [
          ('Performance', {}), ('Attendance', {}), ('Projects', {}),
          ('Change status', {'status': 'inactive'}), ('Change password', {'password': 'Zzqa!Temp-8842'}),
        ],
      );
      await h.crud(
        'Support Staff',
        () => supportStaff(edit: true),
        add: {'name': 'ZZQA Helper', 'category': 'Office', 'phone': '9000000005', 'gender': 'Male', 'status': 'active'},
        token: 'ZZQA',
        list: '/support-staff',
        edit: {'designation': 'ZZQA edited'},
      );
      await h.crud(
        'Departments',
        () => departments(edit: true),
        add: {'short_name': 'ZZQ', 'full_name': 'ZZQA Department'},
        token: 'ZZQA',
        list: '/departments',
        edit: {'full_name': 'ZZQA Department edited'},
      );
      await h.crud(
        'Classes',
        () => classes(edit: true),
        add: {'name': 'ZZQA Class', 'department_id': null, 'semester': '3', 'batch': '2026-2030', 'section': 'Z', 'academic_year': '2026-2027', 'capacity': '30', 'status': 'active'},
        token: 'ZZQA',
        list: '/classes',
        edit: {'room': 'ZZ-1'},
      );
      await h.crud(
        'Subjects',
        () => subjects,
        add: {
          'code': 'ZZQA101', 'name': 'ZZQA Subject', 'department_id': null, 'semester': '3', 'sem_type': 'odd', 'academic_year': '2026-2027',
          'year': '2', 'batch': '2026-2030', 'credits': '3', 'type': 'Theory', 'is_elective': 'No', 'is_laboratory': 'No',
        },
        token: 'ZZQA',
        list: '/admin/subjects',
        edit: {'credits': '4'},
      );
      await h.crud('Holidays', () => holidays, add: {'date': '2027-01-26', 'name': 'ZZQA Holiday'}, token: 'ZZQA', list: '/holidays');
      await h.crud(
        'Planner',
        () => planner(edit: true),
        add: {'title': 'ZZQA Event', 'category': 'Academic', 'event_date': '2027-02-01', 'start_time': '10:00', 'venue': 'ZZ Hall', 'notes': 'ZZQA'},
        token: 'ZZQA',
        list: '/principal/events',
        root: 'data.events',
        edit: {'title': 'ZZQA Event edited'},
      );
      await h.crud(
        'Announcements',
        () => announcements(all: true),
        add: {'title': 'ZZQA Notice', 'message': 'ZZQA message', 'type': 'general', 'priority': 'low', 'targetRole': 'all'},
        token: 'ZZQA',
        list: '/announcements/admin',
      );

      await h.topAction('Settings', settings, 'Change attendance percentages',
          {'percentages.minimum': '76', 'percentages.medical': '66', 'percentages.condonation': '66'});
      await h.expectJson('Settings saved', '/college-settings', (b) => '${b['data']['percentages']}'.contains('76'));
      await h.topAction('Settings restore', settings, 'Change attendance percentages',
          {'percentages.minimum': '75', 'percentages.medical': '65', 'percentages.condonation': '65'});
      await h.topAction('Backup now', backup, 'Back up now', {});
      await h.topAction('Security scan', backup, 'Run security scan', {});
      await h.topAction('Automation', automation, 'Change', {'autoBackup': 'off', 'backupTime': '02:00', 'reminders': 'No', 'reminderTime': '17:00'});
      await h.expectJson('Automation saved', '/executive/automation', (b) => jsonEncode(b).contains('17:00'));

      await h.login('academic');
      await h.crud(
        'Academic: Departments',
        () => departments(edit: true, delete: false),
        add: {'short_name': 'ZZA', 'full_name': 'ZZQB Department'},
        token: 'ZZQB',
        list: '/departments',
        edit: {'full_name': 'ZZQB Department edited'},
        noDelete: true,
      );
      await h.crud(
        'Academic: Classes',
        () => classes(edit: true),
        add: {'name': 'ZZQB Class', 'department_id': null, 'semester': '1'},
        token: 'ZZQB',
        list: '/classes',
        edit: {'room': 'ZZ-2'},
      );

      await h.login('principal');
      await h.crud(
        'Principal: Planner',
        () => planner(edit: true),
        add: {'title': 'ZZQC Event', 'category': 'Events', 'event_date': '2027-03-01'},
        token: 'ZZQC',
        list: '/principal/events',
        root: 'data.events',
      );

      await h.login('hod');
      await h.crud(
        'HOD: Announcement',
        () => announcements(),
        add: {'title': 'ZZQD Notice', 'message': 'ZZQD', 'targetRole': 'faculty'},
        token: 'ZZQD',
        list: '/announcements',
      );
      await h.crud(
        'HOD: My leave',
        () => myLeaves,
        add: {'leaveType': 'Casual', 'startDate': '2027-04-05', 'endDate': '2027-04-05', 'reason': 'ZZQE reason'},
        token: 'ZZQE',
        list: '/leave/my-leaves',
      );
      await h.topAction('Past access request', pastAccessMine, 'Ask for access', {'reason': 'ZZQF please'});

      await h.login('super');
      await h.rowButton('Access request approve', () => accessRequests, 'ZZQF', 'Approve', {});
      await h.expectJson('Access approved', '/past-access', (b) => jsonEncode(b).contains('approved'));
    });

    h.report();
  }, skip: logins.isEmpty, timeout: const Timeout(Duration(minutes: 15)));
}

// keeps the analyzer from complaining about the unused Flutter import in some setups
// ignore: unused_element
Widget _unused() => const SizedBox();
