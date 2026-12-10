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
}
