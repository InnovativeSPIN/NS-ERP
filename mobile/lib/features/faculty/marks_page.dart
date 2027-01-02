import 'dart:convert';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';
import 'marks.dart';

const _locked = ['submitted', 'under_review', 'verified', 'published'];

/// Pick a subject, then enter the marks on its mark sheets.
class FacultyMarksPage extends ConsumerWidget {
  const FacultyMarksPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: const Text('Internal Marks')),
        body: AsyncBody(
          value: ref.watch(assignmentsProvider),
          onRefresh: () => ref.refresh(assignmentsProvider.future),
          builder: (rows) => rows.isEmpty
              ? const EmptyState(icon: Icons.menu_book_outlined, title: 'No subjects assigned to you')
              : ListView(padding: const EdgeInsets.all(16), children: [
                  for (final a in rows)
                    Card(
                      child: ListTile(
                        title: Text('${(a['subject'] as Map?)?['name'] ?? 'Subject'}',
                            style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text(
                            '${(a['class'] as Map?)?['name'] ?? ''} ${(a['class'] as Map?)?['section'] ?? ''}  •  Sem ${a['semester']}  •  ${a['academic_year']}'),
                        trailing: const Icon(Icons.chevron_right, color: AppColors.muted),
                        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => _EntryPage(a))),
                      ),
                    ),
                ]),
        ),
      );
}

class _EntryPage extends StatefulWidget {
  final Map<String, dynamic> assignment;
  const _EntryPage(this.assignment);
  @override
  State<_EntryPage> createState() => _EntryState();
}

class _EntryState extends State<_EntryPage> {
  List<Map<String, dynamic>> _sheets = const [];
  Map<String, dynamic>? _sheet; // the one on screen
  List<Map<String, dynamic>>? _students;
  final _marks = <dynamic, Map<String, String>>{};
  // hours start from the attendance register; once the staff types them, theirs are saved
  final _attended = <dynamic, String>{};
  String _total = '';
  bool _typed = false;
  bool get _fixedHours => _regulation == '2025'; // always 45
  String _regulation = '', _status = 'draft';
  String? _rejection, _error;
  bool _busy = false;
  int _imports = 0; // redraws the boxes after a sheet is loaded

  Map<String, dynamic> get _subject => {
        'subjectId': widget.assignment['subject_id'],
        'classId': widget.assignment['class_id'],
        'academicYear': widget.assignment['academic_year'],
      };

  Map<String, dynamic> get _batch =>
      {..._subject, 'semester': widget.assignment['semester'], 'internalNumber': _sheet?['n']};

  bool get _readOnly => _locked.contains(_status);

  @override
  void initState() {
    super.initState();
    _open();
  }

