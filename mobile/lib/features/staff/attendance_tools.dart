/// The extra tabs of the website's Attendance page: hand an hour to a colleague,
/// coaching classes of internal exams, and lab batches.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/form_page.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

typedef Json = Map<String, dynamic>;
List<Json> _rows(dynamic v) => [for (final e in (v as List? ?? [])) Map<String, dynamic>.from(e as Map)];

const _reasons = ['Leave', 'On Duty', 'Work'];

Future<bool> _try(BuildContext context, Future<dynamic> Function() call, String done) async {
  try {
    await call();
    if (context.mounted) showSnack(context, done);
    return true;
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
    return false;
  }
}

/// "Give my hour to a colleague": the timetable changes as soon as they accept.
Future<void> askHourCover(BuildContext context) async {
  final date = await showDatePicker(
      context: context, initialDate: DateTime.now(), firstDate: DateTime.now(), lastDate: DateTime.now().add(const Duration(days: 90)));
  if (date == null || !context.mounted) return;
  final day = DateFormat('yyyy-MM-dd').format(date);
  final Map data;
  try {
    data = await Api.instance.data('/hour-alterations/my-slots/$day') as Map;
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
    return;
  }
  if (!context.mounted) return;
  final slots = {for (final s in _rows(data['slots'])) 'P${s['periodLabel']}: ${s['subjectCode']} (${s['className']})': s};
  if (slots.isEmpty) return showSnack(context, 'You have no hours on $day', error: true);
  // the hour first: who can take it depends on its class
  final hour = await showDialog<String>(
    context: context,
    builder: (c) => SimpleDialog(title: const Text('Which hour?'), children: [
      for (final k in slots.keys) SimpleDialogOption(onPressed: () => Navigator.pop(c, k), child: Text(k)),
    ]),
  );
  if (hour == null || !context.mounted) return;
  final staff = {
    for (final f in _rows(data['substitutes']))
      if (f['own'] == true || (f['classes'] as List).contains(slots[hour]!['classId'])) '${f['Name']}': f['faculty_id'],
  };
  await FormPage.open(
    context,
    FormPage(
      title: 'Hour cover for $day, $hour',
      initial: const {'type': 'Leave'},
      fields: [
        Field('who', 'Colleague', kind: FieldKind.choice, options: staff.keys.toList(), required: true),
        const Field('type', 'Reason type', kind: FieldKind.choice, options: _reasons, required: true),
        const Field('reason', 'Reason', kind: FieldKind.multiline, required: true),
      ],
      onSave: (v, _) {
        final s = slots[hour]!;
        return Api.instance.post('/hour-alterations', data: {
          'classId': s['classId'],
          'masterId': s['masterId'],
          'subjectId': s['subjectId'],
          'periodSlotId': s['periodSlotId'],
          'alterationDate': day,
          'substituteFacultyId': staff[v['who']],
          'reason': v['reason'],
          'reasonType': v['type'],
        });
      },
    ),
  );
}

// ---------------- coaching classes ----------------

final _coaching = FutureProvider.autoDispose<Json>((_) async {
  final now = DateTime.now();
  String d(DateTime t) => DateFormat('yyyy-MM-dd').format(t);
  return Map<String, dynamic>.from(await Api.instance.data('/attendance/workload',
      query: {'from': d(now.subtract(const Duration(days: 30))), 'to': d(now.add(const Duration(days: 60)))}) as Map);
});

class CoachingPage extends ConsumerWidget {
  const CoachingPage({super.key});

  Future<void> _change(BuildContext context, WidgetRef ref, dynamic id, Json body) async {
    if (await _try(context, () => Api.instance.patch('/attendance/internal-exams/coaching/$id', data: body), 'Coaching class updated')) {
      ref.invalidate(_coaching);
    }
  }

