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

  Map<String, dynamic> field(String key, String label, num to) => {'key': key, 'label': label, 'to': to};

  test('regulation sheets give the same figures as the server', () {
    final theory2021 = {'fields': [field('exam', 'Internal 1 exam', 60), field('assignment', 'Assignment 1', 40)]};
    expect(previewSheet(theory2021, 2, 4, {'exam': '80', 'assignment': '90'}).total, 84);

    final theory2025 = {
      'separate': true,
      'attendance': {'field': 'assignment', 'marks': 5},
      'fields': [field('exam', 'Internal 1 exam', 100), field('assignment', 'Assignment 1', 95)],
    };
    final r = previewSheet(theory2025, 2, 4, {'exam': '72', 'assignment': '90'});
    expect([r.converted['exam'], r.converted['assignment'], r.attendanceMark, r.total, r.complete], [72, 88, 2.5, null, true]);
    expect(previewSheet(theory2025, 0, 0, {'exam': '72', 'assignment': '90'}).complete, isFalse);

    final project = {'fields': [for (var i = 1; i < 4; i++) field('review$i', 'Review $i', 100 / 3)]};
    expect(previewSheet(project, 0, 0, {'review1': '80', 'review2': '90', 'review3': '85'}).total, 85);
    expect([validMark('100'), validMark('101'), validMark('9a'), validMark('')], [true, false, false, true]);
  });

  test('CSV template fills back in, and a bad row changes nothing', () {
    final sheet = <String, dynamic>{'fields': [field('exam', 'Internal 1 exam', 60), field('assignment', 'Assignment 1', 40)]};
    final students = [
      {'id': 1, 'regNo': 'AB01', 'name': 'Kumar, R'},
      {'id': 2, 'regNo': 'AB02', 'name': 'Devi'},
    ];
    final marks = {1: {'exam': '50'}, 2: <String, String>{}};
    final csv = marksCsv(sheet, students, marks);
    expect(csv, contains('"Kumar, R"'));
    final filled = csv.replaceFirst('AB02,Devi,,', 'ab02,Devi,80,75');
    expect(importMarksCsv(filled, sheet, students, marks).filled, 2);
    expect(marks[2], {'exam': '80', 'assignment': '75'});
    expect(marks[1]!['exam'], '50');

    final bad = importMarksCsv(csv.replaceFirst(',50,', ',150,'), sheet, students, marks);
    expect(bad.filled, 0);
    expect(bad.problems.single, contains('0 to 100'));
    expect(marks[1]!['exam'], '50');
  });
}
