import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/resource.dart';
import 'package:ns_erp/core/theme.dart';

void main() {
  testWidgets('menu boxes: three to a row, no overflow with large text, tap works', (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    var tapped = '';
    const labels = ['My Profile', 'References & Family Photo', 'Class In-charge Approvals', 'Leave'];
    await tester.pumpWidget(MaterialApp(
      theme: buildTheme(),
      home: Scaffold(
        body: ListView(padding: const EdgeInsets.all(16), children: [
          BoxGrid([for (final l in labels) (Icons.person_outline, l, l == 'Leave' ? 3 : 0, () => tapped = l)]),
        ]),
      ),
    ));
    expect(tester.takeException(), isNull);
    final top = [for (final l in labels) tester.getCenter(find.text(l)).dx];
    expect(top[0] < top[1] && top[1] < top[2] && top[3] < top[1], isTrue);
    expect(find.text('3'), findsOneWidget);
    await tester.tap(find.text('Leave'));
    expect(tapped, 'Leave');
  });
}
