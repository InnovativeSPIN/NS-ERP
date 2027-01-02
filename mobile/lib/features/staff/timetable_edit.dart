/// Class timetables: the website's Timetable Master and Slots screens for HODs and timetable
/// in-charges - create, coordinators, activate, periods, breaks and CSV upload.
library;

import 'dart:convert';
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/form_page.dart';
import '../../core/resource.dart' show openText, BulkButtons;
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

typedef Json = Map<String, dynamic>;
List<Json> _rows(dynamic v) => [for (final e in (v as List? ?? [])) Map<String, dynamic>.from(e as Map)];

const _base = '/timetable-master';
// deleted in the last hour, which the HOD may still bring back
final _deleted = FutureProvider.autoDispose<List<Json>>((_) async => _rows(await Api.instance.data('$_base/deleted')));
const _days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const sessionTypes = ['theory', 'lab', 'tutorial', 'activity', 'project', 'break', 'free'];
const _none = 'None';
const csvHeaders = [
  'Day', 'Period ID', 'Subject Code', 'Faculty Code', 'Session Type', 'Start Time', 'End Time', 'Room', 'Notes',
  'Is Lab', 'Lab Pair Slot ID', 'Lab Group'
];

final _masters = FutureProvider.autoDispose<List<Json>>((_) async => _rows(await Api.instance.data(_base)));

Future<bool> _confirm(BuildContext context, String title) async =>
    await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(scrollable: true, title: Text(title), actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Yes')),
      ]),
    ) ??
    false;

Future<bool> _try(BuildContext context, Future<dynamic> Function() call, [String? done]) async {
  try {
    final r = await call();
    // the server's own words when it has some, such as the day a timetable will start
    if (done != null && context.mounted) showSnack(context, (r is Map ? r['message'] as String? : null) ?? done);
    return true;
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
    return false;
  }
}

String _className(Json t) => '${(t['class'] as Map?)?['name'] ?? 'Class ${t['class_id']}'}';
String _title(Json t) => '${t['name'] ?? ''}'.isEmpty ? _className(t) : '${t['name']}';
String _person(dynamic p) => '${(p as Map?)?['Name'] ?? '-'}';

/// The CSV the website's "Download Template / Bulk Upload" uses, turned into slots.
/// Returns the slots and one line per row that could not be read.
({List<Json> slots, List<String> failed}) parseSlotCsv(String csv, Map<String, int> subjects, Map<String, int> staff) {
  // Excel quotes the instruction lines and drops nothing else, so look past "# as well as #
  final lines = const LineSplitter().convert(csv).where((l) => l.trim().isNotEmpty && !l.startsWith('#') && !l.startsWith('"#')).toList();
  final slots = <Json>[], failed = <String>[];
  if (lines.isEmpty) return (slots: slots, failed: ['The file is empty']);
  // a quoted cell keeps its commas ("Mr. X, AP")
  List<String> cells(String l) => [
        for (final m in RegExp(r'(?:^|,)\s*(?:"((?:[^"]|"")*)"|([^,]*))').allMatches(l)) (m[1]?.replaceAll('""', '"') ?? m[2] ?? '').trim()
      ];
  final head = [for (final h in cells(lines.first)) h.toLowerCase().replaceAll('*', '').trim()];
  if (!head.contains('day') || !head.contains('period id')) return (slots: slots, failed: ['The file needs "Day" and "Period ID" columns']);
  for (var i = 1; i < lines.length; i++) {
    final row = cells(lines[i]);
    String at(String name) {
      final k = head.indexOf(name);
      return k < 0 || k >= row.length ? '' : row[k];
    }

    final period = int.tryParse(at('period id'));
    final day = _days.where((d) => d.toLowerCase() == at('day').toLowerCase()).firstOrNull;
    final subject = subjects[at('subject code').toLowerCase()];
    final faculty = staff[at('faculty code').toLowerCase()];
    final problem = day == null
        ? 'unknown day "${at('day')}"'
        : period == null
            ? 'no period'
            : at('subject code').isNotEmpty && subject == null
                ? 'subject "${at('subject code')}" not found'
                : at('faculty code').isNotEmpty && faculty == null
                    ? 'faculty "${at('faculty code')}" not found'
                    : null;
    if (problem != null) {
      failed.add('Row ${i + 1}: $problem');
      continue;
    }
    String? text(String name) => at(name).isEmpty ? null : at(name);
    slots.add({
      'day': day,
      'period_slot_id': period,
      'subject_id': subject,
      'faculty_id': faculty,
      'session_type': text('session type')?.toLowerCase() ?? 'theory',
      'start_time': text('start time'),
      'end_time': text('end time'),
      'room': text('room'),
      'notes': text('notes'),
      'is_lab_session': ['true', 'yes', '1'].contains((at('is lab session').isEmpty ? at('is lab') : at('is lab session')).toLowerCase()),
      'lab_pair_slot_id': int.tryParse(at('lab pair slot id')),
      'lab_group': text('lab group'),
    });
  }
  return (slots: slots, failed: failed);
}

