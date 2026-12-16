// Opening a student from the super admin's list must show that student's details, also on a server
// that has not been updated yet: an old server takes any `status` it is sent literally.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/api.dart';
import 'package:ns_erp/core/theme.dart';
import 'package:ns_erp/features/web/screens.dart';

const _student = {
  'id': 7, 'role_id': 3, 'studentId': '921026104001', 'rollNumber': '26CSE01', 'admissionNo': 'A1', 'emisNo': null,
  'firstName': 'Test', 'lastName': 'Pupil', 'email': 'pupil@example.test', 'phone': '9000000000', 'photo': '', 'gender': 'female',
  'departmentId': 1, 'branch_department_id': null, 'classId': 3, 'batch': '2026-2030', 'semester': 1, 'year': '1', 'status': 'active',
  'department': {'short_name': 'CSE', 'full_name': 'Computer Science'}, 'class': {'name': 'I CSE A', 'room': '12'},
};

class _Server implements HttpClientAdapter {
  @override
  void close({bool force = false}) {}
  @override
  Future<ResponseBody> fetch(RequestOptions o, Stream<Uint8List>? s, Future<void>? c) async => ResponseBody.fromString(
      jsonEncode({'success': true, 'data': o.path == '/students' ? [if (['', null, _student['status']].contains(o.queryParameters['status'])) _student] : _student}), 200,
      headers: {
        Headers.contentTypeHeader: ['application/json']
      });
}

void main() {
  testWidgets('super admin sees student details', (tester) async {
    FlutterSecureStorage.setMockInitialValues({});
    Api.instance.dio.httpClientAdapter = _Server();
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ProviderScope(child: MaterialApp(theme: buildTheme(), home: students(edit: true))));
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(find.text('Test  •  Pupil').evaluate().length + find.textContaining('Test').evaluate().length, greaterThan(0), reason: 'list');
    await tester.tap(find.textContaining('Test').first);
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('pupil@example.test'), findsOneWidget);
    expect(find.text('26CSE01'), findsOneWidget);
  });
}
