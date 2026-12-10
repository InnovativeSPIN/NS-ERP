/// Internal-mark arithmetic, the same rules as the web's InternalMarksEntry page.
const markInputs = ['internal100', 'assignment1', 'assignment2', 'presentHours', 'workingHours'];

/// The first thing wrong with a student's row, or null. [complete] also demands the required values.
String? markProblem(Map<String, String> m, {bool complete = false}) {
  for (final k in markInputs) {
    final v = m[k] ?? '';
    if (v.isNotEmpty && (double.tryParse(v) == null || double.parse(v) < 0)) return 'marks and hours must be numbers';
  }
  double n(String k) => double.tryParse(m[k] ?? '') ?? 0;
  if (n('internal100') > 100) return 'exam mark is above 100';
  if (n('assignment1') + n('assignment2') > 40) return 'assignments add up to more than 40';
  if (n('presentHours') > n('workingHours')) return 'present hours are more than working hours';
  if (complete && ['internal100', 'presentHours', 'workingHours'].any((k) => (m[k] ?? '').isEmpty)) {
    return 'exam mark and hours are required';
  }
  return null;
}

/// The row as the server stores it: the typed values plus the worked-out ones.
Map<String, String> computeMarks(Map<String, String> m) {
  double? n(String k) => double.tryParse(m[k] ?? '');
  String show(double v) => v == v.roundToDouble() ? '${v.round()}' : '$v';

  final exam = n('internal100');
  final out60 = exam == null ? null : (exam * 60 / 100).roundToDouble();
  final assignments = (n('assignment1') ?? 0) + (n('assignment2') ?? 0);
  final present = n('presentHours'), working = n('workingHours');
  return {
    for (final k in markInputs) k: m[k] ?? '',
    'internal60': out60 == null ? '' : show(out60),
    'assignmentTotal': show(assignments),
    'attendancePercentage':
        present == null || working == null || working <= 0 ? '' : '${(present * 100 / working).round()}',
    'totalMarks': out60 == null ? '' : show(out60 + assignments),
  };
}