/// "1-30, 35" from the roll numbers at the end of the register numbers of one batch; other roll numbers in full.
String rollRanges(Iterable<Json> members) {
  final rolls = [for (final m in members) '${m['rollNumber'] ?? ''}'.trim()].where((r) => r.isNotEmpty);
  final digits = RegExp(r'^\d+$');
  final all = {for (final r in rolls.where(digits.hasMatch)) int.parse(r.substring(r.length > 3 ? r.length - 3 : 0))}.toList()..sort();
  final out = <String>[];
  for (var i = 0; i < all.length; i++) {
    final from = all[i];
    while (i + 1 < all.length && all[i + 1] == all[i] + 1) {
      i++;
    }
    out.add(from == all[i] ? '$from' : '$from-${all[i]}');
  }
  return [...out, ...rolls.where((r) => !digits.hasMatch(r))].join(', ');
}

String timetableTemplate(
    String className, List<Json> periods, List<Json> subjects, List<Json> faculty, List<Json> slots, bool Function(dynamic periodId) isBreak) {
  String cell(Object? c) => '"${'${c ?? ''}'.replaceAll('"', '""').replaceAll(',', ';')}"';
  final rows = [
    '# TIMETABLE TEMPLATE FOR: $className',
    '# Fill Subject Code and Faculty Code; leave them blank for a free period.',
    '# Period ID: ${periods.map((p) => '${p['id']}=${p['label']}').join('; ')}',
    '# Subject codes: ${subjects.map((s) => '${s['code']}=${s['name'] ?? s['subject_name'] ?? ''}').join('; ')}',
    '# Faculty codes: ${faculty.map((f) => '${f['college_code'] ?? f['faculty_id']}=${f['Name']}').join('; ')}',
    csvHeaders.join(','),
  ];
  for (final day in _days) {
    for (final p in periods) {
      final there = slots.where((s) => s['day'] == day && s['period_slot_id'] == p['id']);
      for (final s in there.isEmpty ? [<String, dynamic>{'session_type': isBreak(p['id']) ? 'break' : 'theory'}] : there) {
        rows.add([
          day,
          p['id'],
          subjects.where((x) => x['id'] == s['subject_id']).firstOrNull?['code'],
          faculty.where((x) => x['faculty_id'] == s['faculty_id']).firstOrNull?['college_code'],
          s['session_type'],
          s['start_time'],
          s['end_time'],
          s['room'],
          s['notes'],
          s['is_lab_session'] == true ? 'yes' : 'no',
          s['lab_pair_slot_id'],
          s['lab_group'],
        ].map(cell).join(','));
      }
    }
  }
  return rows.join('\n');
}

/// The super admin's "Add Timetable": pick a class, create its timetable if it has none,
/// add periods one by one, then activate it.
class AddTimetablePage extends StatefulWidget {
  const AddTimetablePage({super.key});
  @override
  State<AddTimetablePage> createState() => _AddTimetableState();
}

class _AddTimetableState extends State<AddTimetablePage> {
  static const _admin = '$_base/admin';
  Json _options = {};
  Json? _class, _current;

  @override
  void initState() {
    super.initState();
    _try(context, () async {
      final o = Map<String, dynamic>.from(await Api.instance.data('$_admin/options') as Map);
      if (mounted) setState(() => _options = o);
    });
  }

  Future<void> _load() async {
    await _try(context, () async {
      final r = Map<String, dynamic>.from(await Api.instance.data('$_admin/class/${_class!['id']}') as Map);
      if (mounted) setState(() => _current = r);
    });
  }

