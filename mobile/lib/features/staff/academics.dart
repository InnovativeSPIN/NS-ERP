/// The website's Academics page: syllabus progress of each class, and subject credits.
/// Course plan entry (the website's "Course File" tab) lives in course_plan.dart.
library;

import 'dart:convert';
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/form_page.dart';
import '../../core/resource.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

typedef Json = Map<String, dynamic>;
List<Json> _rows(dynamic v) => [for (final e in (v as List? ?? [])) Map<String, dynamic>.from(e as Map)];

const _base = '/faculty/academics';

final _classes = FutureProvider.autoDispose<List<Json>>((_) async => _rows(await Api.instance.data('$_base/my-classes')));
final _credits = FutureProvider.autoDispose<List<Json>>(
    (_) async => _rows((await Api.instance.get('$_base/my-subjects') as Map)['grouped']));

/// The website's course file CSV (unit_label or unit_number, topic, ...) as lesson plan topics.
const courseCsvTemplate = 'sno,unit_label,topic,co_number,btl,delivery_mode,reference_book,periods_required,tentative_date\n'
    '1,Unit 1,Introduction to the subject,CO1,BT2,PPT,T1,1,2027-01-11\n';

List<Json> parseCourseCsv(String csv) {
  final lines = const LineSplitter().convert(csv).where((l) => l.trim().isNotEmpty).toList();
  if (lines.length < 2) throw const FormatException('The file needs a header and at least one topic');
  final head = [for (final h in lines.first.split(',')) h.trim().toLowerCase()];
  if (!head.contains('topic') || !(head.contains('unit_label') || head.contains('unit_number'))) {
    throw const FormatException('The file needs "topic" and "unit_label" or "unit_number" columns');
  }
  final topics = <Json>[];
  final units = <String>[];
  var total = 0;
  for (final line in lines.skip(1)) {
    final row = [for (final c in line.split(',')) c.trim()];
    String at(String k) => head.indexOf(k) < 0 || head.indexOf(k) >= row.length ? '' : row[head.indexOf(k)];
    if (at('topic').isEmpty) continue;
    final unit = at('unit_label').isNotEmpty ? at('unit_label') : 'Unit ${at('unit_number').isEmpty ? 1 : at('unit_number')}';
    if (!units.contains(unit)) units.add(unit);
    final periods = int.tryParse(at('periods_required')) ?? 1;
    total += periods;
    final dmy = RegExp(r'^(\d{2})[/-](\d{2})[/-](\d{4})$').firstMatch(at('tentative_date'));
    final date = dmy != null ? '${dmy[3]}-${dmy[2]}-${dmy[1]}' : at('tentative_date');
    topics.add({
      'sno': topics.length + 1,
      'unit_number': units.indexOf(unit) + 1,
      'unit_label': unit,
      'topic': at('topic'),
      'co_number': at('co_number'),
      'btl': at('btl'),
      'delivery_mode': at('delivery_mode'),
      'reference_book': at('reference_book'),
      'periods_required': periods,
      'cumulative_periods': total,
      'tentative_date': DateTime.tryParse(date) == null ? null : date,
    });
  }
  if (topics.isEmpty) throw const FormatException('No topics found in the file');
  return topics;
}

Future<void> _courseFile(BuildContext context, Json c, String action) async {
  try {
    if (action == 'progress') {
      await Navigator.of(context).push(MaterialPageRoute(
          builder: (_) => DataPage('Lesson plan progress',
              '$_base/course-plans/progress?subjectId=${c['subject_id']}&classId=${c['class_id']}')));
      return;
    }
    if (action == 'delete') {
      final yes = await showDialog<bool>(
        context: context,
        builder: (d) => AlertDialog(title: const Text('Delete the course plan of this class?'), actions: [
          TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(d, true), child: const Text('Delete')),
        ]),
      );
      if (yes != true) return;
      await Api.instance.delete('$_base/course-plans/bulk?subjectId=${c['subject_id']}&classId=${c['class_id']}');
      if (context.mounted) showSnack(context, 'Course plan deleted');
      return;
    }
    if (action == 'template') {
      await openText(context, 'Course-Plan-Template.csv', courseCsvTemplate);
      return;
    }
    final picked = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: ['csv']);
    if (picked.isEmpty) return;
    final topics = parseCourseCsv(utf8.decode(await File(picked.first.path!).readAsBytes(), allowMalformed: true));
    final now = DateTime.now();
    final year = now.month >= 6 ? now.year : now.year - 1;
    await Api.instance.post('$_base/course-plans/bulk', data: {
      'subjectId': c['subject_id'],
      'classId': c['class_id'],
      'academic_year': '$year-${year + 1}',
      'semester': int.tryParse('${c['semester']}') ?? 1,
      'topics': topics,
    });
    if (context.mounted) showSnack(context, '${topics.length} topics uploaded and sent for approval');
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
  } on FormatException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
  }
}

