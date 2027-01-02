/// Faculty and HOD screens that mirror the website: student queries, assessments,
/// reports, course plan approvals, class in-charges, mentorship and subject allocation.
library;

import 'dart:io';

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

import '../../core/api.dart';
import '../../core/form_page.dart';
import '../../core/resource.dart' show openPdf, BulkButtons;
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'course_plan.dart' show openDepartmentPlan;

typedef Row_ = Map<String, dynamic>;
List<Row_> _rows(dynamic v) => [for (final e in (v as List? ?? [])) Map<String, dynamic>.from(e as Map)];

const _bold = TextStyle(fontWeight: FontWeight.w700);
const _pad = EdgeInsets.fromLTRB(12, 12, 12, 88);

/// "2026-2027"; the year turns over in June, as on the website.
String academicYear([DateTime? now]) {
  final n = now ?? DateTime.now();
  final start = n.month >= 6 ? n.year : n.year - 1;
  return '$start-${start + 1}';
}

/// Runs a server change and says what happened; true when it worked.
Future<bool> _send(BuildContext context, Future<dynamic> Function() call, String done) async {
  try {
    await call();
    if (context.mounted) showSnack(context, done);
    return true;
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
    return false;
  }
}

Future<bool> _confirm(BuildContext context, String title) async =>
    await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(title: Text(title), actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Yes')),
      ]),
    ) ??
    false;

/// A choice list for [FormPage]: label -> id, with repeats made unique.
Map<String, dynamic> _choices(Iterable<Row_> rows, String Function(Row_) label, [String idKey = 'id']) {
  final out = <String, dynamic>{};
  for (final r in rows) {
    var l = label(r);
    for (var i = 2; out.containsKey(l); i++) {
      l = '${label(r)} ($i)';
    }
    out[l] = r[idKey];
  }
  return out;
}

/// A list screen fed by one provider, with pull-to-refresh.
class _ListScreen extends ConsumerWidget {
  final String title, empty;
  final FutureProvider<List<Row_>> provider;
  final Widget Function(BuildContext, WidgetRef, Row_) item;
  final Widget? Function(BuildContext, WidgetRef)? fab;
  const _ListScreen({required this.title, required this.empty, required this.provider, required this.item, this.fab});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: Text(title)),
        floatingActionButton: fab?.call(context, ref),
        body: AsyncBody<List<Row_>>(
          value: ref.watch(provider),
          onRefresh: () async => ref.invalidate(provider),
          builder: (rows) => rows.isEmpty
              ? EmptyState(icon: Icons.inbox_outlined, title: empty)
              : ListView(padding: _pad, children: [for (final r in rows) item(context, ref, r)]),
        ),
      );
}

// ---------------- student queries ----------------

final _queries = FutureProvider.autoDispose<List<Row_>>((_) async => _rows(await Api.instance.data('/insights/queries')));

class QueriesPage extends StatelessWidget {
  const QueriesPage({super.key});

  @override
  Widget build(BuildContext context) => _ListScreen(
        title: 'Student Queries',
        empty: 'No questions from students',
        provider: _queries,
        item: (context, ref, q) => Card(
          child: ListTile(
            title: Text('${q['subject']}', style: _bold),
            subtitle: Text('${q['student']}  ${q['rollNo']}  •  ${q['date']}\n${q['message']}'
                '${q['reply'] != null ? '\n\nYour reply: ${q['reply']}' : ''}'),
            trailing: StatusChip('${q['status']}'),
            onTap: () async {
              final sent = await FormPage.open(
                context,
                FormPage(
                  title: 'Reply to ${q['student']}',
                  initial: {'reply': q['reply'] ?? ''},
                  fields: const [Field('reply', 'Your reply', kind: FieldKind.multiline, required: true)],
                  onSave: (v, _) => Api.instance.put('/insights/queries/${q['id']}/reply', data: v),
                ),
              );
              if (sent) ref.invalidate(_queries);
            },
          ),
        ),
      );
}

// ---------------- assessments ----------------

