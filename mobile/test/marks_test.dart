import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/features/faculty/marks.dart';

void main() {
  test('marks are worked out and checked like the web page', () {
    const row = {'internal100': '75', 'assignment1': '18', 'assignment2': '17', 'presentHours': '45', 'workingHours': '60'};
    final c = computeMarks(row);
    expect([c['internal60'], c['assignmentTotal'], c['totalMarks'], c['attendancePercentage']], ['45', '35', '80', '75']);
    expect(markProblem(row, complete: true), isNull);
    expect(markProblem({...row, 'assignment1': '30'}), isNotNull);
    expect(markProblem({...row, 'presentHours': '61'}), isNotNull);
    expect(markProblem({...row, 'internal100': ''}, complete: true), isNotNull);
    expect(computeMarks(const {})['totalMarks'], '');
  });

  test('CSV template fills back in, and a bad row changes nothing', () {
    final students = [
      {'id': 1, 'regNo': 'AB01', 'name': 'Kumar, R'},
      {'id': 2, 'regNo': 'AB02', 'name': 'Devi'},
    ];
    final marks = {1: {'internal100': '50'}, 2: <String, String>{}};
    final sheet = marksCsv(students, marks);
    expect(sheet, contains('"Kumar, R"'));
    final filled = sheet.replaceFirst('AB02,Devi,,,,,', 'ab02,Devi,80,15,20,60,45');
    expect(importMarksCsv(filled, students, marks).filled, 2);
    expect(marks[2]!['internal100'], '80');
    expect(marks[2]!['presentHours'], '45');
    expect(marks[1]!['internal100'], '50');

    final bad = importMarksCsv(sheet.replaceFirst(',50,', ',150,'), students, marks);
    expect(bad.filled, 0);
    expect(bad.problems.single, contains('above 100'));
    expect(marks[1]!['internal100'], '50');
  });
}
