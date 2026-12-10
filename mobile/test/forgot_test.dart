// Live: the whole "Forgot password?" flow from the login page, with the emailed code.
// Needs a local test server whose SMTP points at a catcher writing to MAIL, and --dart-define=EMAIL=<account>.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/api.dart';
import 'package:ns_erp/core/config.dart';
import 'package:ns_erp/features/auth/login_page.dart';

const email = String.fromEnvironment('EMAIL');
const mail = String.fromEnvironment('MAIL');

void main() {
  testWidgets('reset a password with the emailed code', (tester) async {
    expect(AppConfig.apiBase, contains('localhost'));
    HttpOverrides.global = null;
    FlutterSecureStorage.setMockInitialValues({}); // signed out, and no phone under a test
    tester.view.physicalSize = const Size(1200, 2600);
    tester.view.devicePixelRatio = 3;

    Future<void> settle() async {
      for (var i = 0; i < 60; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 80));
        await tester.pump(const Duration(milliseconds: 400));
        if (i > 4 && find.byType(CircularProgressIndicator).evaluate().isEmpty) return;
      }
    }

    Future<void> save(Map<String, String> values) async {
      for (final v in values.entries) {
        await tester.enterText(find.widgetWithText(TextFormField, v.key), v.value);
      }
      await tester.pump();
      await tester.tap(find.widgetWithText(FilledButton, 'Save'));
      await settle();
    }

    await tester.runAsync(() async {
      final file = File(mail);
      if (file.existsSync()) file.deleteSync();
      await tester.pumpWidget(const ProviderScope(child: MaterialApp(home: LoginPage())));
      await tester.pump(const Duration(seconds: 3));
      await tester.tap(find.text('Forgot password?'));
      await settle();

      await save({'Email of your account *': 'nobody@example.test'});
      expect(find.textContaining('not registered'), findsOneWidget);
      await save({'Email of your account *': email});
      expect(find.textContaining('Code sent to'), findsOneWidget);

      for (var i = 0; i < 50 && !file.existsSync(); i++) {
        await Future<void>.delayed(const Duration(milliseconds: 100));
      }
      final code = RegExp(r'code is (\d{6})').firstMatch(file.readAsStringSync())![1]!;
      final wrong = code == '000000' ? '111111' : '000000';
      await save({'6-digit code (works for 10 minutes) *': wrong});
      expect(find.text('New password'), findsNothing);
      await save({'6-digit code (works for 10 minutes) *': code});
      await save({'New password *': 'Reset#4821', 'Type it again *': 'Reset#4821'});
      expect(find.text('Forgot password?'), findsOneWidget);

      final reply = await Api.instance.post('/auth/login', data: {'email': email, 'password': 'Reset#4821'}) as Map;
      expect(reply['token'] ?? (reply['data'] as Map?)?['token'], isNotNull);
      await tester.pumpWidget(const SizedBox());
    });
  }, skip: email.isEmpty, timeout: const Timeout(Duration(minutes: 3)));
}
