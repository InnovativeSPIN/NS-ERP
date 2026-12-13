import 'dart:convert';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';
import 'marks.dart';

const _exams = {1: 'Internal I', 2: 'Internal II', 3: 'Model Exam'};
const _locked = ['submitted', 'under_review', 'verified', 'published'];

/// Pick a subject and exam, then enter the marks.
class FacultyMarksPage extends ConsumerStatefulWidget {
  const FacultyMarksPage({super.key});
  @override
  ConsumerState<FacultyMarksPage> createState() => _PickState();
}

class _PickState extends ConsumerState<FacultyMarksPage> {
  int _exam = 1;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Internal Marks')),
        body: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            child: SegmentedButton<int>(
              segments: [for (final e in _exams.entries) ButtonSegment(value: e.key, label: Text(e.value))],
              selected: {_exam},
              onSelectionChanged: (s) => setState(() => _exam = s.first),
            ),
          ),
          Expanded(
            child: AsyncBody(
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
                            onTap: () => Navigator.of(context)
                                .push(MaterialPageRoute(builder: (_) => _EntryPage(a, _exam))),
                          ),
                        ),
                    ]),
            ),
          ),
        ]),
      );
}

class _EntryPage extends StatefulWidget {
  final Map<String, dynamic> assignment;
  final int exam;
  const _EntryPage(this.assignment, this.exam);
  @override
  State<_EntryPage> createState() => _EntryState();
}

class _EntryState extends State<_EntryPage> {
  List<Map<String, dynamic>>? _students;
  final _marks = <dynamic, Map<String, String>>{};
  String _status = 'draft';
  String? _rejection, _error;
  bool _busy = false;
  int _imports = 0; // redraws the boxes after a sheet is loaded

  Future<void> _template() async {
    final saved = await FilePicker.saveFile(
        fileName: 'internal-marks-template.csv', bytes: utf8.encode(marksCsv(_students!, _marks)));
    if (saved != null && mounted) showSnack(context, 'Template saved');
  }

  Future<void> _import() async {
    final picked = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: ['csv']);
    if (picked.isEmpty) return;
    final text = utf8.decode(await picked.first.readAsBytes(), allowMalformed: true);
    if (!mounted) return;
    final r = importMarksCsv(text, _students!, _marks);
    if (r.filled > 0) setState(() => _imports++);
    showSnack(
        context,
        r.filled > 0 ? 'Filled marks for ${r.filled} students. Check them, then save.' : 'Nothing was filled in. ${r.problems.take(3).join('; ')}',
        error: r.filled == 0);
  }

  Map<String, dynamic> get _batch => {
        'subjectId': widget.assignment['subject_id'],
        'classId': widget.assignment['class_id'],
        'semester': widget.assignment['semester'],
        'academicYear': widget.assignment['academic_year'],
        'internalNumber': widget.exam,
      };

  bool get _readOnly => _locked.contains(_status);

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final r = await Api.instance.get('/faculty/academics/assessment/students', query: _batch);
      if (!mounted) return;
      setState(() {
        _status = '${r['status'] ?? 'draft'}';
        _rejection = r['rejectionReason']?.toString();
        _students = [for (final s in r['data'] as List) Map<String, dynamic>.from(s as Map)];
        for (final s in _students!) {
          _marks[s['id']] = {
            for (final k in markInputs) k: '${(s['marks'] as Map)[k] ?? ''}',
          };
        }
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _save({required bool submit}) async {
    // Every row must hold sensible numbers before anything is sent
    for (final s in _students!) {
      final problem = markProblem(_marks[s['id']]!, complete: submit);
      if (problem != null) return showSnack(context, '${s['name']}: $problem', error: true);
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
        'marks': [
          for (final s in _students!) {'studentId': s['id'], ...computeMarks(_marks[s['id']]!), 'remarks': ''},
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
      appBar: AppBar(
          title: Text('${_exams[widget.exam]} • ${(widget.assignment['subject'] as Map?)?['code'] ?? ''}')),
      body: _error != null
          ? EmptyState(icon: Icons.error_outline, title: _error!)
          : students == null
              ? const Center(child: CircularProgressIndicator())
              : ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: students.length + 1,
                  itemBuilder: (_, i) {
                    if (i == 0) {
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(
                            'Status: $_status${_rejection == null || _rejection!.isEmpty ? '' : '\nReturned: $_rejection'}',
                            style: const TextStyle(color: AppColors.muted),
                          ),
                          if (!_readOnly)
                            Wrap(spacing: 8, children: [
                              OutlinedButton.icon(onPressed: _template, icon: const Icon(Icons.download_outlined, size: 18), label: const Text('Template')),
                              OutlinedButton.icon(onPressed: _import, icon: const Icon(Icons.upload_file, size: 18), label: const Text('Import CSV')),
                            ]),
                        ]),
                      );
                    }
                    final s = students[i - 1];
                    return _row(s, _marks[s['id']]!);
                  },
                ),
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

  Widget _row(Map<String, dynamic> s, Map<String, String> m) {
    final total = computeMarks(m)['totalMarks']!;
    Widget field(String key, String label) => Expanded(
          child: Padding(
            padding: const EdgeInsets.only(right: 6),
            child: TextFormField(
              key: ValueKey('${s['id']}-$key-$_imports'),
              initialValue: m[key],
              enabled: !_readOnly,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: InputDecoration(labelText: label, isDense: true),
              onChanged: (v) => setState(() => m[key] = v.trim()),
            ),
          ),
        );
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(
                child: Text('${s['name']}\n${s['regNo']}', style: const TextStyle(fontWeight: FontWeight.w700))),
            Text(total.isEmpty ? '-' : '$total / 100',
                style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.maroon)),
          ]),
          const SizedBox(height: 8),
          Row(children: [field('internal100', 'Exam /100'), field('assignment1', 'Asg 1'), field('assignment2', 'Asg 2')]),
          const SizedBox(height: 8),
          Row(children: [field('presentHours', 'Present hrs'), field('workingHours', 'Working hrs'), const Spacer()]),
        ]),
      ),
    );
  }
}
