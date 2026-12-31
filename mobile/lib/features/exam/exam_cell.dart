import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../web/screens.dart' show pastRecords;
import 'package:intl/intl.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

import '../../core/api.dart';
import '../../core/resource.dart' show withCollegeHeader;
import '../../core/form_page.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../faculty/marks.dart';

typedef Row_ = Map<String, dynamic>;
List<Row_> _rows(dynamic v) => [for (final e in (v as List? ?? [])) Map<String, dynamic>.from(e as Map)];

const _exams = {'1': 'Internal I', '2': 'Internal II', '3': 'Model / Lab'};
const _statuses = {'': 'All', 'submitted': 'Pending', 'under_review': 'Under review', 'published': 'Published', 'rejected': 'Returned'};

final _stats = FutureProvider.autoDispose<Row_>(
    (ref) async => Map<String, dynamic>.from(await Api.instance.data('/exam-cell/dashboard/stats') as Map));
final _submissions = FutureProvider.autoDispose.family<List<Row_>, String>((ref, status) async => _rows(
    await Api.instance.data('/exam-cell/submissions', query: status.isEmpty ? null : {'status': status})));
final _notices = FutureProvider.autoDispose<List<Row_>>(
    (ref) async => _rows(await Api.instance.data('/exam-cell/notifications')));

String _subject(Row_ s) {
  final m = s['subject'] as Map? ?? {};
  return '${m['code'] ?? m['subject_code'] ?? ''}  ${m['name'] ?? m['subject_name'] ?? 'Subject'}'.trim();
}

String _class(Row_ s) {
  final m = s['class'] as Map? ?? {};
  final name = '${m['name'] ?? ''}', section = '${m['section'] ?? ''}';
  return name.endsWith(' $section') ? name : '$name $section'.trim();
}

/// The server sends decimals as "80.00".
String _num(dynamic v) => '${v ?? ''}'.replaceAll('.00', '');

/// The whole Exam Cell portal: four tabs.
class ExamCellHome extends ConsumerStatefulWidget {
  const ExamCellHome({super.key});
  @override
  ConsumerState<ExamCellHome> createState() => _HomeState();
}

class _HomeState extends ConsumerState<ExamCellHome> {
  int _tab = 0;
  String _status = '';

  void _show(String status) => setState(() {
        _status = status;
        _tab = 1;
      });

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text(const ['Exam Cell', 'Submissions', 'Published Results', 'Notifications'][_tab]),
          actions: [
            PopupMenuButton<String>(
              onSelected: (v) {
                if (v == 'out') ref.read(sessionProvider.notifier).logout();
                if (v == 'profile') context.push('/exam/profile');
                if (v == 'password') context.push('/exam/change-password');
                if (v == 'past') Navigator.of(context).push(MaterialPageRoute(builder: (_) => pastRecords));
              },
              itemBuilder: (_) => const [
                PopupMenuItem(value: 'profile', child: Text('My profile')),
                PopupMenuItem(value: 'past', child: Text('Past records')),
                PopupMenuItem(value: 'password', child: Text('Change password')),
                PopupMenuItem(value: 'out', child: Text('Sign out')),
              ],
            ),
          ],
        ),
        body: switch (_tab) {
          0 => _Dashboard(_show),
          1 => _Submissions(_status, (s) => setState(() => _status = s)),
          2 => const _Results(),
          _ => const _Notices(),
        },
        bottomNavigationBar: NavigationBar(
          selectedIndex: _tab,
          onDestinationSelected: (i) => setState(() => _tab = i),
          destinations: const [
            NavigationDestination(icon: Icon(Icons.dashboard_outlined), label: 'Home'),
            NavigationDestination(icon: Icon(Icons.inbox_outlined), label: 'Submissions'),
            NavigationDestination(icon: Icon(Icons.verified_outlined), label: 'Results'),
            NavigationDestination(icon: Icon(Icons.campaign_outlined), label: 'Notices'),
          ],
        ),
      );
}