  Future<void> _addPeriod() async {
    final periods = _rows(_options['periods']);
    // the subjects of the class's department and the shared ones, as on the website
    final subjects = {
      for (final s in _rows(_options['subjects']))
        if (s['department_id'] == _class!['department_id'] || '${s['shared']}' == '1') '${s['code']}  ${s['name']}': s['id']
    };
    final staff = {for (final f in _rows(_options['faculty'])) '${f['name']}': f['id']};
    final times = {for (final p in periods) '${p['label']}  (${p['start_time']} - ${p['end_time']})': p['id']};
    final saved = await FormPage.open(
      context,
      FormPage(
        title: 'Add period',
        initial: const {'day': 'Monday', 'type': 'theory'},
        fields: [
          const Field('day', 'Day', kind: FieldKind.choice, options: _days, required: true),
          Field('period', 'Period', kind: FieldKind.choice, options: times.keys.toList(), required: true),
          Field('subject', 'Subject', kind: FieldKind.choice, options: subjects.keys.toList(), required: true),
          Field('faculty', 'Faculty', kind: FieldKind.choice, options: staff.keys.toList(), required: true),
          const Field('room', 'Room'),
          const Field('type', 'Type', kind: FieldKind.choice, options: ['theory', 'lab']),
        ],
        onSave: (v, _) => Api.instance.post('$_admin/periods', data: {
          'class_id': _class!['id'],
          'day': v['day'],
          'period_slot_id': times[v['period']],
          'subject_id': subjects[v['subject']],
          'faculty_id': staff[v['faculty']],
          'room': v['room']!.isEmpty ? null : v['room'],
          'session_type': v['type'],
          'is_lab_session': v['type'] == 'lab',
        }),
      ),
    );
    if (saved) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final classes = _rows(_options['classes']);
    final master = _current?['master'] as Map?;
    final filled = _rows(_current?['filled']);
    final now = DateTime.now();
    final start = now.month >= 6 ? now.year : now.year - 1;
    return Scaffold(
      appBar: AppBar(title: const Text('Add Timetable')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        // periods for many classes at once, from a CSV
        BulkButtons('timetable', onDone: () {
          if (_class != null) _load();
        }),
        const SizedBox(height: 12),
        DropdownButtonFormField<int>(
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Class'),
          items: [for (final c in classes) DropdownMenuItem(value: c['id'] as int, child: Text('${c['department']} - ${c['name']}'))],
          onChanged: (id) {
            setState(() {
              _class = classes.firstWhere((c) => c['id'] == id);
              _current = null;
            });
            _load();
          },
        ),
        const SizedBox(height: 16),
        if (_current != null && master == null) ...[
          const Text('This class has no timetable yet.'),
          const SizedBox(height: 8),
          FilledButton(
              onPressed: () async {
                if (await _try(context, () => Api.instance.post('$_admin/class/${_class!['id']}', data: {'academic_year': '$start-${start + 1}'}),
                    'Timetable created')) {
                  await _load();
                }
              },
              child: Text('Create timetable for $start-${start + 1}')),
        ],
        if (master != null) ...[
          Text('${master['academic_year']}, semester ${master['semester']}  •  ${master['status']}  •  ${filled.length} periods'),
          const SizedBox(height: 8),
          for (final d in _days)
            if (filled.any((x) => x['day'] == d))
              Text('$d: periods ${(filled.where((x) => x['day'] == d).map((x) => x['period'] as int).toList()..sort()).join(', ')}'),
          const SizedBox(height: 12),
          FilledButton.icon(onPressed: _addPeriod, icon: const Icon(Icons.add), label: const Text('Add period')),
          if (master['status'] != 'active' && filled.isNotEmpty)
            OutlinedButton(
                onPressed: () async {
                  if (await _try(context, () => Api.instance.patch('$_base/${master['id']}/activate'), 'Timetable activated')) await _load();
                },
                child: const Text('Activate')),
        ],
      ]),
    );
  }
}

class TimetableMastersPage extends ConsumerWidget {
  const TimetableMastersPage({super.key});

  /// Teaching staff of the department, "name" -> id.
  Future<(List<Json>, Map<String, dynamic>)?> _department(BuildContext context) async {
    try {
      final mine = await Api.instance.data('/insights/department-people') as Map;
      final ids = {for (final c in _rows(mine['classes'])) c['id']};
      final classes = _rows(await Api.instance.data('/classes')).where((c) => ids.contains(c['id'])).toList();
      return (classes, {for (final f in _rows(mine['faculty'])) '${f['name']}': f['id']});
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
      return null;
    }
  }

  List<Field> _coordinators(Map<String, dynamic> staff) => [
        Field('class_coordinator_id', 'Class in-charge', kind: FieldKind.choice, options: staff.keys.toList()),
        Field('asst_coordinator_id', 'Assistant in-charge', kind: FieldKind.choice, options: staff.keys.toList()),
        Field('timetable_incharge_id', 'Timetable in-charge', kind: FieldKind.choice, options: staff.keys.toList()),
      ];

