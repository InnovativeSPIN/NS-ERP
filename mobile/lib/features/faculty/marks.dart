/// Internal-mark arithmetic, the same rules as the web. The exam cell still corrects
/// marks saved in the earlier format with these.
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

// ---------------- mark sheets by regulation (backend/utils/markSchemes.js) ----------------

double _round(double v) => (v * 100 + 1e-7).round() / 100;

/// 36.0 reads "36", 22.5 stays "22.5", nothing is a dash.
String showMark(num? v) => v == null ? '—' : (v == v.roundToDouble() ? '${v.round()}' : '$v');

/// Empty, or a number from 0 to 100 with at most two decimals.
bool validMark(String v) => v.isEmpty || (RegExp(r'^\d{0,3}(\.\d{0,2})?$').hasMatch(v) && (double.tryParse(v) ?? 101) <= 100);

typedef SheetResult = ({double? attendanceMark, Map<String, double?> converted, bool complete, double? total});

/// The figures shown while typing; the server works them out again on save.
SheetResult previewSheet(Map<String, dynamic> sheet, num attended, num conducted, Map<String, String> entry) {
  final attendance = sheet['attendance'] as Map?;
  final separate = sheet['separate'] == true;
  final attendanceMark = attendance != null && conducted > 0 ? _round(attended / conducted * (attendance['marks'] as num)) : null;
  final converted = <String, double?>{};
  var sum = 0.0, complete = true;
  for (final f in sheet['fields'] as List) {
    final key = '${(f as Map)['key']}';
    final needsAttendance = attendance?['field'] == key;
    final raw = double.tryParse(entry[key] ?? '');
    if (raw == null || (needsAttendance && attendanceMark == null)) {
      converted[key] = null;
      complete = false;
      continue;
    }
    final value = raw * (f['to'] as num) / 100 + (needsAttendance ? attendanceMark! : 0);
    converted[key] = _round(value);
    sum += value;
  }
  return (attendanceMark: attendanceMark, converted: converted, complete: complete, total: complete && !separate ? _round(sum) : null);
}

/// A saved sheet as the exam cell and the student read it: "Internal 1 exam 48/60  •  Assignment 1 36/40".
String viewText(Map view) => [
      for (final c in view['columns'] as List)
        '${(c as Map)['label']} ${showMark(c['value'] as num?)}/${(c['outOf'] as num).round()}'
    ].join('  •  ');

// ---------------- the website's CSV template and import ----------------

List<String> sheetColumns(Map<String, dynamic> sheet) =>
    ['Roll number', 'Name', for (final f in sheet['fields'] as List) '${(f as Map)['label']}'];

List<String> _keys(Map<String, dynamic> sheet) => [for (final f in sheet['fields'] as List) '${(f as Map)['key']}'];

/// A sheet to fill in: one row per student with what is typed so far.
String marksCsv(Map<String, dynamic> sheet, List<Map<String, dynamic>> students, Map<dynamic, Map<String, String>> marks) {
  String cell(Object? v) {
    var text = '${v ?? ''}';
    if (RegExp(r'^[=+\-@]').hasMatch(text)) text = "'$text";
    return RegExp('[",\n]').hasMatch(text) ? '"${text.replaceAll('"', '""')}"' : text;
  }

  return '\uFEFF${[
    sheetColumns(sheet),
    for (final s in students) [s['regNo'], s['name'], for (final k in _keys(sheet)) marks[s['id']]?[k]],
  ].map((r) => r.map(cell).join(',')).join('\r\n')}';
}

/// Fills [marks] from a filled sheet, matched on roll number; an empty cell keeps the typed value.
/// Nothing is changed when any row is wrong: the problems come back instead.
({int filled, List<String> problems}) importMarksCsv(
    String text, Map<String, dynamic> sheet, List<Map<String, dynamic>> students, Map<dynamic, Map<String, String>> marks) {
  // roll numbers and marks hold no commas; only the name column may be quoted
  final table = [
    for (final line in text.replaceFirst('\uFEFF', '').split(RegExp(r'\r?\n')))
      if (line.trim().isNotEmpty)
        [for (final m in RegExp(r'("(?:[^"]|"")*"|[^,]*)(,|$)').allMatches(line)) m[1]!.replaceAll(RegExp(r'^"|"$'), '').trim()],
  ];
  final headings = table.isEmpty ? <String>[] : [for (final h in table.first) h.toLowerCase()];
  final columns = sheetColumns(sheet), keys = _keys(sheet);
  final at = [for (final c in columns) headings.indexOf(c.toLowerCase())];
  if (at.first < 0 || at.skip(2).every((i) => i < 0)) {
    return (filled: 0, problems: ['The columns do not match this mark sheet. Use the downloaded template.']);
  }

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
    final next = {...?marks[student['id']]};
    for (var k = 0; k < keys.length; k++) {
      final value = get(k + 2);
      if (!validMark(value)) {
        problems.add('Row ${i + 1}: ${columns[k + 2]} must be a number from 0 to 100');
      } else if (value.isNotEmpty) {
        next[keys[k]] = value;
      }
    }
    changes[student['id']] = next;
  }
  if (problems.isNotEmpty) return (filled: 0, problems: problems);
  changes.forEach((id, m) => marks[id] = m);
  return (filled: changes.length, problems: [if (changes.isEmpty) 'The file has no rows.']);
}