final _assessments = FutureProvider.autoDispose<Row_>(
    (_) async => Map<String, dynamic>.from(await Api.instance.data('/insights/assessments') as Map));
final _people = FutureProvider.autoDispose<Row_>(
    (_) async => Map<String, dynamic>.from(await Api.instance.data('/insights/department-people') as Map));

class AssessmentsPage extends ConsumerWidget {
  const AssessmentsPage({super.key});

  Future<void> _download(BuildContext context, Row_ p) async {
    try {
      final r = await Api.instance.dio.get<List<int>>('/insights/assessments/papers/${p['id']}/file',
          options: Options(responseType: ResponseType.bytes));
      final name = '${p['code']}'.replaceAll(RegExp(r'[^\w-]'), '_');
      final file = File('${(await getTemporaryDirectory()).path}/$name-question-paper.pdf');
      await file.writeAsBytes(r.data!);
      await OpenFilex.open(file.path);
    } catch (_) {
      if (context.mounted) showSnack(context, 'Could not open the paper', error: true);
    }
  }

  Future<void> _upload(BuildContext context, WidgetRef ref, Row_ p) async {
    final picked = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: ['pdf']);
    if (picked.isEmpty || !context.mounted) return;
    final f = picked.first;
    final ok = await _send(
      context,
      () async => Api.instance.postForm('/insights/assessments/papers/${p['id']}/file',
          FormData.fromMap({'file': await MultipartFile.fromFile(f.path!, filename: f.name)})),
      'Paper sent to your HOD',
    );
    if (ok) ref.invalidate(_assessments);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final hod = ref.watch(sessionProvider).user!.isHod;
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(title: const Text('Assessments'), bottom: const TabBar(tabs: [Tab(text: 'Invigilation'), Tab(text: 'Question papers')])),
        floatingActionButton: !hod
            ? null
            : FloatingActionButton.extended(
                icon: const Icon(Icons.add),
                label: const Text('Ask for a paper'),
                onPressed: () async {
                  final Row_ people;
                  try {
                    people = await ref.read(_people.future);
                  } catch (e) {
                    if (context.mounted) showSnack(context, '$e', error: true);
                    return;
                  }
                  if (!context.mounted) return;
                  final staff = _choices(_rows(people['faculty']), (r) => '${r['name']}');
                  final saved = await FormPage.open(
                    context,
                    FormPage(
                      title: 'Ask for a question paper',
                      fields: [
                        const Field('subject', 'Subject', required: true),
                        const Field('code', 'Subject code', required: true),
                        const Field('semester', 'Semester', required: true),
                        Field('who', 'Faculty', kind: FieldKind.choice, options: staff.keys.toList(), required: true),
                      ],
                      onSave: (v, _) => Api.instance.post('/insights/assessments/papers', data: {...v, 'facultyId': staff[v['who']]}),
                    ),
                  );
                  if (saved) ref.invalidate(_assessments);
                },
              ),
        body: AsyncBody<Row_>(
          value: ref.watch(_assessments),
          onRefresh: () async => ref.invalidate(_assessments),
          builder: (d) {
            final duties = _rows(d['duties']), papers = _rows(d['papers']);
            return TabBarView(children: [
              duties.isEmpty
                  ? const EmptyState(icon: Icons.event_seat_outlined, title: 'No invigilation duties')
                  : ListView(padding: _pad, children: [
                      for (final x in duties)
                        Card(
                          child: ListTile(
                            title: Text('${x['exam']}', style: _bold),
                            subtitle: Text('${x['date']}  •  ${x['time']}  •  Hall ${x['hall']}\n${x['department'] ?? ''}'),
                          ),
                        ),
                    ]),
              papers.isEmpty
                  ? const EmptyState(icon: Icons.description_outlined, title: 'No question papers')
                  : ListView(padding: _pad, children: [
                      for (final p in papers)
                        SectionCard(
                          title: '${p['code']}  ${p['subject']}',
                          subtitle: 'Sem ${p['semester']}  •  ${p['faculty']}',
                          child: Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                            StatusChip('${p['status']}'),
                            if (p['status'] != 'pending') TextButton(onPressed: () => _download(context, p), child: const Text('Open')),
                            if (p['mine'] == true && p['status'] != 'approved')
                              TextButton(onPressed: () => _upload(context, ref, p), child: const Text('Upload PDF')),
                            if (hod && p['status'] == 'uploaded')
                              for (final a in const {'approve': 'Approve', 'return': 'Send back'}.entries)
                                TextButton(
                                  onPressed: () async {
                                    if (!await _confirm(context, '${a.value} this paper?') || !context.mounted) return;
                                    final ok = await _send(context,
                                        () => Api.instance.put('/insights/assessments/papers/${p['id']}', data: {'action': a.key}), 'Done');
                                    if (ok) ref.invalidate(_assessments);
                                  },
                                  child: Text(a.value),
                                ),
                          ]),
                        ),
                    ]),
            ]);
          },
        ),
      ),
    );
  }
}