Widget _submissionCard(BuildContext context, WidgetRef ref, Row_ s) => Card(
      child: ListTile(
        title: Text(_subject(s), style: const TextStyle(fontWeight: FontWeight.w700)),
        subtitle: Text('${_class(s)}  •  Sem ${s['semester']}  •  ${_exams['${s['internal_number']}'] ?? ''}\n'
            '${(s['faculty'] as Map?)?['Name'] ?? ''}'),
        isThreeLine: true,
        trailing: StatusChip(_statuses['${s['status']}'] ?? '${s['status']}'),
        onTap: () async {
          await Navigator.of(context).push(MaterialPageRoute(builder: (_) => _Review(s['id'])));
          ref.invalidate(_submissions);
          ref.invalidate(_stats);
        },
      ),
    );

class _Dashboard extends ConsumerWidget {
  final void Function(String status) show;
  const _Dashboard(this.show);

  @override
  Widget build(BuildContext context, WidgetRef ref) => AsyncBody(
        value: ref.watch(_stats),
        onRefresh: () {
          ref.invalidate(_submissions);
          return ref.refresh(_stats.future);
        },
        builder: (s) {
          Widget tile(String label, String key, String status, IconData icon) => Expanded(
                child: InkWell(onTap: () => show(status), child: StatTile(label: label, value: '${s[key] ?? 0}', icon: icon)),
              );
          final recent = ref.watch(_submissions('')).value ?? const <Row_>[];
          return ListView(padding: const EdgeInsets.all(16), children: [
            SizedBox(
              height: 40 + MediaQuery.textScalerOf(context).scale(64),
              child: Row(children: [
                tile('Pending', 'pending', 'submitted', Icons.hourglass_empty),
                const SizedBox(width: 8),
                tile('Under review', 'underReview', 'under_review', Icons.rate_review_outlined),
              ]),
            ),
            const SizedBox(height: 8),
            SizedBox(
              height: 40 + MediaQuery.textScalerOf(context).scale(64),
              child: Row(children: [
                tile('Published', 'published', 'published', Icons.verified_outlined),
                const SizedBox(width: 8),
                tile('Returned', 'rejected', 'rejected', Icons.undo),
              ]),
            ),
            const SizedBox(height: 16),
            const Text('Recent submissions', style: TextStyle(fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            if (recent.isEmpty) const Text('None yet', style: TextStyle(color: AppColors.muted)),
            for (final r in recent.take(5)) _submissionCard(context, ref, r),
          ]);
        },
      );
}

class _Submissions extends ConsumerWidget {
  final String status;
  final void Function(String) onStatus;
  const _Submissions(this.status, this.onStatus);

  @override
  Widget build(BuildContext context, WidgetRef ref) => Column(children: [
        SizedBox(
          height: 52,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
            for (final e in _statuses.entries)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(label: Text(e.value), selected: status == e.key, onSelected: (_) => onStatus(e.key)),
              ),
          ]),
        ),
        Expanded(
          child: AsyncBody(
            value: ref.watch(_submissions(status)),
            onRefresh: () => ref.refresh(_submissions(status).future),
            builder: (rows) => rows.isEmpty
                ? const EmptyState(icon: Icons.inbox_outlined, title: 'No submissions')
                : ListView(padding: const EdgeInsets.all(12), children: [
                    for (final r in rows) _submissionCard(context, ref, r),
                  ]),
          ),
        ),
      ]);
}

/// One batch: check the marks, correct them, then publish or return it.
class _Review extends StatefulWidget {
  final dynamic id;
  const _Review(this.id);
  @override
  State<_Review> createState() => _ReviewState();
}

