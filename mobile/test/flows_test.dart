// Work that passes from one login to another, done by tapping the app's own screens against a LOCAL
// test server prepared with a student, a teacher and an HOD in one class that has a lesson today.
//   flutter test test/flows_test.dart --dart-define=SMOKE_LOGINS=<json> --dart-define=FLOW=<json> \
//     --dart-define=API_BASE=http://localhost:3031/api/v1
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:ns_erp/core/api.dart';
import 'package:ns_erp/core/resource.dart';
import 'package:ns_erp/features/exam/exam_cell.dart';
import 'package:ns_erp/features/faculty/approvals_page.dart';
import 'package:ns_erp/features/faculty/attendance_page.dart';
import 'package:ns_erp/features/faculty/leave_page.dart' show FacultyLeavePage;
import 'package:ns_erp/features/faculty/mark_attendance_page.dart';
import 'package:ns_erp/features/faculty/marks_page.dart';
import 'package:ns_erp/features/hod/approvals_page.dart';
import 'package:ns_erp/features/staff/portal.dart';
import 'package:ns_erp/features/student/leave_page.dart';
import 'package:ns_erp/features/student/marks_page.dart';
import 'package:ns_erp/features/student/portfolio_page.dart';
import 'package:ns_erp/features/web/screens.dart';

import 'harness.dart';

const flowFile = String.fromEnvironment('FLOW');
const only = String.fromEnvironment('ONLY');

