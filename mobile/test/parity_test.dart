// First hour, exam day, internal exams, curriculum mapping, time limits, backups and
// guardians, driven by their buttons against a LOCAL test server (same defines as flows_test.dart).
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/intl.dart';
import 'package:ns_erp/core/api.dart';
import 'package:ns_erp/features/staff/first_hour.dart';
import 'package:ns_erp/features/student/family_page.dart';
import 'package:ns_erp/features/web/admin_tools.dart';
import 'package:ns_erp/features/web/screens.dart';

import 'harness.dart';

const flowFile = String.fromEnvironment('FLOW');

void main() {
  testWidgets('website parity: the buttons added last work', (tester) async {
    final h = Harness(tester);

    Future<void> step(String what, Future<String?> Function() body) async {
      try {
        h.note(what, await body());
      } catch (e) {
        h.note(what, '$e'.split('\n').first);
      }
    }

    Future<void> tapOne(Finder f) async {
      if (f.evaluate().isEmpty) throw StateError('nothing to tap: ${f.description}');
      await tester.ensureVisible(f.first);
      await tester.pump();
      await tester.tap(f.first);
      await h.settle();
    }

    final today = DateFormat('yyyy-MM-dd').format(DateTime.now());

    await h.run(() async {
      await h.login('hod');

      await step('First hour: HOD page lists today', () async {
        await h.open(const FirstHourPage());
        final shown = find.byType(Text).evaluate().map((e) => (e.widget as Text).data ?? '').join(' | ');
        // ignore: avoid_print
        print('PAGE ${shown.length > 400 ? shown.substring(0, 400) : shown}');
        return find.byType(Switch).evaluate().isEmpty && !shown.contains('Pending attendance') ? 'page did not load' : null;
      });
      await step('First hour: HOD enters an hour', () async {
        // pending hours come first, each with its own Enter button
        final enter = find.widgetWithText(FilledButton, 'Enter');
        if (enter.evaluate().isEmpty) return 'no hour with an Enter button';
        await tapOne(enter);
        if (find.byType(RosterPage).evaluate().isEmpty) return 'no roster';
        if (find.text('Save attendance').evaluate().isEmpty) return 'no students: ${h.message()}';
        await tapOne(find.text('Save attendance'));
        final m = h.message();
        return m != null && m.startsWith('Attendance saved') ? null : m ?? 'no confirmation';
      });

      await step('Internal exams: new duration', () async {
        await h.open(internalExamsPage());
        await tapOne(find.byType(FloatingActionButton));
        final p = await h.fill({'semester': null, 'number': 'Internal 2', 'from': today, 'to': today});
        return p;
      });
      await step('Internal exams: add an exam', () async {
        if (find.text('Add exam').evaluate().isEmpty) return 'no duration card';
        await tapOne(find.text('Add exam'));
        final p = await h.fill({'date': today, 'subject': null, 'ends': 'Hour 2'});
        if (p != null) return p;
        return find.textContaining('Hours 1 to 2').evaluate().isEmpty ? 'the exam is not listed' : null;
      });
      await step('Internal exam day: hours open to staff', () async {
        await h.open(examDayPage());
        return find.text('Try again').evaluate().isNotEmpty ? 'error' : null;
      });
      await step('Internal exams: delete the duration', () async {
        await h.open(internalExamsPage());
        await tapOne(find.byTooltip('Delete exam duration'));
        await tapOne(find.text('Yes'));
        final left = (await h.rows('/attendance/internal-exams', 'data.cycles')).where((c) => c['from_date'] == today);
        return left.isEmpty ? null : 'still on the server: ${h.message()}';
      });

      await step('Curriculum mapping: add', () async {
        await h.open(curriculumMappings);
        await tapOne(find.byType(FloatingActionButton));
        final p = await h.fill({
          'subject_id': null,
          'class_id': null,
          'semester': '7',
          'academic_year': '2031-2032',
          'credits': '3',
          'subject_type': 'Theory',
        });
        if (p != null) return p;
        return await h.record('/department-admin/subject-class-mappings', '2031-2032') == null ? 'not on the server' : null;
      });
      await step('Curriculum mapping: delete', () async {
        final made = await h.record('/department-admin/subject-class-mappings', '2031-2032');
        if (made == null) return 'nothing to delete';
        await h.open(curriculumMappings);
        if (!await h.openRecord('2031-2032')) return 'not listed';
        final p = await h.press('Delete', {});
        if (p != null) return p;
        return await h.record('/department-admin/subject-class-mappings', '2031-2032') == null ? null : 'still there';
      });
      await step('Nominal roll lists students', () async {
        await h.open(nominalRoll());
        return find.byType(ListTile).evaluate().isEmpty ? 'empty' : null;
      });

      await h.login('faculty');
      await step('Pending hours page loads', () async {
        await h.open(pendingHoursPage());
        return find.text('Pending Attendance').evaluate().isEmpty ? 'did not load' : null;
      });
      await step('Self appraisal document is built by the server', () async {
        final r = await Api.instance.dio.post<List<int>>('/faculty/download-profile',
            data: {
              'facultyData': {'name': 'Test', 'designation': 'AP', 'department': 'MECH', 'employeeId': 'T1'},
              'educationalQualifications': await Api.instance.data('/faculty/education'),
            },
            options: Options(responseType: ResponseType.bytes));
        return String.fromCharCodes(r.data!.take(2)) == 'PK' ? null : 'not a Word file';
      });
      await step('Faculty profile saves AICTE ID', () async {
        await Api.instance.put('/faculty/update-profile', data: {'AICTE_ID': 'ZZ-1'});
        final me = await Api.instance.data('/faculty/me/profile') as Map;
        final ok = me['AICTE_ID'] == 'ZZ-1';
        return ok ? null : 'not returned by the profile: ${me.keys.where((k) => '$k'.toLowerCase().contains('aicte'))}';
      });

      await h.login('student');
      await step('Guardian: add', () async {
        await h.open(const FamilyPage());
        await tapOne(find.byTooltip('Add guardian'));
        final p = await h.fill({'name': 'ZZ Guardian', 'relation': 'Uncle', 'phone': '9876543210'});
        if (p != null) return p;
        return find.text('ZZ Guardian').evaluate().isEmpty ? 'not listed' : null;
      });
      await step('Guardian: remove', () async {
        await tapOne(find.byTooltip('Remove guardian'));
        await tapOne(find.text('Yes'));
        return find.text('ZZ Guardian').evaluate().isEmpty ? null : 'still there';
      });

      await h.login('super');
      await step('Time limits: save', () async {
        await h.open(const HourLimitsPage());
        await tester.scrollUntilVisible(find.text('Save time limits'), 600, scrollable: find.byType(Scrollable).first);
        await tapOne(find.text('Save time limits'));
        final m = h.message();
        return m == 'Saved' ? null : m ?? 'no confirmation';
      });
      await step('Backup: log backup', () async {
        await h.open(const BackupsPage());
        await tapOne(find.text('Log Backup'));
        final m = h.message();
        return m == 'Backup made' ? null : m ?? 'no confirmation';
      });
      await step('Backup: settings save', () async {
        h.dropToasts();
        await tapOne(find.text('Settings'));
        final p = await h.fill({'retentionDays': '45'});
        if (p != null) return p;
        final s = await Api.instance.data('/executive/backup-security/status') as Map;
        final ok = '${s['settings']['retentionDays']}' == '45';
        await Api.instance.put('/executive/backup-security/settings', data: {'retentionDays': 30});
        return ok ? null : 'not saved';
      });
      await step('Report download: rows come back', () async {
        final rows = await h.rows('/students?limit=0');
        return rows.isEmpty ? 'no rows' : null;
      });
    });

    h.report();
  }, skip: flowFile.isEmpty || logins.isEmpty, timeout: const Timeout(Duration(minutes: 8)));
}