  Future<void> _create(BuildContext context, WidgetRef ref) async {
    final d = await _department(context);
    if (d == null || !context.mounted) return;
    final (classes, staff) = d;
    final byName = {for (final c in classes) '${c['name']}': c};
    final saved = await FormPage.open(
      context,
      FormPage(
        title: 'New timetable',
        fields: [
          Field('class', 'Class', kind: FieldKind.choice, options: byName.keys.toList(), required: true),
          const Field('from', 'Effective from (classes and attendance start on this date)', kind: FieldKind.date, required: true),
          const Field('room_no', 'Room number'),
          ..._coordinators(staff),
        ],
        // the class decides the semester, batch and year, as on the website
        onSave: (v, _) async {
          final c = byName[v['class']]!;
          final semester = int.tryParse('${c['semester']}') ?? 1;
          final now = DateTime.now();
          final start = now.month >= 6 ? now.year : now.year - 1;
          await Api.instance.post(_base, data: {
            'class_id': c['id'],
            'department_id': c['department_id'],
            'academic_year': c['academic_year'] ?? '$start-${start + 1}',
            'semester': semester,
            'semester_type': semester.isOdd ? 'odd' : 'even',
            'batch': '${c['batch'] ?? '$start-${start + 4}'}',
            'effective_from': v['from'],
            if (v['room_no']!.isNotEmpty) 'room_no': v['room_no'],
            for (final f in _coordinators(staff))
              if (staff[v[f.key]] != null) f.key: staff[v[f.key]],
          });
        },
      ),
    );
    if (saved) ref.invalidate(_masters);
  }

  Future<void> _edit(BuildContext context, WidgetRef ref, Json t) async {
    final d = await _department(context);
    if (d == null || !context.mounted) return;
    final staff = d.$2;
    String nameOf(dynamic id) => staff.entries.where((e) => e.value == id).map((e) => e.key).firstOrNull ?? '';
    final saved = await FormPage.open(
      context,
      FormPage(
        title: _title(t),
        initial: {
          'name': t['name'] ?? '',
          for (final f in _coordinators(staff)) f.key: nameOf(t[f.key]),
          'from': '${t['effective_from'] ?? ''}'.split('T').first,
          'revision_no': t['revision_no'] ?? '',
        },
        fields: [const Field('name', 'Timetable name (empty: class name)'), const Field('from', 'Effective from (classes and attendance start on this date)', kind: FieldKind.date), ..._coordinators(staff), const Field('revision_no', 'Revision number')],
        onSave: (v, _) => Api.instance.patch('$_base/${t['id']}', data: {
          if (v['name'] != '${t['name'] ?? ''}') 'name': v['name'],
          if (v['from']!.isNotEmpty) 'effective_from': v['from'],
          for (final f in _coordinators(staff))
            if (staff[v[f.key]] != null) f.key: staff[v[f.key]],
          if (v['revision_no']!.isNotEmpty) 'revision_no': int.tryParse(v['revision_no']!) ?? v['revision_no'],
        }),
      ),
    );
    if (saved) ref.invalidate(_masters);
  }

  Future<void> _change(BuildContext context, WidgetRef ref, String ask, Future<dynamic> Function() call, String done) async {
    if (!await _confirm(context, ask) || !context.mounted) return;
    if (await _try(context, call, done)) {
      ref.invalidate(_masters);
      ref.invalidate(_deleted);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final hod = ref.watch(sessionProvider).user?.isHod ?? false;
    final deleted = hod ? ref.watch(_deleted).asData?.value ?? const <Json>[] : const <Json>[];
    return Scaffold(
      appBar: AppBar(title: const Text('Timetable Editor')),
      floatingActionButton: !hod
          ? null
          : FloatingActionButton.extended(icon: const Icon(Icons.add), label: const Text('New'), onPressed: () => _create(context, ref)),
      body: AsyncBody<List<Json>>(
        value: ref.watch(_masters),
        onRefresh: () async => ref.invalidate(_masters),
        builder: (rows) => rows.isEmpty && deleted.isEmpty
            ? const EmptyState(icon: Icons.calendar_month_outlined, title: 'No timetables yet')
            : ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 88), children: [
                for (final d in deleted)
                  Card(
                    child: ListTile(
                      title: Text('Deleted: ${d['name']}'),
                      subtitle: Text('Undo is open for ${d['minutes_left']} more minute(s)'),
                      trailing: TextButton(
                          onPressed: () => _change(context, ref, 'Bring this timetable back? It returns switched off.',
                              () => Api.instance.post('$_base/${d['id']}/restore'), 'Timetable restored'),
                          child: const Text('Undo')),
                    ),
                  ),
                for (final t in rows)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(child: Text(_title(t), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15))),
                          StatusChip('${t['status']}'),
                        ]),
                        Text(
                          'Sem ${t['semester']}  •  ${t['academic_year']}  •  Room ${t['room_no'] ?? '-'}\n'
                          'In-charge: ${_person(t['class_coordinator'])}  •  Timetable: ${_person(t['timetable_incharge'])}',
                          style: const TextStyle(color: AppColors.muted, fontSize: 13),
                        ),
                        Wrap(spacing: 4, children: [
                          TextButton(
                              onPressed: () async {
                                await Navigator.of(context)
                                    .push(MaterialPageRoute(builder: (_) => _Slots(t['id'], _title(t), t['class_id'])));
                                ref.invalidate(_masters);
                              },
                              child: const Text('Periods')),
                          TextButton(onPressed: () => _edit(context, ref, t), child: const Text('Edit')),
                          if (t['status'] != 'active')
                            TextButton(
                                onPressed: () => _change(context, ref, 'Activate this timetable?',
                                    () => Api.instance.patch('$_base/${t['id']}/activate'), 'Timetable activated'),
                                child: const Text('Activate'))
                          else
                            TextButton(
                                onPressed: () => _change(context, ref, 'Deactivate this timetable?',
                                    () => Api.instance.patch('$_base/${t['id']}/deactivate'), 'Timetable deactivated'),
                                child: const Text('Deactivate')),
                          TextButton(
                              onPressed: () => _change(context, ref, 'Delete this timetable? You can undo this for one hour.',
                                  () => Api.instance.delete('$_base/${t['id']}'), 'Timetable deleted'),
                              child: const Text('Delete', style: TextStyle(color: AppColors.danger))),
                        ]),
                      ]),
                    ),
                  ),
              ]),
      ),
    );
  }
}