class AcademicsPage extends ConsumerWidget {
  const AcademicsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => DefaultTabController(
        length: 2,
        child: Scaffold(
          appBar: AppBar(title: const Text('Academics'), bottom: const TabBar(tabs: [Tab(text: 'Syllabus'), Tab(text: 'Credits')])),
          body: TabBarView(children: [
            AsyncBody<List<Json>>(
              value: ref.watch(_classes),
              onRefresh: () async => ref.invalidate(_classes),
              builder: (rows) => rows.isEmpty
                  ? const EmptyState(icon: Icons.menu_book_outlined, title: 'No classes allocated')
                  : ListView(padding: const EdgeInsets.all(12), children: [
                      for (final c in rows)
                        Card(
                          child: ListTile(
                            title: Text('${c['subjectCode']}  ${c['subject']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Text('${c['className']}  •  Sem ${c['semester']}'),
                            trailing: PopupMenuButton<String>(
                              onSelected: (v) => _courseFile(context, c, v),
                              itemBuilder: (_) => const [
                                PopupMenuItem(value: 'progress', child: Text('Lesson plan progress')),
                                PopupMenuItem(value: 'template', child: Text('Download CSV template')),
                                PopupMenuItem(value: 'upload', child: Text('Upload course file (CSV)')),
                                PopupMenuItem(value: 'delete', child: Text('Delete course plan')),
                              ],
                            ),
                            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => _Syllabus(c))),
                          ),
                        ),
                    ]),
            ),
            AsyncBody<List<Json>>(
              value: ref.watch(_credits),
              onRefresh: () async => ref.invalidate(_credits),
              builder: (groups) => groups.isEmpty
                  ? const EmptyState(icon: Icons.school_outlined, title: 'No subjects allocated')
                  : ListView(padding: const EdgeInsets.all(12), children: [
                      for (final g in groups)
                        SectionCard(
                          title: '${g['department']}  •  Year ${g['year']}  •  Sem ${g['semester']}',
                          subtitle: '${g['academic_year'] ?? ''}',
                          child: Column(children: [
                            for (final s in _rows(g['subjects']))
                              ListTile(
                                contentPadding: EdgeInsets.zero,
                                title: Text('${s['code']}  ${s['name']}'),
                                subtitle: Text('${s['category']}  •  L ${s['lectureHours']}  T ${s['tutorialHours']}  P ${s['practicalHours']}'),
                                trailing: Text('${num.tryParse('${s['credits']}')?.toString().replaceAll(RegExp(r'\.0$'), '') ?? '-'} cr', style: const TextStyle(fontWeight: FontWeight.w800)),
                              ),
                          ]),
                        ),
                    ]),
            ),
          ]),
        ),
      );
}

class _Syllabus extends StatefulWidget {
  final Json klass;
  const _Syllabus(this.klass);
  @override
  State<_Syllabus> createState() => _SyllabusState();
}

class _SyllabusState extends State<_Syllabus> {
  List<Json>? _topics;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final c = widget.klass;
    try {
      final rows = _rows(await Api.instance.data('$_base/course-plans', query: {
        'subjectId': c['subject_id'],
        'classId': c['class_id'],
        'facultyId': c['faculty_id'],
        'includePending': true,
      }));
      if (mounted) {
        setState(() {
          _topics = rows;
          _error = null;
        });
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  /// Records a topic as covered or as a deviation, as the website's attendance page does.
  Future<void> _record(Json t) async {
    final saved = await FormPage.open(
      context,
      FormPage(
        title: 'Record coverage',
        initial: {'status': 'Covered', 'date': DateFormat('yyyy-MM-dd').format(DateTime.now()), 'periods': '1'},
        fields: const [
          Field('status', 'Status', kind: FieldKind.choice, options: ['Covered', 'Deviation'], required: true),
          Field('date', 'Date', kind: FieldKind.date, required: true),
          Field('periods', 'Periods taken'),
          Field('reason', 'Reason (for a deviation)', kind: FieldKind.multiline),
        ],
        onSave: (v, _) => Api.instance.post('$_base/coverage-tracking', data: {
          'lesson_plan_id': t['id'],
          'status': v['status'] == 'Covered' ? 'completed' : 'deviation',
          'coverage_date': v['date'],
          'periods_delta': int.tryParse('${v['periods']}') ?? 1,
          'deviation_reason': v['reason'],
        }),
      ),
    );
    if (saved) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final topics = _topics;
    final units = <String, List<Json>>{};
    for (final t in topics ?? <Json>[]) {
      units.putIfAbsent('${t['unit_label'] ?? ''}'.isEmpty ? 'Unit ${t['unit_number'] ?? ''}' : '${t['unit_label']}', () => []).add(t);
    }
    final done = (topics ?? []).where((t) => t['is_completed'] == true).length;
    return Scaffold(
      appBar: AppBar(title: Text('${widget.klass['subjectCode']}  ${widget.klass['className']}')),
      body: _error != null
          ? EmptyState(icon: Icons.error_outline, title: _error!)
          : topics == null
              ? const Center(child: CircularProgressIndicator())
              : topics.isEmpty
                  ? const EmptyState(icon: Icons.list_alt, title: 'No topics yet. Add them under My Course Plans.')
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView(padding: const EdgeInsets.all(12), children: [
                        SectionCard(
                          title: '$done of ${topics.length} topics covered',
                          child: LinearProgressIndicator(value: done / topics.length, minHeight: 8),
                        ),
                        for (final u in units.entries) ...[
                          Padding(
                            padding: const EdgeInsets.fromLTRB(4, 12, 4, 4),
                            child: Text(u.key, style: const TextStyle(fontWeight: FontWeight.w800)),
                          ),
                          for (final t in u.value)
                            Card(
                              child: ListTile(
                                leading: Icon(
                                  t['coverage_status'] == 'deviation'
                                      ? Icons.warning_amber
                                      : t['is_completed'] == true
                                          ? Icons.check_circle
                                          : Icons.radio_button_unchecked,
                                  color: t['coverage_status'] == 'deviation'
                                      ? Colors.orange
                                      : t['is_completed'] == true
                                          ? Colors.green
                                          : AppColors.muted,
                                ),
                                title: Text('${t['topic']}'),
                                subtitle: Text('${t['periods_taken'] ?? 0}/${t['periods_required']} periods  •  ${t['approval_status'] ?? 'draft'}'
                                    '${t['deviation_reason'] != null ? '\nReason: ${t['deviation_reason']}' : ''}'),
                                onTap: () => _record(t),
                              ),
                            ),
                        ],
                      ]),
                    ),
    );
  }
}
