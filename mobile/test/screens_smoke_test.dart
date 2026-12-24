// Opens every menu screen for every login against a LOCAL test server and reports what fails.
// Skipped unless run with:
//   flutter test test/screens_smoke_test.dart --dart-define=SMOKE_LOGINS=<json file> \
//     --dart-define=API_BASE=http://localhost:3031/api/v1
// The json file is {"password": "...", "super": "email", "principal": ..., "academic": ..., "hod": ..., "faculty": ...}.
// It only reads and opens forms; nothing is saved.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/api.dart';
import 'package:ns_erp/core/form_page.dart';
import 'package:ns_erp/core/resource.dart';
import 'package:ns_erp/features/faculty/leave_plan.dart';
import 'package:ns_erp/features/staff/leave_forms.dart' show LeaveOfficePage;
import 'package:ns_erp/features/student/family_page.dart';
import 'package:ns_erp/features/web/admin_tools.dart';
import 'package:ns_erp/features/web/screens.dart';

const logins = String.fromEnvironment('SMOKE_LOGINS');

void main() {
  testWidgets('every menu screen opens for every login', (tester) async {
    HttpOverrides.global = null; // real network, local server only
    final accounts = jsonDecode(File(logins).readAsStringSync()) as Map<String, dynamic>;
    tester.view.physicalSize = const Size(1200, 2600);
    tester.view.devicePixelRatio = 2;
    final problems = <String>[];

    final menus = <String, List<Entry>>{
      'super': [
        for (final g in superMenu) ...g.$2,
        (Icons.schedule, 'Hour time limits', () => const HourLimitsPage()),
      ],
      'principal': [for (final g in principalMenu(edit: true)) ...g.$2],
      'academic': [for (final g in academicMenu) ...g.$2],
      'hod': [for (final g in [...hodExtras, ...myRecords]) ...g.$2],
      'faculty': [
        for (final g in [...teachingExtras(hod: false), ...myRecords]) ...g.$2,
        (Icons.event, 'Leave with substitutes', () => const LeavePlanPage()),
      ],
      'student': [(Icons.people, 'References', () => const FamilyPage())],
      'exam': [(Icons.history, 'Past Records', () => pastRecords)],
      'leave': [(Icons.event_busy, 'Leave office', () => const LeaveOfficePage())],
    };

    Future<void> settle() async {
      for (var i = 0; i < 100; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 100));
        await tester.pump(const Duration(milliseconds: 400));
        if (i > 2 && find.byType(CircularProgressIndicator).evaluate().isEmpty) return;
      }
    }

    void check(String where) {
      Object? e;
      while ((e = tester.takeException()) != null) {
        problems.add('$where: ${'$e'.split('\n').first}');
      }
      if (find.byType(CircularProgressIndicator).evaluate().isNotEmpty) problems.add('$where: still loading');
      // placement pages are for coordinators only, here as on the website
      if (find.textContaining('placement coordinator').evaluate().isNotEmpty) return;
      if (find.text('Try again').evaluate().isNotEmpty) {
        final texts = find.byType(Text).evaluate().map((x) => (x.widget as Text).data ?? '').join(' | ');
        problems.add('$where: server error: $texts');
      }
      final snack = find.descendant(of: find.byType(SnackBar), matching: find.byType(Text)).evaluate();
      if (snack.isNotEmpty) problems.add('$where: message: ${(snack.first.widget as Text).data}');
    }

    await tester.runAsync(() async {
      for (final role in menus.keys) {
        if (accounts[role] == null) continue;
        FlutterSecureStorage.setMockInitialValues({});
        TokenStore.cached = null;
        final reply = await Api.instance.post('/auth/login', data: {'email': accounts[role], 'password': accounts['password']}) as Map;
        final data = reply['data'] is Map ? reply['data'] as Map : reply;
        await TokenStore.save('${reply['token'] ?? data['token']}', jsonEncode(reply['user'] ?? data['user'] ?? {}));

        var opened = 0;
        for (final entry in menus[role]!) {
          final where = '$role / ${entry.$2}';
          final nav = GlobalKey<NavigatorState>();
          await tester.pumpWidget(ProviderScope(
            key: ValueKey(role), // a new login starts with fresh state
            retry: (_, __) => null,
            child: MaterialApp(key: UniqueKey(), navigatorKey: nav, home: entry.$3()),
          ));
          await settle();
          check(where);
          opened++;

          // the add form loads its choices from the server
          final add = find.byType(FloatingActionButton);
          if (add.evaluate().isNotEmpty) {
            await tester.tap(add);
            await settle();
            check('$where / add');
            if (find.byType(FormPage).evaluate().isEmpty) problems.add('$where / add: no form');
            nav.currentState!.popUntil((r) => r.isFirst);
            await settle();
          }
          // the first record
          final row = find.descendant(of: find.byType(ResourcePage), matching: find.byIcon(Icons.chevron_right));
          if (row.evaluate().isNotEmpty) {
            await tester.tap(row.first);
            await settle();
            check('$where / record');
          }
        }
        // ignore: avoid_print
        print('$role: opened $opened screens');
      }
      await tester.pumpWidget(const SizedBox());
    });

    expect(problems, isEmpty, reason: problems.join('\n'));
  }, skip: logins.isEmpty, timeout: const Timeout(Duration(minutes: 8)));
}
