import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/short_name.dart';

void main() {
  test('timetable short names match the website', () {
    expect(abbreviate('Data Structures Laboratory'), 'DS LAB');
    expect(abbreviate('Engineering Mathematics - II'), 'EM II');
    expect(abbreviate('Physics'), 'PHYS');
    expect(shortName({'CS1': 'DSA'}, 'CS1', 'Data Structures'), 'DSA');
  });
}