// ---------------- reports ----------------

final _reports = FutureProvider.autoDispose.family<Row_, String>((_, month) async => Map<String, dynamic>.from(
    await Api.instance.data('/insights/reports', query: month.isEmpty ? null : {'month': month}) as Map));

class ReportsPage extends ConsumerStatefulWidget {
  const ReportsPage({super.key});
  @override
  ConsumerState<ReportsPage> createState() => _ReportsState();
}

class _ReportsState extends ConsumerState<ReportsPage> {
  String _month = '';

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Reports'), actions: [
          IconButton(
              tooltip: 'Download PDF',
              icon: const Icon(Icons.picture_as_pdf_outlined),
              onPressed: () {
                final d = ref.read(_reports(_month)).value;
                if (d != null) openPdf(context, 'Monthly Consolidated Report', {...d}..remove('months'));
              }),
        ]),
        body: AsyncBody<Row_>(
          value: ref.watch(_reports(_month)),
          onRefresh: () async => ref.invalidate(_reports(_month)),
          builder: (d) {
            final s = d['summary'] as Map? ?? {};
            Widget table(String title, List<Row_> rows, String Function(Row_) left, String Function(Row_) right) => SectionCard(
                  title: title,
                  child: rows.isEmpty
                      ? const Text('No records', style: TextStyle(color: AppColors.muted))
                      : Column(children: [
                          for (final r in rows)
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 4),
                              child: Row(children: [
                                Expanded(child: Text(left(r))),
                                const SizedBox(width: 8),
                                Text(right(r), style: _bold),
                              ]),
                            ),
                        ]),
                );
            return ListView(padding: _pad, children: [
              DropdownButtonFormField<String>(
                initialValue: _month,
                decoration: const InputDecoration(labelText: 'Attendance month'),
                items: [
                  const DropdownMenuItem(value: '', child: Text('Whole semester')),
                  for (final m in (d['months'] as List? ?? [])) DropdownMenuItem(value: '$m', child: Text(DateFormat('MMMM yyyy').format(DateTime.parse('$m-01')))),
                ],
                onChanged: (v) => setState(() => _month = v ?? ''),
              ),
              const SizedBox(height: 8),
              table('Summary', [
                for (final e in const {
                  'students': 'Students',
                  'classes': 'Classes',
                  'avgAttendance': 'Average attendance %',
                  'classesConducted': 'Periods conducted',
                  'syllabusCoverage': 'Syllabus covered %',
                  'avgScore': 'Average internal score',
                  'passRate': 'Pass rate %',
                  'shortageCount': 'Students short of attendance',
                }.entries)
                  {'name': e.value, 'value': s[e.key] ?? 0},
              ], (r) => '${r['name']}', (r) => '${r['value']}'),
              table('Attendance by class', _rows(d['attendance']), (r) => '${r['name']}', (r) => '${r['attendance']}%'),
              table('Internal marks average', _rows(d['performance']), (r) => '${r['name']}', (r) => '${r['avg']}'),
              table('Attendance shortage', _rows(d['shortage']), (r) => '${r['name']} (${r['rollNo']})\n${r['className']}  •  needs ${r['shortage']} more',
                  (r) => '${r['attendance']}%'),
              table('Departments', _rows(d['departments']), (r) => '${r['dept']}  •  ${r['students']} students, ${r['faculty']} faculty',
                  (r) => '${r['attendance']}%'),
            ]);
          },
        ),
      );
}

