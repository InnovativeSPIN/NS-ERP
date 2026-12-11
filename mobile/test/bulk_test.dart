import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/resource.dart' show csvOfData;
import 'package:ns_erp/features/staff/timetable_edit.dart';
import 'package:ns_erp/features/web/screens.dart';

void main() {
  test('the timetable template uploads back as it was', () {
    final periods = [
      {'id': 1, 'label': 'P1'},
      {'id': 2, 'label': 'Break'}
    ];
    final subjects = [
      {'id': 10, 'code': 'CS101', 'name': 'C, basics'}
    ];
    final faculty = [
      {'faculty_id': 7, 'college_code': 'F7', 'Name': 'Devi'}
    ];
    final slots = [
      {'day': 'Monday', 'period_slot_id': 1, 'subject_id': 10, 'faculty_id': 7, 'session_type': 'theory', 'room': 'A1'}
    ];
    final csv = timetableTemplate('III CSE', periods, subjects, faculty, slots, (id) => id == 2);
    final back = parseSlotCsv(csv, {'cs101': 10}, {'f7': 7});
    expect(back.failed, isEmpty);
    expect(back.slots, hasLength(12)); // 6 days x 2 periods
    expect(back.slots.first['subject_id'], 10);
    expect(back.slots.first['faculty_id'], 7);
    expect(back.slots.first['room'], 'A1');
    expect(back.slots[1]['session_type'], 'break');
  });

  test('subject sheet: department names become ids, a bad row is reported', () {
    final departments = [
      {'id': 3, 'short_name': 'CSE', 'full_name': 'Computer Science'}
    ];
    final r = parseSubjectCsv('code,name,department,credits,is_elective\nCS101,Programming,cse,4,true\n,Maths,CSE,4,false\nX1,Y,ECE,1,false', departments);
    expect(r.rows.single, {'code': 'CS101', 'name': 'Programming', 'department_id': 3, 'credits': '4', 'is_elective': true});
    expect(r.errors, hasLength(2));
  });

  test('a report becomes one CSV with figures and tables', () {
    final csv = csvOfData({'total': 2, 'classWise': [{'name': 'III', 'percentage': 80}]});
    expect(csv, contains('Total'));
    expect(csv, contains('"Class Wise"'));
    expect(csv, contains('"III","80"'));
  });
}
