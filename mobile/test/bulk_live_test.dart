// Templates, bulk uploads and report buttons against the local test server, as each login.
//   same --dart-define values as flows_test.dart
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/api.dart';
import 'package:ns_erp/core/resource.dart';
import 'package:ns_erp/features/staff/portal.dart';
import 'package:ns_erp/features/staff/timetable_edit.dart';
import 'package:ns_erp/features/web/screens.dart';

import 'harness.dart';

void main() {
  testWidgets('templates and bulk uploads work for each login', (tester) async {
    final h = Harness(tester);

    Future<void> step(String what, Future<String?> Function() body) async {
      try {
        h.note(what, await body());
      } catch (e) {
        h.note(what, '$e'.split('\n').first);
      }
    }

    Future<String?> template(String entity) async {
      final r = await Api.instance.dio.get<String>('/bulk/$entity/template', options: Options(responseType: ResponseType.plain));
      return (r.data ?? '').contains(',') ? null : 'not a CSV';
    }

    Future<String?> buttons(Widget page) async {
      await h.open(page);
      return find.text('Bulk upload').evaluate().isEmpty ? 'no Bulk upload button' : null;
    }

    await h.run(() async {
      await h.login('super');
      for (final e in ['departments', 'classes', 'admins', 'timetable']) {
        await step('Super admin: $e template', () => template(e));
      }
      await step('Super admin: departments buttons', () => buttons(departments(edit: true)));
      await step('Super admin: subjects buttons', () => buttons(subjects));
      await step('Super admin: faculty buttons', () async {
        await h.open(faculty(edit: true, upload: true));
        return find.text('Upload faculty file').evaluate().isEmpty || find.text('Template').evaluate().isEmpty ? 'buttons missing' : null;
      });
      await step('Super admin: Add Timetable is in the menu', () async =>
          superMenu.expand((g) => g.$2).any((e) => e.$2 == 'Add Timetable') ? null : 'missing');
      await step('Super admin: Add Timetable and periods upload', () => buttons(const AddTimetablePage()));
      await step('Super admin: timetable options', () async {
        final o = await Api.instance.data('/timetable-master/admin/options') as Map;
        final id = asRows(o['classes']).first['id'];
        await Api.instance.data('/timetable-master/admin/class/$id');
        return null;
      });

      await h.login('hod');
      for (final e in ['subject-allocations', 'mentorship']) {
        await step('HOD: $e template', () => template(e));
      }
      await step('HOD: subject allocation buttons', () => buttons(subjectClassMappings));
      await step('HOD: mentorship buttons', () => buttons(const MentorAllocationPage()));
      await step('HOD: course plan template download', () async {
        final t = (await h.rows('/course-templates')).firstOrNull;
        if (t == null) return null;
        try {
          final r = await Api.instance.dio.get<List<int>>('/course-templates/${t['key']}', options: Options(responseType: ResponseType.bytes));
          return r.data!.isEmpty ? 'empty file' : null;
        } on DioException catch (e) {
          // 404 until the super admin has uploaded one, as on the website
          return e.response?.statusCode == 404 ? null : '${e.response?.statusCode}';
        }
      });
      await step('HOD: attendance report rows', () async {
        final body = await Api.instance.get('/attendance', query: {'startDate': '2026-01-01', 'endDate': '2026-12-31', 'limit': 10000});
        attendancePivot(asRows(dig(body, 'data')));
        return null;
      });
      await step('HOD: approved leaves list', () async {
        await Api.instance.data('/leave', query: {'status': 'approved'});
        return null;
      });
      await step('HOD: timetable template downloaded and uploaded back', () async {
        final masters = await h.rows('/timetable-master');
        for (final m in masters) {
          final path = '/timetable-master/${m['id']}';
          final slots = asRows(await h.rows('$path/slots'));
          if (slots.isEmpty) continue;
          final periods = asRows(await h.rows('$path/period-slots'));
          final subs = asRows(await h.rows('$path/slots/subjects'));
          final staff = asRows(await h.rows('$path/slots/faculty'));
          final csv = timetableTemplate('${m['id']}', periods, subs, staff, slots, (_) => false);
          final back = parseSlotCsv(csv, {
            for (final s in subs) ...{'${s['code']}'.toLowerCase(): s['id'] as int}
          }, {
            for (final f in staff) '${f['college_code']}'.toLowerCase(): f['faculty_id'] as int
          });
          if (back.failed.isNotEmpty) return 'rows not read back: ${back.failed.first}';
          await Api.instance.post('$path/slots/bulk', data: {'slots': back.slots});
          return null;
        }
        return 'no timetable with periods';
      });

      await h.login('hod');
      await step('HOD: Nominal Roll', () async {
        await h.open(nominalRoll());
        return find.textContaining('Exception').evaluate().isEmpty ? null : 'error on screen';
      });
      await h.login('principal');
      await step('Principal: faculty timetable', () async {
        final f = asRows(await Api.instance.data('/faculty', query: {'limit': 2000})).first;
        await Api.instance.get('/timetable-display/faculty/${f['faculty_id']}');
        return null;
      });

      await h.login('principal');
      await step('Principal: My Profile', () async {
        await Api.instance.data('/faculty/me/profile');
        return null;
      });

      await h.login('faculty');
      await step('Faculty: placement template (coordinators only)', () async {
        try {
          return await template('placement-drives');
        } on DioException catch (e) {
          return e.response?.statusCode == 403 ? null : '${e.response?.statusCode}';
        }
      });
    });

    h.report();
  }, skip: logins.isEmpty, timeout: const Timeout(Duration(minutes: 6)));
}
