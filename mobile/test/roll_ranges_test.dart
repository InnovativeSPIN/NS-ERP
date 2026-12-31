import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/features/staff/timetable_edit.dart';

void main() {
  test('batch prefill shows roll numbers as ranges, others in full', () {
    Map<String, dynamic> m(String r) => {'rollNumber': r};
    expect(rollRanges([m('921025205002'), m('921025205001'), m('921025205003'), m('921025205007'), m('MOCKIT2A01')]), '1-3, 7, MOCKIT2A01');
  });
}