class _ReviewState extends State<_Review> {
  Row_? _batch;
  List<Row_> _marks = [];
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await Api.instance.data('/exam-cell/submissions/${widget.id}') as Map;
      if (!mounted) return;
      setState(() {
        _batch = Map<String, dynamic>.from(d['submission'] as Map);
        _marks = _rows(d['marks']);
        _error = null;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _act(Future<dynamic> Function() call, String done) async {
    setState(() => _busy = true);
    try {
      await call();
      await _load();
      if (mounted) showSnack(context, done);
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<bool> _confirm(String title, String message) async =>
      await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(title: Text(title), content: Text(message), actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Yes')),
        ]),
      ) ??
      false;

  Future<void> _return() async {
    final saved = await FormPage.open(
      context,
      FormPage(
        title: 'Return to faculty',
        fields: const [Field('reason', 'What needs correcting', kind: FieldKind.multiline, required: true)],
        onSave: (v, _) => Api.instance.post('/exam-cell/submissions/${widget.id}/reject', data: {'reason': v['reason']}),
      ),
    );
    if (saved) await _load();
  }

  Future<void> _edit(Row_ m) async {
    final saved = await FormPage.open(
      context,
      FormPage(
        title: '${m['name']}',
        initial: {for (final e in m.entries) e.key: _num(e.value)},
        fields: const [
          Field('internal100', 'Exam mark (out of 100)', required: true),
          Field('assignment1', 'Assignment 1'),
          Field('assignment2', 'Assignment 2'),
          Field('presentHours', 'Present hours'),
          Field('workingHours', 'Working hours'),
          Field('remarks', 'Remarks'),
        ],
        onSave: (v, _) async {
          final problem = markProblem(v);
          if (problem != null) throw ApiException(problem);
          await Api.instance.put('/exam-cell/marks/${m['markId']}', data: {...computeMarks(v), 'remarks': v['remarks']});
        },
      ),
    );
    if (saved) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final b = _batch;
    final status = '${b?['status']}';
    final open = status == 'submitted' || status == 'under_review';
    return Scaffold(
      appBar: AppBar(title: Text(b == null ? 'Submission' : _class(b))),
      body: _error != null
          ? EmptyState(icon: Icons.error_outline, title: _error!)
          : b == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(padding: const EdgeInsets.all(12), children: [
                  SectionCard(
                    title: _subject(b),
                    subtitle: '${_exams['${b['internal_number']}'] ?? ''}  •  Sem ${b['semester']}  •  ${b['academic_year']}\n'
                        '${(b['faculty'] as Map?)?['Name'] ?? ''}',
                    child: StatusChip(_statuses[status] ?? status),
                  ),
                  if (open)
                    Padding(
                      padding: const EdgeInsets.all(8),
                      child: Text(
                          _marks.any((m) => m['view'] != null)
                              ? 'Calculated from the staff entry. Return the batch to have a mark corrected.'
                              : 'Tap a student to correct their marks.',
                          style: const TextStyle(color: AppColors.muted, fontSize: 12)),
                    ),
                  for (final m in _marks)
                    Card(
                      child: ListTile(
                        title: Text('${m['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text(m['view'] is Map
                            ? '${m['regNo']}\n${viewText(m['view'] as Map)}  •  Hours ${m['presentHours']}/${m['workingHours']}'
                            : '${m['regNo']}\nExam ${_num(m['internal100'])}/100  •  Asg ${_num(m['assignmentTotal'])}/40  •  Att ${_num(m['attendancePercentage'])}'),
                        isThreeLine: true,
                        trailing: Text(m['view'] is Map && m['view']['total'] == null ? '' : '${_num(m['totalMarks'])}\n${m['status']}',
                            textAlign: TextAlign.right, style: const TextStyle(fontWeight: FontWeight.w800)),
                        // calculated sheets are corrected by returning the batch
                        onTap: open && m['view'] == null ? () => _edit(m) : null,
                      ),
                    ),
                ]),
      bottomNavigationBar: !open
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(8),
                child: Wrap(alignment: WrapAlignment.end, spacing: 8, children: [
                  TextButton(onPressed: _busy ? null : _return, child: const Text('Return', style: TextStyle(color: AppColors.danger))),
                  if (status == 'submitted')
                    OutlinedButton(
                      onPressed: _busy
                          ? null
                          : () => _act(() => Api.instance.put('/exam-cell/submissions/${widget.id}/verify'), 'Marked under review'),
                      child: const Text('Start review'),
                    ),
                  FilledButton(
                    style: FilledButton.styleFrom(minimumSize: const Size(100, 40)),
                    onPressed: _busy
                        ? null
                        : () async {
                            if (!await _confirm('Publish results?', 'Students and staff will see these marks.')) return;
                            await _act(() => Api.instance.post('/exam-cell/submissions/${widget.id}/publish'), 'Results published');
                          },
                    child: const Text('Publish'),
                  ),
                ]),
              ),
            ),
    );
  }
}

class _Results extends ConsumerStatefulWidget {
  const _Results();
  @override
  ConsumerState<_Results> createState() => _ResultsState();
}

class _ResultsState extends ConsumerState<_Results> {
  dynamic _classId;
  String _exam = '', _subjectId = '';
  Future<List<Row_>>? _load;

