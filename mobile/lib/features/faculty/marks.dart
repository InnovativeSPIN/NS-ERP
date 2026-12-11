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

// ---------------- the website's CSV template and import ----------------

const markColumns = ['Roll number', 'Name', 'Internal (100)', 'Assignment 1', 'Assignment 2', 'Working hours', 'Present hours'];

// the order the columns above hold the typed values in
const _csvKeys = ['internal100', 'assignment1', 'assignment2', 'workingHours', 'presentHours'];

/// A sheet to fill in: one row per student with what is typed so far.
String marksCsv(List<Map<String, dynamic>> students, Map<dynamic, Map<String, String>> marks) {
  String cell(Object? v) {
    var text = '${v ?? ''}';
    if (RegExp(r'^[=+\-@]').hasMatch(text)) text = "'$text";
    return RegExp('[",\n]').hasMatch(text) ? '"${text.replaceAll('"', '""')}"' : text;
  }

  return '\uFEFF${[
    markColumns,
    for (final s in students) [s['regNo'], s['name'], for (final k in _csvKeys) marks[s['id']]?[k]],
  ].map((r) => r.map(cell).join(',')).join('\r\n')}';
}

/// Fills [marks] from a filled sheet, matched on roll number; an empty cell keeps the typed value.
/// Nothing is changed when any row is wrong: the problems come back instead.
({int filled, List<String> problems}) importMarksCsv(
    String text, List<Map<String, dynamic>> students, Map<dynamic, Map<String, String>> marks) {
  // roll numbers and marks hold no commas; only the name column may be quoted
  final table = [
    for (final line in text.replaceFirst('\uFEFF', '').split(RegExp(r'\r?\n')))
      if (line.trim().isNotEmpty)
        [for (final m in RegExp(r'("(?:[^"]|"")*"|[^,]*)(,|$)').allMatches(line)) m[1]!.replaceAll(RegExp(r'^"|"$'), '').trim()],
  ];
  final headings = table.isEmpty ? <String>[] : [for (final h in table.first) h.toLowerCase()];
  final at = [for (final c in markColumns) headings.indexOf(c.toLowerCase())];
  if (at.first < 0) return (filled: 0, problems: ['Roll number column is missing. Use the downloaded template.']);

  final problems = <String>[];
  final changes = <dynamic, Map<String, String>>{};
  for (var i = 1; i < table.length; i++) {
    final row = table[i];
    String get(int n) => at[n] < 0 || at[n] >= row.length ? '' : row[at[n]];
    final student = students.where((s) => '${s['regNo']}'.toLowerCase() == get(0).toLowerCase()).firstOrNull;
    if (student == null) {
      problems.add('Row ${i + 1}: roll number "${get(0)}" is not in this class');
      continue;
    }
    final next = {...?marks[student['id']], for (var k = 0; k < _csvKeys.length; k++) if (get(k + 2).isNotEmpty) _csvKeys[k]: get(k + 2)};
    final problem = markProblem(next);
    if (problem != null) {
      problems.add('Row ${i + 1}: $problem');
    } else {
      changes[student['id']] = next;
    }
  }
  if (problems.isNotEmpty) return (filled: 0, problems: problems);
  changes.forEach((id, m) => marks[id] = m);
  return (filled: changes.length, problems: [if (changes.isEmpty) 'The file has no rows.']);
}