class _Slots extends StatefulWidget {
  final dynamic id;
  final String className;
  final dynamic classId;
  const _Slots(this.id, this.className, this.classId);
  @override
  State<_Slots> createState() => _SlotsState();
}

class _SlotsState extends State<_Slots> {
  List<Json> _periods = [], _slots = [], _subjects = [], _faculty = [], _allStaff = [];
  Set<int> _breaks = {};
  bool _loading = true;
  String? _error;

  String get _path => '$_base/${widget.id}';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await Future.wait([
        Api.instance.data('$_path/period-slots'),
        Api.instance.data('$_path/slots'),
        Api.instance.data('$_path/slots/subjects'),
        Api.instance.data('$_path/slots/faculty'),
        Api.instance.data('$_path/break-config'),
        Api.instance.data('$_path/slots/faculty', query: {'all': 1}),
      ]);
      if (!mounted) return;
      setState(() {
        _periods = _rows(r[0]);
        _slots = _rows(r[1]);
        _subjects = _rows(r[2]);
        _faculty = _rows(r[3]);
        _allStaff = _rows(r[5]);
        _breaks = {for (final b in ((r[4] as Map)['breakPeriodIds'] as List? ?? [])) int.parse('$b')};
        _loading = false;
        _error = null;
      });
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _loading = false;
        });
      }
    }
  }

  bool _isBreak(dynamic periodId) => _breaks.contains(periodId);

  String _periodName(Json p) => '${p['label']}  ${p['time'] ?? ''}'.trim();

  Future<void> _edit(String day, Json period, [Json? slot]) async {
    // label -> id; the first entry empties the choice
    final subjects = {_none: null, for (final s in _subjects) '${s['code']}  ${s['name']}': s['id']};
    // the period's own teacher stays listed even when not allotted to the class, or saving would clear them
    final staff = {
      _none: null,
      for (final f in [..._faculty, ..._allStaff.where((a) => a['faculty_id'] == slot?['faculty_id'] && !_faculty.any((f) => f['faculty_id'] == a['faculty_id']))])
        '${f['Name']}  (${f['college_code'] ?? f['faculty_id']})': f['faculty_id']
    };
    final periods = {for (final p in _periods) _periodName(p): p['id']};
    String labelOf(Map<String, dynamic> map, dynamic id) => map.entries.where((e) => e.value == id).map((e) => e.key).firstOrNull ?? _none;
    String time(dynamic v) => '${v ?? ''}'.length >= 5 ? '$v'.substring(0, 5) : '';
    final breakTime = '${period['time'] ?? ''}'.split(' - ');

    Json body(Map<String, String> v) => {
          'day': v['day'],
          'period_slot_id': periods[v['period']],
          'subject_id': subjects[v['subject']],
          'faculty_id': staff[v['staff']],
          'session_type': v['type'],
          'is_lab_session': v['lab'] == 'Yes',
          'lab_pair_slot_id': periods[v['pair']],
          'lab_group': v['group']!.isEmpty ? null : v['group'],
          'room': v['room']!.isEmpty ? null : v['room'],
          'notes': v['notes']!.isEmpty ? null : v['notes'],
          'start_time': v['start']!.isEmpty ? null : v['start'],
          'end_time': v['end']!.isEmpty ? null : v['end'],
        };

    var copy = false;
    var split = false;
    final saved = await FormPage.open(
      context,
      FormPage(
        title: slot == null ? 'Add period' : 'Edit period',
        initial: {
          'day': day,
          'period': _periodName(period),
          'start': time(slot?['start_time'] ?? (breakTime.length == 2 ? '${breakTime[0]}:00' : '')),
          'end': time(slot?['end_time'] ?? (breakTime.length == 2 ? '${breakTime[1]}:00' : '')),
          'subject': labelOf(subjects, slot?['subject_id']),
          'staff': labelOf(staff, slot?['faculty_id']),
          'type': slot?['session_type'] ?? (_isBreak(period['id']) ? 'break' : 'theory'),
          'lab': slot?['is_lab_session'] == true ? 'Yes' : 'No',
          'pair': slot?['lab_pair_slot_id'] == null ? '' : labelOf(periods, slot!['lab_pair_slot_id']),
          'group': slot?['lab_group'] ?? '',
          'room': slot?['room'] ?? '',
          'notes': slot?['notes'] ?? '',
          'copy': 'No',
        },
        fields: [
          const Field('day', 'Day', kind: FieldKind.choice, options: _days, required: true),
          Field('period', 'Period', kind: FieldKind.choice, options: periods.keys.toList(), required: true),
          const Field('start', 'Start time (HH:MM)'),
          const Field('end', 'End time (HH:MM)'),
          Field('subject', 'Subject', kind: FieldKind.choice, options: subjects.keys.toList()),
          Field('staff', 'Faculty', kind: FieldKind.choice, options: staff.keys.toList()),
          const Field('type', 'Session type', kind: FieldKind.choice, options: sessionTypes, required: true),
          const Field('lab', 'Lab session', kind: FieldKind.choice, options: ['No', 'Yes']),
          Field('pair', 'Second lab period', kind: FieldKind.choice, options: periods.keys.toList()),
          const Field('group', 'Lab group'),
          const Field('room', 'Room / Lab'),
          const Field('notes', 'Notes or break name'),
          // the website offers this while editing a Monday period
          if (slot != null && day == 'Monday')
            const Field('copy', 'Copy to Tuesday-Saturday', kind: FieldKind.choice, options: ['No', 'Yes']),
        ],
        onSave: (v, _) async {
          final data = body(v);
          copy = v['copy'] == 'Yes';
          if (slot == null) {
            final r = await Api.instance.post('$_path/slots', data: data);
            split = r is Map && r['split'] == true;
          } else {
            await Api.instance.patch('$_path/slots/${slot['id']}', data: data);
          }
          if (copy) await _copyToWeek(data);
        },
      ),
    );
    if (saved) await _load();
    if (split && mounted) await _batches();
  }

  /// Two subjects in one hour: the class is typed in as two batches, by roll number.
  Future<void> _batches() async {
    List<Json> members = [];
    if (!await _try(context, () async => members = _rows(await Api.instance.data('/attendance/lab-batches/${widget.classId}'))) || !mounted) return;
    var message = '';
    final saved = await FormPage.open(
      context,
      FormPage(
        title: 'Batch split (${members.length} students)',
        initial: {
          'a': rollRanges(members.where((m) => m['lab_group'] == 'A')),
          'b': rollRanges(members.where((m) => m['lab_group'] == 'B')),
        },
        fields: const [
          Field('a', 'First batch roll numbers (e.g. 1-30)', required: true),
          Field('b', 'Second batch roll numbers (e.g. 31-60)', required: true),
        ],
        onSave: (v, _) async {
          final r = await Api.instance.put('/attendance/lab-batches', data: {'classId': widget.classId, 'batchA': v['a'], 'batchB': v['b']});
          message = '${(r as Map)['message'] ?? 'Batches saved'}';
        },
      ),
    );
    if (saved && mounted) showSnack(context, message);
  }

  /// As on the website: a break is copied whole; a lesson only copies its times, and an
  /// empty day gets an empty period at those times.
  Future<void> _copyToWeek(Json source) async {
    final isBreak = _isBreak(source['period_slot_id']) || source['session_type'] == 'break';
    final times = {'start_time': source['start_time'], 'end_time': source['end_time']};
    final blank = {'subject_id': null, 'faculty_id': null, 'room': null, 'is_lab_session': false};
    final kind = isBreak ? {'session_type': 'break', 'notes': source['notes'], ...blank} : null;
    for (final day in _days.skip(1)) {
      final there = _slots.where((s) => s['day'] == day && s['period_slot_id'] == source['period_slot_id']).firstOrNull;
      if (there != null) {
        await Api.instance.patch('$_path/slots/${there['id']}', data: {...times, ...?kind});
      } else {
        await Api.instance.post('$_path/slots', data: {
          'day': day,
          'period_slot_id': source['period_slot_id'],
          ...times,
          ...kind ?? {'session_type': 'theory', ...blank},
        });
      }
    }
  }

  Future<void> _remove(Json slot) async {
    if (!await _confirm(context, 'Delete this period?') || !mounted) return;
    if (await _try(context, () => Api.instance.delete('$_path/slots/${slot['id']}'))) await _load();
  }

  Future<void> _breakSetup() async {
    final saved = await Navigator.of(context).push<bool>(MaterialPageRoute(
        builder: (_) => _Breaks(_path, _periods, _breaks, _slots)));
    if (saved == true) await _load();
  }

  Future<void> _upload() async {
    final picked = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: ['csv']);
    if (picked.isEmpty || !mounted) return;
    final csv = utf8.decode(await File(picked.first.path!).readAsBytes(), allowMalformed: true);
    final parsed = parseSlotCsv(csv, {
      for (final s in _subjects) ...{'${s['code']}'.toLowerCase(): s['id'] as int, '${s['id']}': s['id'] as int}
    }, {
      for (final f in _allStaff) ...{
        '${f['college_code']}'.toLowerCase(): f['faculty_id'] as int,
        '${f['faculty_id']}': f['faculty_id'] as int
      }
    });
    if (!mounted) return;
    var done = false;
    if (parsed.slots.isNotEmpty) {
      Future<dynamic> send(bool allowClash) => Api.instance.post('$_path/slots/bulk', data: {'slots': parsed.slots, 'allowClash': allowClash});
      String? clash;
      done = await _try(context, () async {
        try {
          await send(false);
        } on ApiException catch (e) {
          if (e.status != 409 || !e.message.startsWith('Teacher already busy')) rethrow;
          clash = e.message;
        }
      });
      if (clash != null) {
        done = mounted && await _confirm(context, '$clash\n\nUpload anyway?') && mounted && await _try(context, () => send(true));
      }
    }
    if (!mounted) return;
    if (parsed.failed.isNotEmpty || done) {
      await showDialog<void>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text('${done ? parsed.slots.length : 0} period(s) uploaded'),
          content: SingleChildScrollView(child: Text(parsed.failed.join('\n'))),
          actions: [TextButton(onPressed: () => Navigator.pop(c), child: const Text('OK'))],
        ),
      );
    }
    if (done) await _load();
    if (done && mounted && parsed.slots.any((s) => s['lab_group'] != null)) await _batches();
  }

  /// Every day and period of the week, filled in where a lesson exists, as on the website.
  void _template() => openText(
      context,
      'timetable-${widget.className}-template.csv'.replaceAll(RegExp(r'[^A-Za-z0-9._-]+'), '-'),
      timetableTemplate(widget.className, _periods, _subjects, _faculty, _slots, _isBreak));

  Widget _day(String day) => ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 88), children: [
        if (_subjects.isEmpty)
          const Padding(
            padding: EdgeInsets.all(8),
            child: Text('Allocate subjects to this class first (More > Subject Allocation).', style: TextStyle(color: AppColors.muted)),
          ),
        for (final p in _periods) ...[
          for (final s in _slots.where((s) => s['day'] == day && s['period_slot_id'] == p['id']))
            Card(
              color: s['session_type'] == 'break' ? AppColors.beige : null,
              child: ListTile(
                leading: Text('${p['label']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                title: Text(s['session_type'] == 'break'
                    ? '${s['notes'] ?? 'Break'}'
                    : '${(s['subject'] as Map?)?['subject_name'] ?? (s['subject'] as Map?)?['name'] ?? s['notes'] ?? s['session_type'] ?? ''}'),
                subtitle: Text([
                  if (s['session_type'] != 'break') '${(s['faculty'] as Map?)?['Name'] ?? 'No faculty'}',
                  '${p['time']}',
                  if ('${s['room'] ?? ''}'.isNotEmpty) '${s['room']}',
                ].join('  •  ')),
                onTap: () => _edit(day, p, s),
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  // two subjects in one hour, one for each batch
                  if (s['session_type'] != 'break')
                    IconButton(tooltip: 'Add a second subject', icon: const Icon(Icons.call_split), onPressed: () => _edit(day, p)),
                  IconButton(tooltip: 'Delete period', icon: const Icon(Icons.close), onPressed: () => _remove(s)),
                ]),
              ),
            ),
          if (!_slots.any((s) => s['day'] == day && s['period_slot_id'] == p['id']))
            Card(
              child: ListTile(
                leading: Text('${p['label']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                title: Text(_isBreak(p['id']) ? 'Break' : 'Free', style: const TextStyle(color: AppColors.muted)),
                subtitle: Text('${p['time']}'),
                trailing: const Icon(Icons.add),
                onTap: () => _edit(day, p),
              ),
            ),
        ],
      ]);

  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: _days.length,
        child: Scaffold(
          appBar: AppBar(
            title: Text(widget.className),
            actions: [
              if (!_loading && _error == null)
                PopupMenuButton<String>(
                  onSelected: (v) => switch (v) {
                    'breaks' => _breakSetup(),
                    'batches' => _batches(),
                    _ => null,
                  },
                  itemBuilder: (_) => [
                    const PopupMenuItem(value: 'breaks', child: Text('Break periods')),
                    if (_slots.any((s) => s['lab_group'] != null))
                      const PopupMenuItem(value: 'batches', child: Text('Batch split')),
                  ],
                ),
            ],
            bottom: TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [for (final d in _days) Tab(text: d.substring(0, 3))]),
          ),
          body: _loading
              ? const Center(child: CircularProgressIndicator())
              : _error != null
                  ? EmptyState(icon: Icons.error_outline, title: _error!)
                  : Column(children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                        child: Wrap(spacing: 8, children: [
                          OutlinedButton.icon(icon: const Icon(Icons.download_outlined, size: 18), label: const Text('Download template'), onPressed: _template),
                          OutlinedButton.icon(icon: const Icon(Icons.upload_file, size: 18), label: const Text('Bulk upload'), onPressed: _upload),
                        ]),
                      ),
                      Expanded(child: TabBarView(children: [for (final d in _days) _day(d)])),
                    ]),
        ),
      );
}

