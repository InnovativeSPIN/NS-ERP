import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/features/staff/timetable_edit.dart';

void main() {
  test('slot CSV keeps commas in quotes and the lab column', () {
    final r = parseSlotCsv(
      '"# note, from Excel"\nDay*,Period ID*,Subject Code,Faculty Code,Is Lab Session,Notes\n"Monday","8","CE1","T1","true","FMM LAB, batch A"',
      {'ce1': 5},
      {'t1': 9},
    );
    expect(r.failed, isEmpty);
    expect(r.slots.single['is_lab_session'], true);
    expect(r.slots.single['notes'], 'FMM LAB, batch A');
  });
}