  /// The regulation chosen at allocation decides which sheets there are.
  Future<void> _open() async {
    try {
      final r = await Api.instance.get('/faculty/academics/assessment/scheme', query: _subject);
      if (!mounted) return;
      _regulation = '${r['regulation']}';
      _sheets = [for (final s in r['sheets'] as List) Map<String, dynamic>.from(s as Map)];
      _sheet = _sheets.first;
      await _load();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _load() async {
    final wanted = _sheet?['n'];
    setState(() {
      _error = null;
      _students = null;
    });
    try {
      final r = await Api.instance.get('/faculty/academics/assessment/students', query: _batch);
      if (!mounted || wanted != _sheet?['n']) return;
      setState(() {
        _status = '${r['status'] ?? 'draft'}';
        _rejection = r['rejectionReason']?.toString();
        _students = [for (final s in r['data'] as List) Map<String, dynamic>.from(s as Map)];
        _marks.clear();
        _attended.clear();
        _typed = _students!.any((s) => s['manualHours'] == true);
        final totals = [for (final s in _students!) ((s['hours'] as Map?)?['total'] as num?) ?? 0];
        final most = totals.fold<num>(0, (a, b) => b > a ? b : a);
        _total = most == 0 ? '' : '${most.round()}';
        for (final s in _students!) {
          final attended = (s['hours'] as Map?)?['attended'] as num?;
          _attended[s['id']] = attended == null ? '' : '${attended.round()}';
          final parts = s['parts'] as Map? ?? {};
          _marks[s['id']] = {
            for (final f in _sheet!['fields'] as List)
              '${f['key']}': parts[f['key']] == null ? '' : showMark(parts[f['key']] as num),
          };
        }
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _template() async {
    final saved = await FilePicker.saveFile(
        fileName: 'internal-marks-template.csv', bytes: utf8.encode(marksCsv(_sheet!, _students!, _marks)));
    if (saved != null && mounted) showSnack(context, 'Template saved');
  }

  Future<void> _import() async {
    final picked = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: ['csv']);
    if (picked.isEmpty) return;
    final text = utf8.decode(await picked.first.readAsBytes(), allowMalformed: true);
    if (!mounted) return;
    final r = importMarksCsv(text, _sheet!, _students!, _marks);
    if (r.filled > 0) setState(() => _imports++);
    showSnack(
        context,
        r.filled > 0 ? 'Filled marks for ${r.filled} students. Check them, then save.' : 'Nothing was filled in. ${r.problems.take(3).join('; ')}',
        error: r.filled == 0);
  }

  /// Attended and total hours behind a student's row: the typed ones, else the register's.
  (num, num) _hoursOf(Map<String, dynamic> s) {
    final typed = num.tryParse(_attended[s['id']] ?? '');
    if (!_typed || typed == null) return (s['attended'] as num? ?? 0, s['conducted'] as num? ?? 0);
    return (typed, _fixedHours ? 45 : num.tryParse(_total) ?? 0);
  }

  SheetResult _result(Map<String, dynamic> s) =>
      previewSheet(_sheet!, _hoursOf(s).$1, _hoursOf(s).$2, _marks[s['id']]!);

  Future<void> _save({required bool submit}) async {
    // Every row must hold sensible numbers before anything is sent
    for (final s in _students!) {
      if (!_marks[s['id']]!.values.every(validMark)) {
        return showSnack(context, '${s['name']}: marks must be from 0 to 100', error: true);
      }
      if (submit && !_result(s).complete) {
        final noHours = _sheet!['attendance'] != null && _hoursOf(s).$2 == 0;
        return showSnack(context, '${s['name']}: ${noHours ? 'no attendance is recorded for this subject' : 'fill in every mark'}',
            error: true);
      }
    }
    if (submit) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: const Text('Send to the Exam Cell?'),
          content: const Text('You cannot edit these marks after submitting.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
            TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Submit')),
          ],
        ),
      );
      if (ok != true) return;
    }
    setState(() => _busy = true);
    try {
      await Api.instance.post('/faculty/academics/assessment/marks/save', data: {
        ..._batch,
        'totalHours': int.tryParse(_total),
        'marks': [
          for (final s in _students!) {'studentId': s['id'], 'parts': _marks[s['id']], if (_typed) 'attended': _attended[s['id']]},
        ],
      });
      if (submit) {
        final cls = widget.assignment['class'] as Map?;
        await Api.instance.post('/faculty/academics/assessment/marks/submit',
            data: {..._batch, 'batch': [cls?['name'], cls?['section']].where((v) => '${v ?? ''}'.isNotEmpty).join('-')});
        _status = 'submitted';
      }
      if (mounted) showSnack(context, submit ? 'Marks submitted' : 'Draft saved');
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final students = _students;
    return Scaffold(
      appBar: AppBar(title: Text('${(widget.assignment['subject'] as Map?)?['code'] ?? 'Marks'}  •  R$_regulation')),
      body: Column(children: [
        if (_sheets.length > 1)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: SegmentedButton<int>(
              segments: [for (final x in _sheets) ButtonSegment(value: x['n'] as int, label: Text('${x['label']}'))],
              selected: {_sheet!['n'] as int},
              onSelectionChanged: _busy
                  ? null
                  : (v) {
                      _sheet = _sheets.firstWhere((x) => x['n'] == v.first);
                      _load();
                    },
            ),
          ),
        Expanded(
          child: _error != null
              ? EmptyState(icon: Icons.error_outline, title: _error!)
              : students == null
                  ? const Center(child: CircularProgressIndicator())
                  : ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: students.length + 1,
                      itemBuilder: (_, i) => i == 0 ? _header(students) : _row(students[i - 1]),
                    ),
        ),
      ]),
      bottomNavigationBar: students == null || students.isEmpty || _readOnly
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(children: [
                  Expanded(
                      child: OutlinedButton(
                          onPressed: _busy ? null : () => _save(submit: false), child: const Text('Save draft'))),
                  const SizedBox(width: 12),
                  Expanded(
                      child: FilledButton(
                          onPressed: _busy ? null : () => _save(submit: true), child: const Text('Submit'))),
                ]),
              ),
            ),
    );
  }

  Widget _header(List<Map<String, dynamic>> students) {
    final noAttendance = students.where((s) => _hoursOf(s).$2 == 0).length;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Status: $_status${_rejection == null || _rejection!.isEmpty ? '' : '\nReturned: $_rejection'}',
            style: const TextStyle(color: AppColors.muted)),
        Text(
            'Enter every mark out of 100. Hours start from attendance and can be typed over${_fixedHours ? ' (always out of 45)' : ''}.',
            style: const TextStyle(color: AppColors.muted, fontSize: 12)),
        Padding(
          padding: const EdgeInsets.only(top: 14, bottom: 6),
          child: SizedBox(
            width: 180,
            child: TextFormField(
              key: ValueKey('total-${_sheet!['n']}'),
              initialValue: _fixedHours ? '45' : _total,
              enabled: !_readOnly && !_fixedHours,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(3)],
              decoration: const InputDecoration(labelText: 'Total hours taken', isDense: true),
              onChanged: (v) => setState(() {
                _total = v;
                _typed = true;
              }),
            ),
          ),
        ),
        if (noAttendance > 0)
          Text(
              'No attendance is recorded for ${noAttendance == students.length ? 'this subject yet' : '$noAttendance students'}.'
              '${_sheet!['attendance'] != null ? ' Their assignment mark cannot be worked out until it is marked.' : ''}',
              style: const TextStyle(color: AppColors.danger, fontSize: 12)),
        if (!_readOnly)
          Wrap(spacing: 8, children: [
            OutlinedButton.icon(onPressed: _template, icon: const Icon(Icons.download_outlined, size: 18), label: const Text('Template')),
            OutlinedButton.icon(onPressed: _import, icon: const Icon(Icons.upload_file, size: 18), label: const Text('Import CSV')),
          ]),
      ]),
    );
  }

  Widget _row(Map<String, dynamic> s) {
    final m = _marks[s['id']]!;
    final result = _result(s);
    final sheet = _sheet!;
    final attendance = sheet['attendance'] as Map?;
    final separate = sheet['separate'] == true;
    final (attended, conducted) = _hoursOf(s);
    final percentage = conducted > 0 ? (attended * 10000 / conducted).round() / 100 : null;
    final total = result.total ?? (m.values.every((v) => v.isEmpty) ? s['earlierTotal'] as num? : null);
    // what each mark counts for; project reviews are only added up, and an exam out of 100 needs no second figure
    final converted = [
      for (final f in sheet['fields'] as List)
        if (sheet['label'] != 'Project reviews' && ((f['to'] as num) != 100 || attendance?['field'] == f['key']))
          '${separate ? '${f['label']} final' : f['label']}: ${showMark(result.converted['${f['key']}'])}'
              ' / ${((f['to'] as num) + (attendance?['field'] == f['key'] ? attendance!['marks'] as num : 0)).round()}'
    ];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(
                child: Text('${s['name']}\n${s['regNo']}', style: const TextStyle(fontWeight: FontWeight.w700))),
            if (!separate)
              Text(total == null ? '-' : '${showMark(total)} / 100',
                  style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.maroon)),
          ]),
          const SizedBox(height: 6),
          Text(
              (s['register']?['conducted'] ?? 0) == 0
                  ? 'ERP attendance: none recorded'
                  : 'ERP attendance: ${s['register']['attended']} / ${s['register']['conducted']} '
                      '(${showMark((s['register']['attended'] * 10000 / s['register']['conducted']).round() / 100)}%) • reference only',
              style: const TextStyle(fontSize: 12, color: AppColors.muted)),
          const SizedBox(height: 6),
          Row(children: [
            SizedBox(
              width: 130,
              child: TextFormField(
                key: ValueKey('hours-${sheet['n']}-${s['id']}'),
                initialValue: _attended[s['id']],
                enabled: !_readOnly,
                keyboardType: TextInputType.number,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(3)],
                decoration: const InputDecoration(labelText: 'Hours attended', isDense: true),
                onChanged: (v) => setState(() {
                  _attended[s['id']] = v;
                  _typed = true;
                }),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
                child: Text(
                    percentage == null
                        ? 'No attendance'
                        : '${showMark(percentage)}%${attendance != null ? '  •  Attendance mark ${showMark(result.attendanceMark)} / ${attendance['marks']}' : ''}',
                    style: const TextStyle(fontSize: 12, color: AppColors.muted))),
          ]),
          const SizedBox(height: 8),
          Row(children: [
            for (final f in sheet['fields'] as List)
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: TextFormField(
                    key: ValueKey('${sheet['n']}-${s['id']}-${f['key']}-$_imports'),
                    initialValue: m['${f['key']}'],
                    enabled: !_readOnly,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    inputFormatters: [TextInputFormatter.withFunction((old, v) => validMark(v.text) ? v : old)],
                    decoration: InputDecoration(labelText: '${f['label']}', isDense: true),
                    onChanged: (v) => setState(() => m['${f['key']}'] = v.trim()),
                  ),
                ),
              ),
          ]),
          if (converted.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(converted.join('  •  '), style: const TextStyle(fontSize: 12, color: AppColors.maroon)),
            ),
        ]),
      ),
    );
  }
}