/// Which periods are breaks, with their names and times (the website's Break Configuration).
/// "1:30 PM" or "13:30" as HH:MM; empty if it is not a time.
String to24h(String text) {
  final m = RegExp(r'(\d{1,2}):(\d{2})\s*([ap]m)?', caseSensitive: false).firstMatch(text);
  if (m == null) return '';
  var hour = int.parse(m[1]!);
  final half = m[3]?.toLowerCase();
  if (half == 'pm' && hour < 12) hour += 12;
  if (half == 'am' && hour == 12) hour = 0;
  return '${'$hour'.padLeft(2, '0')}:${m[2]}';
}

class _Breaks extends StatefulWidget {
  final String path;
  final List<Json> periods, slots;
  final Set<int> breaks;
  const _Breaks(this.path, this.periods, this.breaks, this.slots);
  @override
  State<_Breaks> createState() => _BreaksState();
}

class _BreaksState extends State<_Breaks> {
  late final _on = {...widget.breaks};
  final _text = <String, TextEditingController>{};
  bool _busy = false;

  TextEditingController _box(int id, String key) => _text.putIfAbsent('$id $key', () {
        final slot = widget.slots.where((s) => s['period_slot_id'] == id && s['session_type'] == 'break').firstOrNull;
        var v = '${slot?[key == 'name' ? 'notes' : '${key}_time'] ?? ''}';
        if (key != 'name' && v.length > 5) v = v.substring(0, 5);
        // as on the website, a new break starts with the period's own times
        if (key != 'name' && v.isEmpty) {
          final time = '${widget.periods.where((p) => p['id'] == id).firstOrNull?['time'] ?? ''}'.split('-');
          if (time.length == 2) v = to24h(time[key == 'start' ? 0 : 1]);
        }
        return TextEditingController(text: v);
      });

