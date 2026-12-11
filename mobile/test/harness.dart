// Shared plumbing for the live tests: sign in, open a page, press its buttons, fill its forms.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/api.dart';
import 'package:ns_erp/core/config.dart';
import 'package:ns_erp/core/form_page.dart';
import 'package:ns_erp/core/resource.dart';

const logins = String.fromEnvironment('SMOKE_LOGINS');

class Harness {
  final WidgetTester tester;
  final Map<String, dynamic> accounts = jsonDecode(File(logins).readAsStringSync()) as Map<String, dynamic>;
  final results = <String>[];
  var failed = 0;
  Harness(this.tester) {
    if (!AppConfig.apiBase.contains('localhost')) throw StateError('These tests write data: local test server only');
    HttpOverrides.global = null;
    tester.view.physicalSize = const Size(1200, 2600);
    tester.view.devicePixelRatio = 2;
  }

  Future<void> run(Future<void> Function() body) async {
    // no phone under a test: temporary files go to this computer's temp folder
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('plugins.flutter.io/path_provider'), (_) async => Directory.systemTemp.path);
    await tester.runAsync(() async {
      await body();
      await tester.pumpWidget(const SizedBox());
    });
  }

  void note(String what, [String? problem]) {
    if (problem != null) failed++;
    final line = '${problem == null ? 'PASS' : 'FAIL'}  $what${problem == null ? '' : '  -> $problem'}';
    results.add(line);
    // ignore: avoid_print
    print(line);
  }

  void report() => expect(failed, 0, reason: results.where((r) => r.startsWith('FAIL')).join('\n'));

  /// A toast still animating when the whole screen is swapped trips a framework assert.
  void dropToasts() {
    for (final m in find.byType(ScaffoldMessenger).evaluate()) {
      ((m as StatefulElement).state as ScaffoldMessengerState).removeCurrentSnackBar();
    }
  }

  Future<void> login(String role) async {
    dropToasts();
    await tester.pumpWidget(const SizedBox());
    FlutterSecureStorage.setMockInitialValues({});
    TokenStore.cached = null;
    final reply = await Api.instance.post('/auth/login', data: {'email': accounts[role], 'password': accounts['password']}) as Map;
    final data = reply['data'] is Map ? reply['data'] as Map : reply;
    await TokenStore.save('${reply['token'] ?? data['token']}', jsonEncode(reply['user'] ?? data['user'] ?? {}));
  }

  Future<void> settle() async {
    for (var i = 0; i < 150; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 80));
      await tester.pump(const Duration(milliseconds: 400));
      if (i > 4 && find.byType(CircularProgressIndicator).evaluate().isEmpty) return;
    }
  }

  Future<void> open(Widget page) async {
    dropToasts();
    await tester.pumpWidget(ProviderScope(retry: (_, __) => null, child: MaterialApp(key: UniqueKey(), home: page)));
    await settle();
  }

  /// The message currently on screen, if any, and clear it.
  String? message() {
    final found = find.descendant(of: find.byType(SnackBar), matching: find.byType(Text)).evaluate();
    if (found.isEmpty) return null;
    final text = (found.last.widget as Text).data;
    ScaffoldMessenger.of(found.last).removeCurrentSnackBar();
    return text;
  }

  Future<void> tapText(String text) async {
    final f = find.text(text).hitTestable();
    if (f.evaluate().isEmpty) throw StateError('no "$text" button');
    await tester.tap(f.last);
    await settle();
  }

  /// Fills the open form and presses Save. Returns what went wrong, or null.
  Future<String?> fill(Map<String, String?> values) async {
    if (find.byType(FormPage).evaluate().isEmpty) return 'the form did not open${message() == null ? '' : ''}';
    final form = tester.widget<FormPage>(find.byType(FormPage));
    final keys = {for (final f in form.fields) f.key};
    for (final k in values.keys) {
      if (!keys.contains(k)) return 'form has no field "$k"';
    }
    for (final f in form.fields) {
      if (!values.containsKey(f.key)) continue;
      var v = values[f.key];
      final label = f.required ? '${f.label} *' : f.label;
      if (f.kind == FieldKind.choice) {
        if (f.options.isEmpty) return '"${f.label}" has nothing to choose';
        final wanted = v;
        v = v == null ? f.options.first : f.options.where((o) => o.toLowerCase() == wanted!.toLowerCase()).firstOrNull;
        if (v == null) return '"${f.label}" has no choice "$wanted" (${f.options.take(6).join(', ')})';
        tester.state<FormFieldState<String>>(find.widgetWithText(DropdownButtonFormField<String>, label)).didChange(v);
      } else if (f.kind == FieldKind.date) {
        tester.widget<TextFormField>(find.widgetWithText(TextFormField, label)).controller!.text = v!;
      } else {
        await tester.enterText(find.widgetWithText(TextFormField, label), v!);
      }
      await tester.pump();
    }
    await tester.ensureVisible(find.widgetWithText(FilledButton, 'Save'));
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Save'));
    await settle();
    if (find.byType(FormPage).evaluate().isNotEmpty) {
      final why = message() ?? find.byType(Text).evaluate().map((e) => (e.widget as Text).data ?? '').where((t) => t.endsWith('is required')).join(', ');
      Navigator.of(tester.element(find.byType(FormPage))).pop();
      await settle();
      return 'not saved: $why';
    }
    return null;
  }

  Future<List<dynamic>> rows(String path, [String root = 'data']) async {
    var v = dig(await Api.instance.get(path), root);
    if (v is Map) v = v.values.toList();
    return v is List ? v : const [];
  }

  Future<Map?> record(String path, String token, [String root = 'data']) async =>
      (await rows(path, root)).whereType<Map>().where((r) => jsonEncode(r).contains(token)).firstOrNull;

  Future<void> expectJson(String what, String path, bool Function(dynamic body) ok) async {
    try {
      note(what, ok(await Api.instance.get(path)) ? null : 'the server does not show the change');
    } catch (e) {
      note(what, '$e');
    }
  }

  /// Searches the list for [token] and opens that record.
  Future<bool> openRecord(String token) async {
    final search = find.widgetWithText(TextField, 'Search');
    if (search.evaluate().isNotEmpty) {
      await tester.enterText(search, token);
      await tester.pump();
    }
    final tile = find.descendant(of: find.byType(ResourcePage), matching: find.byType(ListTile));
    if (tile.evaluate().isEmpty) return false;
    // a short list has no search box, so pick the row that shows the token
    final shown = find.ancestor(of: find.textContaining(token), matching: tile);
    await tester.tap((shown.evaluate().isEmpty ? tile : shown).first);
    await settle();
    return true;
  }

  /// Presses one record button, answering its form or "are you sure" box.
  Future<String?> press(String label, Map<String, String?> values) async {
    await tapText(label);
    if (find.byType(FormPage).evaluate().isNotEmpty) {
      final p = await fill(values);
      if (p != null) return p;
    } else if (find.text('Yes').evaluate().isNotEmpty) {
      await tapText('Yes');
    }
    if (find.text('Note this down').evaluate().isNotEmpty) await tapText('Done');
    final m = message();
    return m == null || m == 'Done' || m == 'Deleted' ? null : m;
  }

  Future<void> rowButton(String what, Widget Function() page, String token, String label, Map<String, String?> values) async {
    try {
      await open(page());
      if (!await openRecord(token)) return note(what, 'record not listed');
      note(what, await press(label, values));
    } catch (e) {
      note(what, '${'$e'.split('\n').first}');
    }
  }

  Future<void> topAction(String what, Widget page, String label, Map<String, String?> values) async {
    try {
      await open(page);
      await tester.tap(find.byType(PopupMenuButton<int>));
      await settle();
      note(what, await press(label, values));
    } catch (e) {
      note(what, '${'$e'.split('\n').first}');
    }
  }

  Future<void> crud(String name, Widget Function() page,
      {required Map<String, String?> add,
      required String token,
      required String list,
      String root = 'data',
      Map<String, String?> edit = const {},
      List<(String, Map<String, String?>)> buttons = const [],
      bool noDelete = false}) async {
    var step = 'add';
    try {
      await open(page());
      await tester.tap(find.byType(FloatingActionButton));
      await settle();
      var problem = await fill(add);
      if (problem != null) return note('$name: add', problem);
      if (find.text('Note this down').evaluate().isNotEmpty) await tapText('Done');
      var saved = await record(list, token, root);
      if (saved == null) return note('$name: add', 'saved, but the server list does not show it');
      note('$name: add');

      if (edit.isNotEmpty) {
        step = 'edit';
        await open(page());
        if (!await openRecord(token)) return note('$name: edit', 'record not listed in the app');
        await tapText('Edit');
        problem = await fill(edit);
        if (problem == null) {
          saved = await record(list, token, root);
          final text = jsonEncode(saved);
          final missing = edit.values.whereType<String>().where((v) => !text.contains(v));
          if (missing.isNotEmpty) problem = 'saved, but the server still shows the old value for ${missing.join(', ')}';
        }
        note('$name: edit', problem);
      }

      for (final b in buttons) {
        step = b.$1;
        await open(page());
        if (!await openRecord(token)) {
          note('$name: ${b.$1}', 'record not listed');
          continue;
        }
        note('$name: ${b.$1}', await press(b.$1, b.$2));
      }

      step = 'delete';
      await open(page());
      if (!await openRecord(token)) return note('$name: delete', 'record not listed');
      final offered = find.text('Delete').evaluate().isNotEmpty;
      if (noDelete) return note('$name: no delete button (as on the website)', offered ? 'the app offers Delete' : null);
      if (!offered) return note('$name: delete', 'no Delete button');
      final p = await press('Delete', {});
      final still = await record(list, token, root);
      note('$name: delete', p ?? (still == null ? null : 'the server still lists it'));
    } catch (e) {
      note('$name: $step', '$e'.split('\n').first);
    }
  }
}