void main() {
  testWidgets('work moves between logins', (tester) async {
    final h = Harness(tester);
    final flow = jsonDecode(File(flowFile).readAsStringSync()) as Map<String, dynamic>;

    /// One step: a failure is recorded and the rest still run.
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

    Future<void> button(String text) => tapOne(find.text(text).hitTestable());

    Future<void> choose(String label, String contains) async {
      final f = find.widgetWithText(DropdownButtonFormField<String>, label);
      final menu = tester.widget<DropdownButton<String>>(find.descendant(of: f, matching: find.byType(DropdownButton<String>)));
      final value = menu.items!.map((i) => i.value!).where((v) => v.toLowerCase().contains(contains.toLowerCase())).firstOrNull;
      if (value == null) throw StateError('"$label" has no choice like "$contains"');
      tester.state<FormFieldState<String>>(f).didChange(value);
      await tester.pump();
    }

    Future<void> type(String label, String value) async {
      await tester.enterText(find.widgetWithText(TextField, label), value);
      await tester.pump();
    }

    Future<List<Map>> list(String path, [String root = 'data']) async => (await h.rows(path, root)).whereType<Map>().toList();

    await h.run(() async {
      final student = flow['studentId'];

      // ---------------- set up the class through the app ----------------
      await h.login('super');
      final dept = (await list('/departments')).firstWhere((d) => d['id'] == flow['dept']);
      await step('Super admin makes the test HOD head of ${dept['short_name']}', () async {
        await h.open(departments(edit: true));
        if (!await h.openRecord('${dept['full_name']}')) return 'department not listed';
        await button('Assign HOD');
        final form = await h.fill({'faculty_id': 'Check Hod (RC-HOD)'});
        return form ?? ((await list('/departments')).any((d) => d['id'] == flow['dept'] && d['headOfDepartment'] == 'Check Hod') ? null : 'server still shows the old HOD');
      });

      await h.login('hod');
      await step('HOD makes the teacher class in-charge', () async {
        await h.open(const ClassInchargeManagePage());
        await tapOne(find.text('${flow['className']}'));
        return h.fill({'who': 'rc-faculty'});
      });
      await step('HOD allocates the subject to the teacher', () async {
        await h.open(const SubjectAllocationPage());
        await tapOne(find.byType(FloatingActionButton));
        await choose('Subject *', '${flow['code']}');
        await choose('Semester *', '${flow['semester']}');
        await choose('Class *', '${flow['className']}');
        await choose('Faculty *', 'rc-faculty');
        return h.fill({'periods': '3', 'hours': '45'});
      });

      // ---------------- student leave: student -> in-charge -> HOD ----------------
      await h.login('student');
      await step('Student applies for leave', () async {
        await h.open(const LeavePage());
        await button('Apply');
        await choose('Leave type', 'Casual');
        await choose('Reason category', 'Personal');
        await tapOne(find.text('From'));
        await button('OK');
        await tapOne(find.text('To'));
        await button('OK');
        await type('Reason', 'ZZFLOW student leave');
        await button('Submit application');
        return h.message() ?? ((await list('/student-leaves/approvals/my-applications')).any((l) => l['reason'] == 'ZZFLOW student leave') ? null : 'not on the server');
      });
      await h.login('faculty');
      await step('Class in-charge approves the student leave', () async {
        await h.open(const ClassInchargePage());
        await button('Approve');
        await button('Confirm');
        final m = h.message();
        return m == 'Saved' ? null : m ?? 'no confirmation';
      });
      await h.login('hod');
      await step('HOD gives the final approval', () async {
        await h.open(const HodApprovalsPage());
        await button('Student leave');
        await button('Approve');
        await button('Confirm');
        final m = h.message();
        return m == 'Saved' ? null : m ?? 'no confirmation';
      });
      await h.login('student');
      await step('Student sees the leave approved', () async {
        final mine = (await list('/student-leaves/approvals/my-applications')).firstWhere((l) => l['reason'] == 'ZZFLOW student leave');
        await h.open(const LeavePage());
        return mine['overall_status'] == 'approved' && find.textContaining('HOD: approved').evaluate().isNotEmpty ? null : 'status is ${mine['overall_status']}';
      });

      // ---------------- attendance: teacher -> HOD -> student ----------------
      await h.login('faculty');
      await step('Teacher marks today\'s attendance', () async {
        // this screen opens the marking page by route, so it needs a router around it
        await tester.pumpWidget(ProviderScope(
            retry: (_, __) => null,
            child: MaterialApp.router(
                key: UniqueKey(),
                routerConfig: GoRouter(routes: [
                  GoRoute(path: '/', builder: (_, __) => const FacultyAttendancePage()),
                  GoRoute(path: '/faculty/attendance/mark', builder: (_, state) {
                    final x = state.extra as Map<String, dynamic>;
                    return MarkAttendancePage(
                        slot: Map<String, dynamic>.from(x['slot'] as Map),
                        date: x['date'] as String,
                        students: (x['students'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList());
                  }),
                ]))));
        await h.settle();
        await tapOne(find.textContaining('${flow['subject']}'));
        await button('Mark everyone present');
        await button('Submit attendance');
        final m = h.message();
        final date = DateTime.now().toIso8601String().substring(0, 10);
        final saved = jsonEncode(await Api.instance.get('/attendance/faculty/timetable/$date'));
        if (m == 'Attendance saved') return null;
        return 'message: $m / day: ${saved.length > 400 ? saved.substring(0, 400) : saved}';
      });
      await h.login('hod');
      await step('HOD approves the attendance', () async {
        await h.open(const HodApprovalsPage());
        await button('Attendance');
        // our class sorts among those waiting; approve the first waiting one
        await tapOne(find.widgetWithText(FilledButton, 'Approve'));
        final m = h.message();
        return m == 'Attendance approved' ? null : m ?? 'no confirmation';
      });
      await h.login('student');
      await step('Student sees the attendance', () async {
        final body = jsonEncode(await Api.instance.get('/student/attendance/student/$student'));
        return body.contains('${flow['code']}') || body.contains('${flow['subject']}') ? null : 'the subject is not in the student\'s attendance';
      });

      // ---------------- staff leave: teacher -> HOD -> principal ----------------
      await h.login('faculty');
      await step('Teacher applies for leave', () async {
        await h.open(const FacultyLeavePage());
        await tapOne(find.byType(FloatingActionButton));
        await choose('Leave type', 'Casual');
        await tapOne(find.textContaining('From').hitTestable());
        await button('OK');
        await tapOne(find.textContaining('To').hitTestable().last);
        await button('OK');
        await type('Reason', 'ZZFLOW staff leave');
        await button('Send request');
        final m = h.message();
        return m == null || m.startsWith('Leave request sent') ? null : m;
      });
      await h.login('hod');
      await step('HOD approves the staff leave', () async {
        await h.open(const HodApprovalsPage());
        await button('Approve');
        await button('Yes');
        return h.message()?.startsWith('Approved') == true ? null : 'no confirmation';
      });
      await h.login('principal');
      await step('Principal gives the final approval', () async {
        await h.open(const PrincipalApprovalsPage());
        await button('Approve');
        await button('Yes');
        final m = h.message();
        return m == 'Leave approved' ? null : m ?? 'no confirmation';
      });
      await h.login('faculty');
      await step('Teacher sees the leave approved', () async {
        final mine = (await list('/leave/my-leaves')).where((l) => '${l['reason']}' == 'ZZFLOW staff leave').firstOrNull;
        return mine != null && '${mine['status']}'.toLowerCase() == 'approved' ? null : 'status is ${mine?['status']}';
      });

      // ---------------- internal marks: teacher -> exam cell -> student ----------------
      await h.login('faculty');
      await step('Teacher enters and submits internal marks', () async {
        await h.open(const FacultyMarksPage());
        await tapOne(find.textContaining('${flow['subject']}'));
        final values = {'int': '60', 'as1': '15', 'as2': '15', 'ph': '40', 'wh': '45'};
        final done = <String>{};
        for (var screen = 0; screen < 80; screen++) {
          for (final e in find.byType(TextFormField).evaluate().toList()) {
            final key = (e.widget.key as ValueKey<String>?)?.value;
            if (key == null || done.contains(key)) continue;
            final field = key.split('-').last;
            final v = switch (field) { 'internal100' => values['int']!, 'presentHours' => values['ph']!, 'workingHours' => values['wh']!, _ => values['as1']! };
            await tester.enterText(find.byKey(ValueKey(key)), v);
            done.add(key);
          }
          await tester.drag(find.byType(Scrollable).last, const Offset(0, -500));
          await tester.pump(const Duration(milliseconds: 100));
        }
        await button('Submit');
        await tapOne(find.widgetWithText(TextButton, 'Submit'));
        final m = h.message();
        return m == 'Marks submitted' ? null : m ?? 'no confirmation (${done.length} boxes filled)';
      });
      await h.login('exam');
      await step('Exam Cell reviews and publishes', () async {
        await h.open(const ExamCellHome());
        await button('Submissions');
        await tapOne(find.textContaining('${flow['subject']}'));
        await button('Start review');
        var m = h.message();
        if (m != null && m != 'Marked under review') return m;
        await button('Publish');
        await button('Yes');
        m = h.message();
        return m == 'Results published' ? null : m ?? 'no confirmation';
      });
      await h.login('student');
      await step('Student sees the published marks', () async {
        await h.open(const MarksPage());
        if (find.text('Internal exams').evaluate().isNotEmpty && find.textContaining('${flow['subject']}').evaluate().isNotEmpty) return null;
        return 'the internal marks are not on the student screen';
      });

      // ---------------- portfolio: student -> in-charge ----------------
      await step('Student adds a project', () async {
        await h.open(const PortfolioPage());
        await tapOne(find.byType(FloatingActionButton));
        return h.fill({'title': 'ZZFLOW project', 'description': 'test', 'status': 'completed', 'startDate': '2026-11-01'});
      });
      await h.login('faculty');
      await step('Class in-charge approves the project', () async {
        await h.open(const ClassInchargePage());
        await button('Projects');
        await button('Approve');
        await button('Confirm');
        final m = h.message();
        return m == 'Saved' ? null : m ?? 'no confirmation';
      });
      await h.login('student');
      await step('Student sees the project approved', () async {
        final p = (await list('/student/projects')).where((p) => p['title'] == 'ZZFLOW project').firstOrNull;
        return p?['approvalStatus'] == 'approved' ? null : 'status is ${p?['approvalStatus']}';
      });

      // ---------------- announcement: super admin -> student ----------------
      await h.login('super');
      await step('Super admin posts an announcement', () async {
        await h.open(announcements(all: true));
        await tapOne(find.byType(FloatingActionButton));
        return h.fill({'title': 'ZZFLOW notice', 'message': 'for students', 'targetRole': 'student'});
      });
      await h.login('student');
      await step('Student receives the announcement', () async {
        await h.open(announcements(post: false));
        return find.text('ZZFLOW notice').evaluate().isNotEmpty ? null : 'not shown to the student';
      });

      // ---------------- promotion and undo ----------------
      await h.login('super');
      await step('Super admin promotes a class and undoes it', () async {
        final groups = await list('/promotions/groups');
        final g = groups.reduce((a, b) => a['students'] <= b['students'] ? a : b);
        await h.open(promotionGroupsPage());
        final tile = find.descendant(of: find.byType(ResourcePage), matching: find.byType(ListTile));
        await tester.enterText(find.widgetWithText(TextField, 'Search'), '"departmentId":${g['departmentId']},"batch":"${g['batch']}","semester":${g['semester']}');
        await tester.pump();
        await tapOne(tile);
        await tapOne(find.widgetWithText(FilledButton, 'Promote ${g['students']}'));
        await button('Yes');
        var m = h.message();
        if (m != 'Promoted') return m ?? 'no confirmation';
        await h.open(promotionHistoryPage());
        await tapOne(tile);
        m = await h.press('Undo promotion', {});
        if (m != null) return m;
        final after = await list('/promotions/groups');
        return after.any((x) => x['departmentId'] == g['departmentId'] && x['batch'] == g['batch'] && x['semester'] == g['semester'] && x['students'] == g['students']) ? null : 'the class did not come back';
      });
    });

    h.report();
  }, skip: flowFile.isEmpty, timeout: const Timeout(Duration(minutes: 20)));
}

Widget promotionGroupsPage() => superMenu.expand((g) => g.$2).firstWhere((e) => e.$2 == 'Promotion').$3();
Widget promotionHistoryPage() => superMenu.expand((g) => g.$2).firstWhere((e) => e.$2 == 'Promotion History').$3();