  Future<void> _handOver(BuildContext context, WidgetRef ref, Json row, List<Json> colleagues, bool hod) async {
    final staff = {for (final f in colleagues) if (f['facultyId'] != row['facultyId']) '${f['name']}': f['facultyId']};
    final saved = await FormPage.open(
      context,
      FormPage(
        title: 'Hand over coaching class',
        initial: const {'type': 'Leave'},
        fields: [
          Field('who', 'Staff member', kind: FieldKind.choice, options: staff.keys.toList(), required: true),
          const Field('type', 'Reason type', kind: FieldKind.choice, options: _reasons),
          Field('reason', 'Reason', required: !hod),
        ],
        onSave: (v, _) => Api.instance.patch('/attendance/internal-exams/coaching/${row['id']}',
            data: {'facultyId': staff[v['who']], 'reasonType': v['type'], 'reason': v['reason']}),
      ),
    );
    if (saved) ref.invalidate(_coaching);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: const Text('Coaching Classes')),
        body: AsyncBody<Json>(
          value: ref.watch(_coaching),
          onRefresh: () async => ref.invalidate(_coaching),
          builder: (d) {
            final rows = _rows(d['coaching']);
            final hod = d['isHod'] == true;
            if (rows.isEmpty) return const EmptyState(icon: Icons.school_outlined, title: 'No coaching classes in these weeks');
            return ListView(padding: const EdgeInsets.all(12), children: [
              for (final c in rows)
                Card(
                  child: ListTile(
                    title: Text('${c['date']}  •  Hour ${c['hour']}  •  ${c['className']}'),
                    subtitle: Text([
                      '${c['subjectCode']}',
                      c['cancelled'] == true ? 'Cancelled' : '${c['facultyName'] ?? 'Needs a staff member'}',
                      '${c['note'] ?? c['handoverReason'] ?? ''}',
                    ].where((x) => x.isNotEmpty).join('  •  ')),
                    trailing: c['canChange'] != true ? null : PopupMenuButton<String>(
                      onSelected: (v) => v == 'give'
                          ? _handOver(context, ref, c, _rows(d['colleagues']), hod)
                          : _change(context, ref, c['id'], {'cancelled': c['cancelled'] != true}),
                      itemBuilder: (_) => [
                        const PopupMenuItem(value: 'give', child: Text('Hand over')),
                        if (hod) PopupMenuItem(value: 'cancel', child: Text(c['cancelled'] == true ? 'Restore' : 'Cancel class')),
                      ],
                    ),
                  ),
                ),
            ]);
          },
        ),
      );
}

// ---------------- lab batches (HOD) ----------------

class LabBatchesPage extends StatefulWidget {
  const LabBatchesPage({super.key});
  @override
  State<LabBatchesPage> createState() => _LabBatchesState();
}

class _LabBatchesState extends State<LabBatchesPage> {
  List<Json> _classes = [], _students = [];
  int? _class;
  bool _busy = true;

  @override
  void initState() {
    super.initState();
    _run(() async => _classes = _rows(await Api.instance.data('/department-admin/faculty-allocations/classes')));
  }

  Future<void> _run(Future<void> Function() job) async {
    if (mounted) setState(() => _busy = true);
    try {
      await job();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _load(int id) => _run(() async {
        _class = id;
        _students = _rows(await Api.instance.data('/attendance/lab-batches/$id'));
      });

  Future<void> _save(Json body, String done) => _run(() async {
        final r = await Api.instance.put('/attendance/lab-batches', data: {'classId': _class, ...body});
        _students = _rows((r as Map)['data']);
        if (mounted) showSnack(context, done);
      });

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Lab Batches'), actions: [
          if (_class != null)
            TextButton(onPressed: _busy ? null : () => _save({'autoSplit': true}, 'Split into batch A and B'), child: const Text('Auto split')),
        ]),
        bottomNavigationBar: _students.isEmpty
            ? null
            : SafeArea(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: FilledButton(
                    onPressed: _busy
                        ? null
                        : () => _save({
                              'allocations': [for (final s in _students) {'studentId': s['id'], 'lab_group': s['lab_group']}]
                            }, 'Batches saved'),
                    child: const Text('Save batches'),
                  ),
                ),
              ),
        body: ListView(padding: const EdgeInsets.all(12), children: [
          DropdownButtonFormField<int>(
            initialValue: _class,
            decoration: const InputDecoration(labelText: 'Class'),
            items: [for (final c in _classes) DropdownMenuItem(value: c['id'] as int, child: Text('${c['name']}'))],
            onChanged: (v) => _load(v!),
          ),
          const SizedBox(height: 8),
          if (_busy) const LinearProgressIndicator(),
          if (_students.isNotEmpty)
            Text([for (final g in ['A', 'B', 'C', 'D']) '$g: ${_students.where((s) => s['lab_group'] == g).length}'].join('   '),
                style: const TextStyle(color: AppColors.muted)),
          for (final s in _students)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('${s['firstName'] ?? s['name'] ?? ''} ${s['lastName'] ?? ''}'.trim()),
              subtitle: Text('${s['rollNumber'] ?? s['registerNumber'] ?? ''}'),
              trailing: DropdownButton<String>(
                value: '${s['lab_group'] ?? '-'}',
                items: [for (final g in ['-', 'A', 'B', 'C', 'D']) DropdownMenuItem(value: g, child: Text(g))],
                onChanged: (v) => setState(() => s['lab_group'] = v == '-' ? null : v),
              ),
            ),
        ]),
      );
}