// ---------------- course plan approvals (HOD) ----------------

const _plansPath = '/department-admin/academics/course-plans';
final _pendingPlans = FutureProvider.autoDispose<List<Row_>>((_) async => _rows(await Api.instance.data('$_plansPath/pending')));

class PlanApprovalsPage extends StatelessWidget {
  const PlanApprovalsPage({super.key});

  @override
  Widget build(BuildContext context) => _ListScreen(
        title: 'Course Plan Approvals',
        empty: 'Nothing waiting for approval',
        provider: _pendingPlans,
        item: (context, ref, b) {
          Future<void> done() async => ref.invalidate(_pendingPlans);
          final sub = b['subject'] as Map? ?? {};
          return Card(
            child: ExpansionTile(
              title: Text('${sub['subject_code']}  ${sub['subject_name']}', style: _bold),
              subtitle: Text('${(b['faculty'] as Map?)?['Name'] ?? ''}  •  ${(b['class'] as Map?)?['name'] ?? ''}  •  ${b['topics_count']} topics'),
              children: [
                for (final t in _rows(b['topics']))
                  ListTile(
                    dense: true,
                    title: Text('${t['sno'] ?? ''}. ${t['topic']}'),
                    subtitle: Text('${t['unit_label'] ?? ''}  •  ${t['co_number'] ?? ''}  •  ${t['periods_required'] ?? ''} periods'),
                  ),
                Padding(
                  padding: const EdgeInsets.all(8),
                  child: Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                    if (b['assignment_id'] != null)
                      TextButton(onPressed: () => openDepartmentPlan(context, b['assignment_id'] as Object), child: const Text('View course plan')),
                    TextButton(
                      onPressed: () async {
                        final saved = await FormPage.open(
                          context,
                          FormPage(
                            title: 'Reject course plan',
                            fields: const [Field('remarks', 'What needs changing', kind: FieldKind.multiline, required: true)],
                            onSave: (v, _) => Api.instance.post('$_plansPath/batch/${b['batch_id']}/reject', data: v),
                          ),
                        );
                        if (saved) await done();
                      },
                      child: const Text('Reject', style: TextStyle(color: AppColors.danger)),
                    ),
                    TextButton(
                      onPressed: () async {
                        if (!await _confirm(context, 'Approve this course plan?') || !context.mounted) return;
                        final ok = await _send(context, () => Api.instance.post('$_plansPath/batch/${b['batch_id']}/approve', data: {}), 'Approved');
                        if (ok) await done();
                      },
                      child: const Text('Approve'),
                    ),
                  ]),
                ),
              ],
            ),
          );
        },
      );
}

// ---------------- class in-charge (HOD) ----------------

const _inchargePath = '/department-admin/class-incharges';
final _incharges = FutureProvider.autoDispose<List<Row_>>((ref) async {
  final people = await ref.watch(_people.future);
  final now = _rows(await Api.instance.data(_inchargePath, query: {'academic_year': academicYear()}));
  return [
    for (final c in _rows(people['classes']))
      {...c, 'incharge': now.where((i) => i['class_id'] == c['id']).firstOrNull, 'staff': people['faculty']},
  ];
});

class ClassInchargeManagePage extends StatelessWidget {
  const ClassInchargeManagePage({super.key});

