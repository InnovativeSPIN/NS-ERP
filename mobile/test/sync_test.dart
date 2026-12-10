// Records made on the WEBSITE must show on the app's screens, and answering one in the app must
// change it for the website. Run after creating the ZZFLOW web records in the website, with the
// same --dart-define values as flows_test.dart.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/features/faculty/approvals_page.dart';
import 'package:ns_erp/features/web/screens.dart';

import 'harness.dart';

const flowFile = String.fromEnvironment('FLOW');

void main() {
  testWidgets('website changes reach the app', (tester) async {
    final h = Harness(tester);

    Future<void> step(String what, Future<String?> Function() body) async {
      try {
        h.note(what, await body());
      } catch (e) {
        h.note(what, '$e'.split('\n').first);
      }
    }

    bool shows(String text) => find.textContaining(text).evaluate().isNotEmpty;

    await h.run(() async {
      jsonDecode(File(flowFile).readAsStringSync());

      await h.login('faculty');
      await step('App shows the in-charge the leave applied on the website', () async {
        await h.open(const ClassInchargePage());
        return shows('ZZFLOW web leave') ? null : 'not on the screen';
      });
      await step('In-charge approves that leave in the app', () async {
        final approve = find.text('Approve').hitTestable();
        if (approve.evaluate().isEmpty) return 'no Approve button';
        await tester.tap(approve.first);
        await h.settle();
        await tester.tap(find.text('Confirm'));
        await h.settle();
        final m = h.message();
        return m == 'Saved' ? null : m ?? 'no confirmation';
      });

      await h.login('student');
      await step('App shows the student the circular posted on the website', () async {
        await h.open(announcements(post: false));
        return shows('ZZFLOW web circular') ? null : 'not on the screen';
      });

      await h.login('super');
      await step('App shows the holiday added on the website', () async {
        await h.open(holidays);
        return shows('ZZWEB holiday') ? null : 'not on the screen';
      });
      await step('Super admin deletes that holiday in the app', () async {
        if (!await h.openRecord('ZZWEB holiday')) return 'not listed';
        final m = await h.press('Delete', {});
        await h.open(holidays);
        return shows('ZZWEB holiday') ? 'still listed ($m)' : null;
      });
    });

    h.report();
  }, skip: flowFile.isEmpty, timeout: const Timeout(Duration(minutes: 5)));
}