  @override
  void dispose() {
    for (final c in _text.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    final timings = [
      for (final id in _on)
        {
          'period_slot_id': id,
          'start_time': _box(id, 'start').text.trim(),
          'end_time': _box(id, 'end').text.trim(),
          'break_name': _box(id, 'name').text.trim().isEmpty ? (id == 5 ? 'Lunch' : 'Tea Break') : _box(id, 'name').text.trim(),
        }
    ];
    final bad = timings.where((t) => '${t['start_time']}'.isEmpty || '${t['end_time']}'.isEmpty).firstOrNull;
    if (bad != null) return showSnack(context, 'Give the start and end time of every break', error: true);
    setState(() => _busy = true);
    final ok = await _try(context, () => Api.instance.post('${widget.path}/break-config', data: {'breakPeriodIds': _on.toList(), 'breakTimings': timings}));
    if (!mounted) return;
    if (ok) {
      Navigator.pop(context, true);
    } else {
      setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Break periods')),
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(12),
          child: Column(children: [
            for (final p in widget.periods)
              Card(
                child: Column(children: [
                  SwitchListTile(
                    title: Text('Period ${p['id']}'),
                    subtitle: Text('${p['time']}'),
                    value: _on.contains(p['id']),
                    onChanged: (v) => setState(() => v ? _on.add(p['id'] as int) : _on.remove(p['id'])),
                  ),
                  if (_on.contains(p['id']))
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                      child: Column(children: [
                        TextField(controller: _box(p['id'], 'name'), decoration: const InputDecoration(labelText: 'Break name')),
                        const SizedBox(height: 8),
                        Row(children: [
                          Expanded(child: TextField(controller: _box(p['id'], 'start'), decoration: const InputDecoration(labelText: 'Start (HH:MM)'))),
                          const SizedBox(width: 8),
                          Expanded(child: TextField(controller: _box(p['id'], 'end'), decoration: const InputDecoration(labelText: 'End (HH:MM)'))),
                        ]),
                      ]),
                    ),
                ]),
              ),
            const SizedBox(height: 8),
            FilledButton(onPressed: _busy ? null : _save, child: const Text('Save breaks')),
          ]),
        ),
      );
}