  @override
  Widget build(BuildContext context) => _ListScreen(
        title: 'Class In-charge ${academicYear()}',
        empty: 'No classes in your department',
        provider: _incharges,
        item: (context, ref, c) {
          final now = c['incharge'] as Map?;
          return Card(
            child: ListTile(
              title: Text('${c['name']}', style: _bold),
              subtitle: Text(now == null ? 'Not assigned' : '${(now['faculty'] as Map?)?['Name'] ?? ''}'),
              trailing: now == null
                  ? const Icon(Icons.add)
                  : IconButton(
                      tooltip: 'Remove in-charge',
                      icon: const Icon(Icons.person_remove_outlined, color: AppColors.danger),
                      onPressed: () async {
                        if (!await _confirm(context, 'Remove the in-charge of ${c['name']}?') || !context.mounted) return;
                        final ok = await _send(context, () => Api.instance.delete('$_inchargePath/${now['id']}'), 'Removed');
                        if (ok) ref.invalidate(_incharges);
                      },
                    ),
              onTap: () async {
                final staff = _choices(_rows(c['staff']), (r) => '${r['name']}');
                final saved = await FormPage.open(
                  context,
                  FormPage(
                    title: '${c['name']}',
                    fields: [Field('who', 'Class in-charge', kind: FieldKind.choice, options: staff.keys.toList(), required: true)],
                    onSave: (v, _) => Api.instance
                        .post(_inchargePath, data: {'class_id': c['id'], 'faculty_id': staff[v['who']], 'academic_year': academicYear()}),
                  ),
                );
                if (saved) ref.invalidate(_incharges);
              },
            ),
          );
        },
      );
}

// ---------------- mentorship allocation (HOD) ----------------

const _mentorPath = '/department-admin/mentorship';
final _mentorship = FutureProvider.autoDispose<Row_>((_) async {
  final year = (await Api.instance.data('$_mentorPath/academic-years') as Map)['current'];
  final q = {'academic_year': year};
  return {
    'year': year,
    'mentors': await Api.instance.data('$_mentorPath/mentors', query: q),
    'students': await Api.instance.data('$_mentorPath/students', query: q),
  };
});

String _student(Row_ s) => '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim();

class MentorAllocationPage extends ConsumerWidget {
  const MentorAllocationPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: const Text('Mentorship Allocation')),
        body: AsyncBody<Row_>(
          value: ref.watch(_mentorship),
          onRefresh: () async => ref.invalidate(_mentorship),
          builder: (d) {
            final students = _rows(d['students']);
            final free = students.where((s) => s['mentor_id'] == null).length;
            return ListView(padding: _pad, children: [
              Padding(padding: const EdgeInsets.all(8), child: Text('${d['year']}  •  $free of ${students.length} students have no mentor')),
              BulkButtons('mentorship', onDone: () => ref.invalidate(_mentorship)),
              for (final m in _rows(d['mentors']))
                Card(
                  child: ListTile(
                    title: Text('${m['Name']}', style: _bold),
                    subtitle: Text('${m['designation'] ?? ''}'),
                    trailing: Text('${m['mentee_count']} mentees'),
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => _Mentor(m['faculty_id'], '${m['Name']}'))),
                  ),
                ),
            ]);
          },
        ),
      );
}

class _Mentor extends ConsumerStatefulWidget {
  final dynamic id;
  final String name;
  const _Mentor(this.id, this.name);
  @override
  ConsumerState<_Mentor> createState() => _MentorState();
}

class _MentorState extends ConsumerState<_Mentor> {
  bool _adding = false;
  String _find = '';
  final _picked = <dynamic>{};

