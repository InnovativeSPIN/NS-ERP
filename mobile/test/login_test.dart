// "Forgot password?" must be on screen without scrolling, small phones and large text included.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/features/auth/login_page.dart';

void main() {
  for (final (w, h, scale) in [(360.0, 640.0, 1.0), (360.0, 740.0, 1.3), (393.0, 873.0, 1.0)]) {
    testWidgets('forgot password is visible at ${w.toInt()}x${h.toInt()} text x$scale', (tester) async {
      tester.view.physicalSize = Size(w, h);
      tester.view.devicePixelRatio = 1;
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearAllTestValues);
      await tester.pumpWidget(const ProviderScope(child: MaterialApp(home: LoginPage())));
      await tester.pump(const Duration(seconds: 3));
      final link = tester.getRect(find.text('Forgot password?'));
      expect(link.bottom, lessThanOrEqualTo(h), reason: 'link is at ${link.top.toInt()}..${link.bottom.toInt()}');
    });
  }
}
