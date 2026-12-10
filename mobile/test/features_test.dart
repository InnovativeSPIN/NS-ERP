// The screens added for website parity, driven by their buttons against a LOCAL test server.
// Run like flows_test.dart (same SMOKE_LOGINS, FLOW and API_BASE).
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/intl.dart';
import 'package:ns_erp/core/api.dart';
import 'package:ns_erp/core/form_page.dart';
import 'package:ns_erp/core/resource.dart';
import 'package:ns_erp/features/faculty/approvals_page.dart';
import 'package:ns_erp/features/faculty/leave_plan.dart';
import 'package:ns_erp/features/staff/attendance_tools.dart' hide Json;
import 'package:ns_erp/features/staff/timetable_edit.dart';
import 'package:ns_erp/features/web/admin_tools.dart';
import 'package:ns_erp/features/web/screens.dart';

import 'harness.dart';

const flowFile = String.fromEnvironment('FLOW');

void main() {
  testWidgets('new website-parity screens work', (tester) async {
    final h = Harness(tester);
    final flow = jsonDecode(File(flowFile).readAsStringSync()) as Map<String, dynamic>;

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

    /// Some requests take seconds (the server mails people): wait until it shows.
    Future<bool> eventually(Future<bool> Function() ok) async {
      for (var i = 0; i < 30; i++) {
        await h.settle();
        if (await ok()) return true;
        await Future<void>.delayed(const Duration(milliseconds: 500));
      }
      return false;
    }

    Future<List<Map>> list(String path, [String root = 'data']) async => (await h.rows(path, root)).whereType<Map>().toList();

    await h.run(() async {
      // ---------------- timetable editor (HOD) ----------------
      await h.login('hod');
      final before = (await list('/timetable-master')).where((t) => t['class_id'] == flow['classId'] && t['status'] == 'active').map((t) => t['id']).toList();
      dynamic id;
      // the server allows one active timetable per class, so the current one stands aside
      for (final old in before) {
        await Api.instance.patch('/timetable-master/$old/deactivate');
      }
      Finder card() => find.ancestor(of: find.textContaining('Room ZZT'), matching: find.byType(Card));
      Future<void> cardButton(String label) => tapOne(find.descendant(of: card(), matching: find.text(label)));
      Future<Map> master() async => (await list('/timetable-master')).firstWhere((t) => t['id'] == id);
      Future<List<Map>> slots() => list('/timetable-master/$id/slots');

      await step('Timetable: create', () async {
        await h.open(const TimetableMastersPage());
        await tapOne(find.byType(FloatingActionButton));
        final p = await h.fill({'class': '${flow['className']}', 'from': DateFormat('yyyy-MM-dd').format(DateTime.now()), 'room_no': 'ZZT'});
        if (p != null) return p;
        final made = (await list('/timetable-master')).where((t) => t['room_no'] == 'ZZT').firstOrNull;
        id = made?['id'];
        return id == null ? 'not on the server' : null;
      });

      await step('Timetable: set the in-charge', () async {
        await cardButton('Edit');
        final p = await h.fill({'class_coordinator_id': null});
        return p ?? ((await master())['class_coordinator_id'] == null ? 'not saved' : null);
      });

      await step('Timetable: add a period', () async {
        await cardButton('Periods');
        await tapOne(find.text('Free'));
        final form = tester.widget<FormPage>(find.byType(FormPage));
        final subject = form.fields.firstWhere((f) => f.key == 'subject').options.skip(1).firstOrNull;
        if (subject == null) return 'no subject to choose';
        final p = await h.fill({'subject': subject, 'room': 'ZZR', 'start': '09:00', 'end': '09:50'});
        return p ?? ((await slots()).any((s) => s['room'] == 'ZZR') ? null : 'not on the server');
      });

      await step('Timetable: change the period', () async {
        await tapOne(find.textContaining('ZZR'));
        final p = await h.fill({'room': 'ZZR2'});
        return p ?? ((await slots()).any((s) => s['room'] == 'ZZR2') ? null : 'not saved');
      });

      await step('Timetable: copy Monday to the week', () async {
        await tapOne(find.textContaining('ZZR2'));
        final p = await h.fill({'copy': 'Yes'});
        if (p != null) return p;
        final days = (await slots()).map((s) => s['day']).toSet();
        return days.length == 6 ? null : 'only on $days';
      });

      await step('Timetable: set a break', () async {
        await tapOne(find.byType(PopupMenuButton<String>));
        await tapOne(find.text('Break periods'));
        final period = (await list('/timetable-master/$id/period-slots'))[2];
        final tile = find.widgetWithText(SwitchListTile, 'Period ${period['id']}');
        if (!tester.widget<SwitchListTile>(tile).value) await tapOne(tile);
        final box = find.ancestor(of: tile, matching: find.byType(Card));
        await tester.enterText(find.descendant(of: box, matching: find.widgetWithText(TextField, 'Break name')), 'ZZ Tea');
        await tapOne(find.widgetWithText(FilledButton, 'Save breaks'));
        final made = (await slots()).where((s) => s['period_slot_id'] == period['id'] && s['session_type'] == 'break').length;
        return made == 6 ? null : '$made break periods on the server';
      });

      await step('Timetable: delete a period', () async {
        final count = (await slots()).length;
        await tapOne(find.byTooltip('Delete period'));
        await tapOne(find.text('Yes'));
        return (await slots()).length == count - 1 ? null : 'still there';
      });

      await step('Timetable: activate', () async {
        await h.open(const TimetableMastersPage());
        await cardButton('Activate');
        await tapOne(find.text('Yes'));
        return (await master())['status'] == 'active' ? null : 'status ${(await master())['status']}: ${h.message()}';
      });

      await step('Timetable: deactivate', () async {
        h.dropToasts();
        await cardButton('Deactivate');
        await tapOne(find.text('Yes'));
        return (await master())['status'] == 'active' ? 'still active: ${h.message()}' : null;
      });

      await step('Timetable: delete (drafts only)', () async {
        h.dropToasts();
        if (find.descendant(of: card(), matching: find.text('Delete')).evaluate().isNotEmpty) return 'offered on a used timetable';
        await Api.instance.post('/timetable-master', data: {
          'class_id': flow['classId'],
          'department_id': flow['dept'],
          'academic_year': '2030-2031',
          'semester': flow['semester'],
          'semester_type': 'odd',
          'batch': 'ZZ',
          'effective_from': DateFormat('yyyy-MM-dd').format(DateTime.now()),
          'room_no': 'ZZD',
        });
        final draft = (await list('/timetable-master')).firstWhere((t) => t['room_no'] == 'ZZD')['id'];
        await tester.pumpWidget(const SizedBox()); // forget the list loaded before the draft existed
        await h.settle();
        await h.open(const TimetableMastersPage());
        await tapOne(find.descendant(of: find.ancestor(of: find.textContaining('Room ZZD'), matching: find.byType(Card)), matching: find.text('Delete')));
        await tapOne(find.text('Yes'));
        return (await list('/timetable-master')).any((t) => t['id'] == draft) ? 'still listed' : null;
      });
      for (final old in before) {
        try {
          await Api.instance.patch('/timetable-master/$old/activate');
        } catch (_) {/* already active */}
      }

      // ---------------- leave with substitutes (teacher) ----------------
      await h.login('faculty');
      var day = DateTime.now().add(const Duration(days: 1));
      while (day.weekday != DateTime.thursday) {
        day = day.add(const Duration(days: 1));
      }
      Future<void> pickDate(String label) async {
        await tapOne(find.widgetWithText(OutlinedButton, label));
        await tapOne(find.byIcon(Icons.edit_outlined));
        await tester.enterText(find.descendant(of: find.byType(DatePickerDialog), matching: find.byType(TextField)), DateFormat('MM/dd/yyyy').format(day));
        await tapOne(find.text('OK'));
      }

      final mine = await Api.instance.data('/faculty/me/profile') as Map;
      await Api.instance.delete('/faculty/alteration-plan/abort-draft');
      String substitute = '';
      await step('Leave: find classes and ask a substitute', () async {
        await h.open(const LeavePlanPage());
        await pickDate('From');
        await pickDate('To');
        await tapOne(find.text('Find my classes'));
        final box = find.widgetWithText(DropdownButtonFormField<int>, 'Substitute');
        if (box.evaluate().isEmpty) return 'no classes found: ${h.message()}';
        final items = tester.widget<DropdownButton<int>>(find.descendant(of: box.first, matching: find.byType(DropdownButton<int>))).items!;
        final hod = items.where((i) => i.value == flow['hodId']).firstOrNull;
        if (hod == null) return 'HOD ${flow['hodId']} not offered, list has ${items.map((i) => i.value).toList()}';
        tester.state<FormFieldState<int>>(box.first).didChange(hod.value);
        await tester.pump();
        await tapOne(find.text('Send request'));
        return await eventually(() async => find.textContaining('Substitute: ').evaluate().isNotEmpty) ? null : 'not waiting: ${h.message()}';
      });

      await h.login('hod');
      await step('Leave: the substitute accepts', () async {
        await h.open(const SubstitutionsPage());
        await tapOne(find.text('For periods'));
        await tapOne(find.text('Accept'));
        if (find.text('Confirm').evaluate().isNotEmpty) await tapOne(find.text('Confirm'));
        List<Map> rows = [];
        final ok = await eventually(() async {
          rows = await list('/faculty/alteration-plan/my-requests');
          return rows.any((r) => r['status'] == 'approved');
        });
        substitute = '${rows.map((r) => r['status'])}';
        return ok ? null : 'not approved: $substitute ${h.message()}';
      });

      await h.login('faculty');
      await step('Leave: submit with the confirmed plan', () async {
        await h.open(const LeavePlanPage());
        final type = find.widgetWithText(DropdownButtonFormField<String>, 'Leave type');
        if (type.evaluate().isEmpty) return 'no apply section: ${h.message()}';
        tester.state<FormFieldState<String>>(type).didChange('Casual');
        await tester.enterText(find.widgetWithText(TextField, 'Reason'), 'ZZFLOW planned leave');
        await tapOne(find.text('Submit leave'));
        final done = await eventually(() async => (await list('/faculty/leave-request/my-applications')).any((l) => '${l['reason']}'.contains('ZZFLOW planned leave')));
        return done ? null : 'not on the server: ${h.message()} (${mine['faculty_id']})';
      });

      // ---------------- profile records ----------------
      Widget record(String title) => myRecords.first.$2.firstWhere((e) => e.$2 == title).$3();
      await h.crud('Teaching experience', () => record('Teaching Experience'),
          add: {'designation': 'ZZQA Lecturer', 'institution_name': 'ZZQA College'},
          edit: {'designation': 'ZZQA Reader'},
          token: 'ZZQA College',
          list: '/faculty/experience');
      await h.crud('Industry experience', () => record('Industry Experience'),
          add: {'job_title': 'ZZQA Engineer', 'company': 'ZZQA Works'}, edit: {'location': 'ZZQA Town'}, token: 'ZZQA Works', list: '/faculty/experience/industry');
      await h.crud('Education', () => record('Education & Memberships'),
          add: {'degree': 'ZZQA ME', 'branch': 'CSE', 'university': 'ZZQA Univ'}, edit: {'year': '2020'}, token: 'ZZQA ME', list: '/faculty/education');
      await h.crud('Events', () => record('Events'),
          add: {'category': 'FDP', 'event_name': 'ZZQA Meet'}, edit: {'organizer': 'ZZQA Club'}, token: 'ZZQA Meet', list: '/faculty/events');
      await h.crud('Research', () => record('Research'),
          add: {'category': 'Journal', 'title': 'ZZQA Paper'}, edit: {'keywords': 'ZZQA key'}, token: 'ZZQA Paper', list: '/faculty/research');
      await h.crud('Ph.D.', () => record('Ph.D.'),
          add: {'status': 'Pursuing', 'thesis_title': 'ZZQA Thesis'}, edit: {'guide_name': 'ZZQA Guide'}, token: 'ZZQA Thesis', list: '/faculty/phd');

      // ---------------- attendance extras ----------------
      await h.login('hod');
      await step('Lab batches: auto split and save', () async {
        await h.open(const LabBatchesPage());
        final box = find.byType(DropdownButtonFormField<int>);
        tester.state<FormFieldState<int>>(box).didChange(flow['classId'] as int);
        await h.settle();
        await tapOne(find.text('Auto split'));
        var m = h.message();
        if (m != 'Split into batch A and B') return m ?? 'no confirmation';
        h.dropToasts();
        await tapOne(find.text('Save batches'));
        m = h.message();
        return m == 'Batches saved' ? null : m ?? 'no confirmation';
      });
      await step('Coaching classes opens', () async {
        await h.open(const CoachingPage());
        return find.text('Try again').evaluate().isEmpty ? null : 'error';
      });
      await h.crud('Subjects of each class', () => subjectClassMappings,
          add: {'subject_id': null, 'class_id': null, 'semester': '7', 'academic_year': '2031-2032'},
          edit: {'status': 'inactive'},
          token: '2031-2032',
          list: '/department-admin/subject-class-mappings',
          noDelete: false);

      /// Opens a read-only page and reports the server's complaint, if it shows one.
      Future<String?> opens(Widget page) async {
        await h.open(page);
        if (find.text('Try again').evaluate().isEmpty) return null;
        return find.byType(Text).evaluate().map((x) => (x.widget as Text).data ?? '').join(' | ');
      }

      await step('Department subjects opens', () => opens(const DataPage('Department Subjects', '/department-admin/subjects')));
      await step('Department notifications open', () => opens(const DataPage('Notifications', '/department-admin/academics/notifications')));
      await step('Staff timetable: open a week', () async {
        await h.open(const StaffTimetablePage());
        await tapOne(find.byType(ListTile));
        return find.text('Try again').evaluate().isEmpty ? null : 'error';
      });
      await step('Lesson plan progress opens', () => opens(DataPage('Progress', '/faculty/academics/course-plans/progress?subjectId=${flow['subjectId']}&classId=${flow['classId']}')));

      await h.login('faculty');
      await step('Ask a colleague to take my hour', () async {
        await h.open(Builder(builder: (context) => Scaffold(body: TextButton(onPressed: () => askHourCover(context), child: const Text('ask')))));
        await tapOne(find.text('ask'));
        await tapOne(find.byIcon(Icons.edit_outlined));
        await tester.enterText(find.descendant(of: find.byType(DatePickerDialog), matching: find.byType(TextField)), DateFormat('MM/dd/yyyy').format(day.add(const Duration(days: 7))));
        await tapOne(find.text('OK'));
        if (find.byType(FormPage).evaluate().isEmpty) return 'no form: ${h.message()}';
        final p = await h.fill({'slot': null, 'who': null, 'reason': 'ZZFLOW cover'});
        return p ?? (await eventually(() async => true) ? null : 'no');
      });

      // ---------------- admin tools ----------------
      await h.login('super');
      await step('Promote All lists the groups', () async {
        await h.open(const PromoteAllPage());
        return find.text('Try again').evaluate().isEmpty && find.byIcon(Icons.error_outline).evaluate().isEmpty ? null : 'error';
      });
      await step('Student file template downloads', () async {
        final t = await Api.instance.get('/students/bulk/template');
        return t is String && t.contains(',') ? null : 'not a CSV: $t';
      });
      await step('Undo last bulk promotion: nothing to undo or asks first', () async {
        await h.open(const PromoteAllPage());
        await tapOne(find.text('Undo last promotion'));
        final m = h.message();
        return m == 'There is no promotion to undo' || find.byType(AlertDialog).evaluate().isNotEmpty ? null : m;
      });
      await step('Audit report: generate', () async {
        await tester.pumpWidget(const SizedBox());
        await h.open(const AuditReportsPage());
        await tapOne(find.byType(PopupMenuButton<String>));
        await tapOne(find.text('Generate'));
        final m = h.message();
        return m == 'Report generated' ? null : m;
      });
      await step('Audit report: schedule and delete', () async {
        await tapOne(find.byType(PopupMenuButton<String>));
        await tapOne(find.text('Schedule'));
        final p = await h.fill({'firstRun': DateFormat('yyyy-MM-dd').format(DateTime.now().add(const Duration(days: 3)))});
        if (p != null) return p;
        h.dropToasts();
        await tapOne(find.byTooltip('Delete schedule'));
        await tapOne(find.text('Yes'));
        final m = h.message();
        return m == 'Schedule deleted' ? null : m ?? 'no confirmation';
      });
      await step('Backup: back up now', () async {
        await h.open(const BackupsPage());
        await tapOne(find.text('Back up now'));
        final m = h.message();
        return m == 'Backup made' ? null : m;
      });
    });

    h.report();
  }, skip: flowFile.isEmpty || logins.isEmpty, timeout: const Timeout(Duration(minutes: 8)));
}
