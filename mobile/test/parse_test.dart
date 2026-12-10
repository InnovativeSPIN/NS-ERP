import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/features/faculty/leave_plan.dart';
import 'package:ns_erp/features/staff/academics.dart';
import 'package:ns_erp/features/staff/timetable_edit.dart';

void main() {
  test('timetable CSV: rows become slots, unknown codes are reported', () {
    final r = parseSlotCsv(
      '# a comment\nDay*,Period ID*,Subject Code,Faculty Code,Session Type,Room\n"monday","1","CS101","f01","","R1"\nSunday,1,,,,\nTuesday,2,NOPE,,,\n',
      {'cs101': 7},
      {'f01': 3},
    );
    expect(r.slots, hasLength(1));
    expect(r.slots.first, containsPair('day', 'Monday'));
    expect(r.slots.first, containsPair('subject_id', 7));
    expect(r.slots.first, containsPair('faculty_id', 3));
    expect(r.slots.first, containsPair('session_type', 'theory'));
    expect(r.failed, hasLength(2));
  });

  test('course file CSV: units are numbered and periods add up', () {
    final t = parseCourseCsv('unit_label,topic,periods_required,tentative_date\nUnit A,One,2,05/08/2026\nUnit B,Two,,\n');
    expect([for (final x in t) x['unit_number']], [1, 2]);
    expect(t.last['cumulative_periods'], 3);
    expect(t.first['tentative_date'], '2026-08-05');
    expect(t.last['tentative_date'], isNull);
    expect(() => parseCourseCsv('topic\nx'), throwsFormatException);
  });

  test('period times become 24 hour', () {
    expect(to24h(' 1:30 PM '), '13:30');
    expect(to24h('12:10 am'), '00:10');
    expect(to24h('9:05'), '09:05');
    expect(to24h('break'), '');
  });

  test('a substitution request is matched on date and period', () {
    final records = [
      {'id': 1, 'start_date': '2026-12-10T00:00:00.000Z', 'reason': '{"period_slot_id":3}'},
      {'id': 2, 'start_date': '2026-12-10', 'reason': 'typed by hand'},
    ];
    expect(recordFor({'date': '2026-12-10', 'period_slot_id': 3}, records)?['id'], 1);
    expect(recordFor({'date': '2026-12-10', 'period_slot_id': 4}, records), isNull);
  });
}