  void _fetch() => setState(() {
        _load = _classId == null
            ? null
            : Api.instance.data('/exam-cell/students/$_classId/results', query: {
                if (_exam.isNotEmpty) 'internalNumber': _exam,
                if (_subjectId.isNotEmpty) 'subjectId': _subjectId,
              }).then(_rows);
      });

  static List<Object?> _line(Row_ r) {
    final s = r['student'] as Map? ?? {}, sub = r['subject'] as Map? ?? {};
    final total = double.tryParse('${r['totalScore']}') ?? 0;
    final view = r['view'] as Map?;
    return [
      s['studentId'], '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim(), sub['code'] ?? sub['subject_code'],
      sub['name'] ?? sub['subject_name'], r['internalNumber'], view == null ? r['internalScore'] : '',
      view == null ? r['assessmentScore'] : '', view == null ? r['totalScore'] : view['total'],
      view != null && view['total'] == null ? '' : (total >= 50 ? 'PASS' : 'FAIL'),
      view == null ? '' : viewText(view),
    ];
  }

  Future<void> _export(List<Row_> rows) async {
    String cell(Object? v) {
      var t = '${v ?? ''}';
      if (t.startsWith(RegExp(r'[=+\-@]'))) t = "'$t"; // never a spreadsheet formula
      return '"${t.replaceAll('"', '""')}"';
    }

    const head = ['Reg No', 'Student Name', 'Subject Code', 'Subject', 'IA', 'Internal (60)', 'Assignment (40)', 'Total (100)', 'Result', 'Marks'];
    final file = File('${(await getTemporaryDirectory()).path}/results-ledger.csv');
    await file.writeAsString(withCollegeHeader([head, ...rows.map(_line)].map((r) => r.map(cell).join(',')).join('\r\n')));
    final r = await OpenFilex.open(file.path);
    if (r.type != ResultType.done && mounted) showSnack(context, 'No app on this phone can open spreadsheets', error: true);
  }