  Future<void> _change(Future<dynamic> Function() call, String done) async {
    if (await _send(context, call, done)) {
      ref.invalidate(_mentorship);
      if (mounted) {
        setState(() {
          _adding = false;
          _picked.clear();
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(_adding ? 'Add students' : widget.name)),
        floatingActionButton: FloatingActionButton.extended(
          icon: Icon(_adding ? Icons.check : Icons.person_add_alt),
          label: Text(_adding ? 'Assign ${_picked.length}' : 'Add students'),
          onPressed: () {
            if (!_adding) {
              setState(() => _adding = true);
            } else if (_picked.isEmpty) {
              setState(() => _adding = false);
            } else {
              final year = ref.read(_mentorship).value?['year'];
              _change(() => Api.instance.post('$_mentorPath/assign', data: {'faculty_id': widget.id, 'student_ids': _picked.toList(), 'academic_year': year}),
                  'Assigned');
            }
          },
        ),
        body: AsyncBody<Row_>(
          value: ref.watch(_mentorship),
          onRefresh: () async => ref.invalidate(_mentorship),
          builder: (d) {
            final rows = _rows(d['students'])
                .where((s) => _adding ? s['mentor_id'] == null : s['mentor_id'] == widget.id)
                .where((s) => '${_student(s)} ${s['rollNumber']}'.toLowerCase().contains(_find))
                .toList();
            return ListView(padding: _pad, children: [
              TextField(
                decoration: const InputDecoration(labelText: 'Search name or roll number', prefixIcon: Icon(Icons.search)),
                onChanged: (v) => setState(() => _find = v.toLowerCase()),
              ),
              if (rows.isEmpty) Padding(padding: const EdgeInsets.all(24), child: Text(_adding ? 'No students without a mentor' : 'No mentees yet')),
              for (final s in rows)
                _adding
                    ? CheckboxListTile(
                        title: Text(_student(s)),
                        subtitle: Text('${s['rollNumber'] ?? ''}  •  Sem ${s['semester'] ?? ''}'),
                        value: _picked.contains(s['id']),
                        onChanged: (v) => setState(() => v! ? _picked.add(s['id']) : _picked.remove(s['id'])),
                      )
                    : ListTile(
                        title: Text(_student(s)),
                        subtitle: Text('${s['rollNumber'] ?? ''}  •  Sem ${s['semester'] ?? ''}'),
                        trailing: IconButton(
                          tooltip: 'Remove from mentor',
                          icon: const Icon(Icons.person_remove_outlined, color: AppColors.danger),
                          onPressed: () async {
                            if (!await _confirm(context, 'Remove ${_student(s)} from this mentor?')) return;
                            await _change(
                                () => Api.instance.delete('$_mentorPath/unassign', data: {'student_ids': [s['id']], 'academic_year': d['year']}), 'Removed');
                          },
                        ),
                      ),
            ]);
          },
        ),
      );
}

// ---------------- subject allocation (HOD) ----------------

const _allocPath = '/department-admin/faculty-allocations';
final _allocations = FutureProvider.autoDispose<List<Row_>>(
    (_) async => _rows(await Api.instance.data(_allocPath, query: {'academic_year': academicYear()})));

class SubjectAllocationPage extends StatelessWidget {
  const SubjectAllocationPage({super.key});

  Future<void> _add(BuildContext context, WidgetRef ref) async {
    final List<Row_> subjects, staff, classes;
    try {
      subjects = _rows(await Api.instance.data('$_allocPath/subjects'));
      staff = _rows(await Api.instance.data('$_allocPath/faculty', query: {'all': 'true'}));
      classes = _rows(await Api.instance.data('$_allocPath/classes'));
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
      return;
    }
    if (!context.mounted) return;
    final bySubject = _choices(subjects, (r) => '${r['code']}  ${r['name']}');
    final byStaff = _choices(staff, (r) => '${r['Name']}  ${(r['department'] as Map?)?['short_name'] ?? ''}', 'faculty_id');
    final byClass = _choices(classes, (r) => '${r['name']}');
    final saved = await FormPage.open(
      context,
      FormPage(
        title: 'Allocate a subject',
        initial: const {'periods': '3', 'hours': '45'},
        fields: [
          Field('subject', 'Subject', kind: FieldKind.choice, options: bySubject.keys.toList(), required: true),
          const Field('sem', 'Semester', kind: FieldKind.choice, options: ['1', '2', '3', '4', '5', '6', '7', '8'], required: true),
          Field('class', 'Class', kind: FieldKind.choice, options: byClass.keys.toList(), required: true),
          Field('staff', 'Faculty', kind: FieldKind.choice, options: byStaff.keys.toList(), required: true),
          const Field('periods', 'Periods a week'),
          const Field('hours', 'Total hours'),
          const Field('regulation', 'Regulation', kind: FieldKind.choice, options: ['2021', '2025'], required: true),
        ],
        onSave: (v, _) async {
          final subject = subjects.firstWhere((s) => s['id'] == bySubject[v['subject']]);
          final semester = int.parse(v['sem']!);
          await Api.instance.post(_allocPath, data: {
            'faculty_id': byStaff[v['staff']],
            'subject_id': subject['id'],
            'class_id': byClass[v['class']],
            'academic_year': academicYear(),
            'semester': semester,
            'year': ((semester + 1) ~/ 2).clamp(1, 4),
            'total_hours': int.tryParse(v['hours']!) ?? 45,
            'no_of_periods': int.tryParse(v['periods']!) ?? 3,
            'regulation': v['regulation'],
            if ('${subject['batch'] ?? ''}'.isNotEmpty) 'batch': subject['batch'],
          });
        },
      ),
    );
    if (saved) ref.invalidate(_allocations);
  }

  @override
  Widget build(BuildContext context) => _ListScreen(
        title: 'Subject Allocation ${academicYear()}',
        empty: 'No subjects allocated this year',
        provider: _allocations,
        fab: (context, ref) => FloatingActionButton.extended(icon: const Icon(Icons.add), label: const Text('Allocate'), onPressed: () => _add(context, ref)),
        item: (context, ref, a) {
          final s = a['subject'] as Map? ?? {};
          return Card(
            child: ListTile(
              onTap: () async {
                final List<Row_> classes;
                try {
                  classes = _rows(await Api.instance.data('$_allocPath/classes'));
                } on ApiException catch (e) {
                  if (context.mounted) showSnack(context, e.message, error: true);
                  return;
                }
                if (!context.mounted) return;
                final byClass = _choices(classes, (r) => '${r['name']}');
                final saved = await FormPage.open(
                  context,
                  FormPage(
                    title: '${s['name'] ?? 'Allocation'}',
                    initial: {'class': (a['class'] as Map?)?['name'] ?? '', 'periods': a['no_of_periods'] ?? '', 'hours': a['total_hours'] ?? '', 'regulation': a['regulation'] ?? '2021'},
                    fields: [
                      Field('class', 'Class', kind: FieldKind.choice, options: byClass.keys.toList()),
                      const Field('periods', 'Periods a week'),
                      const Field('hours', 'Total hours'),
                      const Field('regulation', 'Regulation', kind: FieldKind.choice, options: ['2021', '2025']),
                      const Field('status', 'Status', kind: FieldKind.choice, options: ['active', 'inactive']),
                    ],
                    onSave: (v, _) => Api.instance.put('$_allocPath/${a['id']}', data: {
                      if (byClass[v['class']] != null) 'class_id': byClass[v['class']],
                      if (int.tryParse(v['periods']!) != null) 'no_of_periods': int.parse(v['periods']!),
                      if (int.tryParse(v['hours']!) != null) 'total_hours': int.parse(v['hours']!),
                      if (v['status']!.isNotEmpty) 'status': v['status'],
                      if (v['regulation']!.isNotEmpty) 'regulation': v['regulation'],
                    }),
                  ),
                );
                if (saved) ref.invalidate(_allocations);
              },
              title: Text('${s['code'] ?? ''}  ${s['name'] ?? ''}', style: _bold),
              subtitle: Text('${(a['class'] as Map?)?['name'] ?? ''}  •  Sem ${a['semester']}  •  R${a['regulation'] ?? '2021'}\n${(a['faculty'] as Map?)?['Name'] ?? 'No faculty'}'),
              isThreeLine: true,
              trailing: IconButton(
                tooltip: 'Remove allocation',
                icon: const Icon(Icons.delete_outline, color: AppColors.danger),
                onPressed: () async {
                  if (!await _confirm(context, 'Remove this allocation?') || !context.mounted) return;
                  final ok = await _send(context, () => Api.instance.delete('$_allocPath/${a['id']}'), 'Removed');
                  if (ok) ref.invalidate(_allocations);
                },
              ),
            ),
          );
        },
      );
}