  @override
  Widget build(BuildContext context) {
    final published = ref.watch(_submissions('published'));
    return AsyncBody(
      value: published,
      onRefresh: () => ref.refresh(_submissions('published').future),
      builder: (batches) {
        final classes = {for (final b in batches) if (b['class'] != null) b['class']['id']: _class(b)};
        final subjects = {for (final b in batches) if (b['class']?['id'] == _classId) '${b['subject']?['id']}': _subject(b)};
        if (classes.isEmpty) return const EmptyState(icon: Icons.verified_outlined, title: 'Nothing published yet');
        return ListView(padding: const EdgeInsets.all(12), children: [
          DropdownButtonFormField<dynamic>(
            initialValue: _classId,
            decoration: const InputDecoration(labelText: 'Class'),
            items: [for (final c in classes.entries) DropdownMenuItem(value: c.key, child: Text(c.value))],
            onChanged: (v) {
              _classId = v;
              _subjectId = '';
              _fetch();
            },
          ),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            key: ValueKey(_classId),
            initialValue: _subjectId,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Subject'),
            items: [
              const DropdownMenuItem(value: '', child: Text('All subjects')),
              for (final s in subjects.entries) DropdownMenuItem(value: s.key, child: Text(s.value, overflow: TextOverflow.ellipsis)),
            ],
            onChanged: (v) {
              _subjectId = v ?? '';
              _fetch();
            },
          ),
          const SizedBox(height: 8),
          Wrap(spacing: 8, children: [
            for (final e in {'': 'All exams', ..._exams}.entries)
              ChoiceChip(
                label: Text(e.value),
                selected: _exam == e.key,
                onSelected: (_) {
                  _exam = e.key;
                  _fetch();
                },
              ),
          ]),
          if (_load != null)
            FutureBuilder<List<Row_>>(
              future: _load,
              builder: (_, s) {
                if (s.hasError) return Padding(padding: const EdgeInsets.all(24), child: Text('${s.error}'));
                if (s.connectionState != ConnectionState.done) {
                  return const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()));
                }
                final rows = s.data!;
                if (rows.isEmpty) return const Padding(padding: EdgeInsets.all(24), child: Text('No published marks'));
                return Column(children: [
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(onPressed: () => _export(rows), icon: const Icon(Icons.download, size: 18), label: const Text('Export ledger')),
                  ),
                  for (final r in rows.map(_line))
                    Card(
                      child: ListTile(
                        title: Text('${r[1]}'),
                        subtitle: Text('${r[0]}  •  ${r[2]}  •  ${_exams['${r[4]}'] ?? r[4]}${r[9] == '' ? '' : '\n${r[9]}'}'),
                        trailing: Text('${_num(r[7])}\n${r[8]}', textAlign: TextAlign.right, style: const TextStyle(fontWeight: FontWeight.w800)),
                      ),
                    ),
                ]);
              },
            ),
        ]);
      },
    );
  }
}

class _Notices extends ConsumerWidget {
  const _Notices();

  static const _types = {
    'General announcement': 'general',
    'Marks submission audit': 'marks_submitted',
    'Results published notice': 'result_published',
  };
  static const _audiences = {
    'Students and faculty': ['student', 'faculty'],
    'Students': ['student'],
    'Faculty': ['faculty'],
    'HODs': ['department-admin'],
    'Everyone': ['student', 'faculty', 'department-admin'],
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        floatingActionButton: FloatingActionButton.extended(
          icon: const Icon(Icons.send),
          label: const Text('New'),
          onPressed: () async {
            final sent = await FormPage.open(
              context,
              FormPage(
                title: 'New notification',
                fields: [
                  const Field('title', 'Title', required: true),
                  const Field('message', 'Message', kind: FieldKind.multiline, required: true),
                  Field('type', 'Type', kind: FieldKind.choice, options: _types.keys.toList(), required: true),
                  Field('to', 'Send to', kind: FieldKind.choice, options: _audiences.keys.toList(), required: true),
                ],
                onSave: (v, _) => Api.instance.post('/exam-cell/notifications', data: {
                  'title': v['title'],
                  'message': v['message'],
                  'type': _types[v['type']],
                  'targetRole': _audiences[v['to']],
                }),
              ),
            );
            if (sent) ref.invalidate(_notices);
          },
        ),
        body: AsyncBody(
          value: ref.watch(_notices),
          onRefresh: () => ref.refresh(_notices.future),
          builder: (rows) => rows.isEmpty
              ? const EmptyState(icon: Icons.campaign_outlined, title: 'No notifications sent')
              : ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 88), children: [
                  for (final n in rows)
                    Card(
                      child: ListTile(
                        title: Text('${n['title']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${n['message']}\n${DateFormat('d MMM yyyy').format(DateTime.tryParse('${n['createdAt'] ?? n['created_at']}')?.toLocal() ?? DateTime.now())}'),
                        isThreeLine: true,
                      ),
                    ),
                ]),
        ),
      );
}
