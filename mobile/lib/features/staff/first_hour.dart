/// The website's first-hour attendance: deadline and HOD permission, pending hours,
/// internal-exam-day marking and the HOD's internal exam editor.
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/form_page.dart';
import '../../core/resource.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart' show EmptyState, showSnack;

String _today() => DateFormat('yyyy-MM-dd').format(DateTime.now());

Json _hourQuery(Json h) => {'classId': h['classId'], 'subjectId': h['subjectId'], 'periodSlotId': h['periodSlotId']};

const _statuses = {
  'present': 'Present',
  'absent': 'Absent',
  'late': 'Late',
  'od': 'OD',
  'medical_leave': 'Medical leave',
  'duty_leave': 'Duty leave',
};

/// The same wording as the website's notice above an hour.
String firstHourText(Json i) {
  if (i['away'] == true) return 'You are on leave or marked absent for this day, so you cannot mark attendance.';
  final hour = i['hour'], deadline = i['deadline'], grace = i['graceEnd'];
  if (i['state'] == 'open') return 'Hour $hour: enter or change this attendance before $deadline.';
  if (i['state'] == 'closed') return 'Hour $hour attendance closed at $grace. Ask your HOD to enter or correct it.';
  if (i['permission'] == 'approved') return 'Your HOD allowed it: submit before $grace.';
  if (i['permission'] == 'pending') return "Waiting for your HOD's permission. It must be given and used before $grace.";
  final rejected = i['permission'] == 'rejected' ? ' Your HOD rejected the request.' : '';
  return "The $deadline deadline has passed.$rejected You need your HOD's permission (until $grace).";
}

/// Shown to faculty above an hour; re-checked every half minute.
class FirstHourNotice extends StatefulWidget {
  final Json hour;
  const FirstHourNotice(this.hour, {super.key});
  @override
  State<FirstHourNotice> createState() => _NoticeState();
}

class _NoticeState extends State<FirstHourNotice> {
  Json? _info;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _load();
    _timer = Timer.periodic(const Duration(seconds: 30), (_) => _load());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final d = await Api.instance.data('/attendance/first-hour/window', query: _hourQuery(widget.hour));
      if (mounted) setState(() => _info = Map<String, dynamic>.from(d as Map));
    } on ApiException {
      // the website hides the notice when it cannot be read
    }
  }

  Future<void> _ask() async {
    final sent = await askAndSend(
      context,
      'Ask HOD permission',
      const [In('reason', 'Reason for the HOD', required: true)],
      (b) => Api.instance.post('/attendance/first-hour/permission', data: {..._hourQuery(widget.hour), ...b}),
    );
    if (!sent || !mounted) return;
    showSnack(context, 'Request sent to your HOD');
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final i = _info;
    if (i == null || i['applies'] != true) return const SizedBox.shrink();
    final canAsk = i['away'] != true &&
        i['state'] == 'permission' &&
        (i['permission'] == null || i['permission'] == 'rejected');
    return Card(
      color: AppColors.beigeLight,
      child: ListTile(
        leading: const Icon(Icons.schedule, color: AppColors.maroon),
        title: Text(firstHourText(i), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
        subtitle: canAsk
            ? Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: _ask, child: const Text('Ask HOD permission')))
            : null,
      ),
    );
  }
}

/// Mark a class for one hour on someone's behalf (HOD) or during internal exams.
class RosterPage extends StatefulWidget {
  final Json hour;
  final String date;
  const RosterPage(this.hour, {super.key, required this.date});
  @override
  State<RosterPage> createState() => _RosterState();
}

class _RosterState extends State<RosterPage> {
  List<Json>? _students;
  String? _error;
  bool _busy = false;

  Json get h => widget.hour;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final rows = asRows(await Api.instance
          .data('/attendance/first-hour/roster', query: {..._hourQuery(h), 'date': widget.date}));
      for (final s in rows) {
        if (!_statuses.containsKey(s['status'])) s['status'] = 'present';
      }
      if (mounted) setState(() => _students = rows);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _save() async {
    setState(() => _busy = true);
    try {
      await Api.instance.post('/attendance', data: {
        ..._hourQuery(h),
        if (h['facultyId'] != null) 'facultyId': h['facultyId'],
        'attendanceDate': widget.date,
        'students': [for (final s in _students!) {'studentId': s['studentId'], 'status': s['status']}],
      });
      if (!mounted) return;
      showSnack(context, 'Attendance saved for ${h['className']}');
      Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (mounted) {
        showSnack(context, e.message, error: true);
        setState(() => _busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text('${h['className']} • ${h['subjectCode']}')),
        bottomNavigationBar: _students == null || _students!.isEmpty
            ? null
            : SafeArea(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                  child: FilledButton(onPressed: _busy ? null : _save, child: const Text('Save attendance')),
                ),
              ),
        body: _error != null
            ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!)))
            : _students == null
                ? const Center(child: CircularProgressIndicator())
                : ListView(padding: const EdgeInsets.all(12), children: [
                    for (final s in _students!)
                      Card(
                        child: ListTile(
                          title: Text('${s['name']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                          subtitle: Text('${s['rollNumber']}'),
                          trailing: DropdownButton<String>(
                            value: '${s['status']}',
                            items: [
                              for (final e in _statuses.entries) DropdownMenuItem(value: e.key, child: Text(e.value)),
                            ],
                            onChanged: (v) => setState(() => s['status'] = v),
                          ),
                        ),
                      ),
                  ]),
      );
}

/// A list that loads one address, with pull to refresh.
class _Loaded extends StatefulWidget {
  final String title;
  final Future<dynamic> Function() load;
  final List<Widget> Function(BuildContext context, dynamic data, Future<void> Function() reload) rows;
  final Widget Function(dynamic data, Future<void> Function() reload)? fab;
  const _Loaded(this.title, this.load, this.rows, {this.fab});
  @override
  State<_Loaded> createState() => _LoadedState();
}

class _LoadedState extends State<_Loaded> {
  dynamic _data;
  String? _error;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  Future<void> _reload() async {
    try {
      final d = await widget.load();
      if (mounted) {
        setState(() {
          _data = d;
          _error = null;
        });
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final rows = _data == null ? const <Widget>[] : widget.rows(context, _data, _reload);
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      floatingActionButton: _data == null ? null : widget.fab?.call(_data, _reload),
      body: _error != null
          ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!)))
          : _data == null
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                  onRefresh: _reload,
                  child: rows.isEmpty
                      ? ListView(children: const [SizedBox(height: 320, child: EmptyState(icon: Icons.inbox_outlined, title: 'Nothing here'))])
                      : ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 88), children: rows),
                ),
    );
  }
}

Widget _heading(String text) => Padding(
      padding: const EdgeInsets.fromLTRB(4, 8, 4, 6),
      child: Text(text, style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.maroon)),
    );

Future<void> _openRoster(BuildContext context, Json hour, String date, Future<void> Function() reload) async {
  await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => RosterPage(hour, date: date)));
  await reload();
}

Widget _pendingTile(BuildContext context, Json p, {VoidCallback? onEnter}) => Card(
      child: ListTile(
        title: Text('${p['className']}${'${p['labGroup'] ?? ''}'.isEmpty ? '' : ' (batch ${p['labGroup']})'} • ${p['subjectCode']}'),
        subtitle: Text('${p['date']} • hour ${p['hour']} • ${p['facultyName']}'),
        trailing: onEnter == null ? null : FilledButton.tonal(onPressed: onEnter, child: const Text('Enter')),
      ),
    );

/// Faculty and class in-charges: what is still pending (the class's HOD enters it).
Widget pendingHoursPage() => _Loaded(
      'Pending Attendance',
      () => Api.instance.data('/attendance/pending-hours'),
      (context, data, _) => [for (final p in asRows(data)) _pendingTile(context, p)],
    );

/// During internal exams any staff member marks a class by the day's timetable.
Widget examDayPage() => _Loaded(
      'Internal Exam Attendance',
      () => Api.instance.data('/attendance/exam-day-hours'),
      (context, data, reload) => [
        for (final h in asRows(data))
          Card(
            child: ListTile(
              title: Text('${h['className']} • Hour ${h['hour']}'),
              subtitle: Text('${h['subjectCode']}${h['labGroup'] == null ? '' : ' (batch ${h['labGroup']})'}'),
              trailing: h['marked'] == true && h['mine'] != true
                  ? const Text('Entered', style: TextStyle(color: AppColors.success, fontWeight: FontWeight.w700))
                  : FilledButton.tonal(
                      // the website sends no facultyId here: the person marking is the one recorded
                      onPressed: () => _openRoster(context, {...h}..remove('facultyId'), _today(), reload),
                      child: Text(h['marked'] == true ? 'Correct' : 'Mark'),
                    ),
            ),
          ),
      ],
    );

/// HOD: today's hours, who has entered them, permission requests, and entering them directly.
class FirstHourPage extends StatefulWidget {
  const FirstHourPage({super.key});
  @override
  State<FirstHourPage> createState() => _FirstHourState();
}

class _FirstHourState extends State<FirstHourPage> {
  int _hour = 0; // 0 = all
  bool _onlyOpen = false;

  Future<void> _decide(Json h, String action, Future<void> Function() reload) async {
    try {
      await Api.instance.patch('/attendance/first-hour/permission', data: {...h, 'action': action});
      if (mounted) showSnack(context, action == 'approve' ? '${h['facultyName']} may enter it now' : 'Request rejected');
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
    await reload();
  }

  @override
  Widget build(BuildContext context) => _Loaded(
        'First Hour & Hours Today',
        () async => {
          'today': await Api.instance.data('/attendance/first-hour/today'),
          'pending': await Api.instance.data('/attendance/pending-hours'),
        },
        (context, data, reload) {
          final today = data['today'] as Map;
          final pending = asRows(data['pending']);
          final shown = asRows(today['hours'])
              .where((h) =>
                  (_hour == 0 || h['hour'] == _hour) &&
                  (!_onlyOpen || (h['markedStudents'] ?? 0) == 0 || h['permission'] == 'pending'))
              .toList()
            // waiting requests first, then by hour
            ..sort((a, b) {
              int waiting(Json x) => x['permission'] == 'pending' ? 0 : 1;
              final w = waiting(a) - waiting(b);
              return w != 0 ? w : (a['hour'] as num).compareTo(b['hour'] as num);
            });
          return [
            if (pending.isNotEmpty) _heading('Pending attendance (${pending.length})'),
            for (final p in pending)
              _pendingTile(context, p,
                  onEnter: p['canEnter'] == true ? () => _openRoster(context, p, '${p['date']}', reload) : null),
            _heading('Hours today'),
            Row(children: [
              DropdownButton<int>(
                value: _hour,
                items: [
                  const DropdownMenuItem(value: 0, child: Text('All hours')),
                  for (var n = 1; n <= 7; n++) DropdownMenuItem(value: n, child: Text('Hour $n')),
                ],
                onChanged: (v) => setState(() => _hour = v ?? 0),
              ),
              const Spacer(),
              const Text('Only not entered or waiting', style: TextStyle(fontSize: 12)),
              Switch(value: _onlyOpen, onChanged: (v) => setState(() => _onlyOpen = v)),
            ]),
            if (shown.isEmpty)
              Padding(
                padding: const EdgeInsets.all(24),
                child: Center(child: Text(today['holiday'] == true ? 'Today is a holiday.' : 'No hours to show.')),
              ),
            for (final h in shown) _hourCard(context, h, reload),
          ];
        },
      );

  Widget _hourCard(BuildContext context, Json h, Future<void> Function() reload) {
    final marked = (h['markedStudents'] ?? 0) as num;
    final status = h['automatic'] == true ? 'Marked absent ($marked)' : marked > 0 ? 'Entered ($marked)' : 'Not entered';
    final away = h['away'] == true;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Hour ${h['hour']} • ${h['className']} • ${h['subjectCode']}', style: const TextStyle(fontWeight: FontWeight.w800)),
          Text('${h['facultyName']}${away ? ' (away)' : ''} • ${h['deadline']} / ${h['graceEnd']}',
              style: const TextStyle(color: AppColors.muted, fontSize: 12)),
          Text(status,
              style: TextStyle(
                  fontWeight: FontWeight.w700, color: marked > 0 && h['automatic'] != true ? AppColors.success : AppColors.danger)),
          if (h['permission'] != null)
            Text('Request: ${h['permission']}${h['reason'] == null ? '' : ' • ${h['reason']}'}', style: const TextStyle(fontSize: 12)),
          Wrap(spacing: 8, children: [
            if (!away && h['state'] == 'permission' && h['permission'] != 'approved')
              TextButton(onPressed: () => _decide(h, 'approve', reload), child: const Text('Allow')),
            if (h['state'] == 'permission' && h['permission'] == 'pending')
              TextButton(onPressed: () => _decide(h, 'reject', reload), child: const Text('Reject')),
            if (h['canEnter'] == true)
              TextButton(
                  onPressed: () => _openRoster(context, h, _today(), reload), child: Text(marked > 0 ? 'Correct' : 'Enter')),
          ]),
        ]),
      ),
    );
  }
}

/// HOD: internal exam durations and the exam of each day. Coaching classes follow from these.
Widget internalExamsPage() => _Loaded(
      'Internal Exams',
      () => Api.instance.data('/attendance/internal-exams'),
      (context, data, reload) {
        Future<void> remove(String path, String question) async {
          if (!await confirmDialog(context, question)) return;
          try {
            await Api.instance.delete('/attendance/internal-exams$path');
          } on ApiException catch (e) {
            if (context.mounted) showSnack(context, e.message, error: true);
          }
          await reload();
        }

        Future<void> addExam(Json cycle) async {
          final subjects = {
            for (final s in asRows(data['subjects']).where((s) => s['semester'] == cycle['semester']))
              '${s['code']} ${s['name']}': s['id']
          };
          dynamic saved;
          final ok = await FormPage.open(
            context,
            FormPage(
              title: 'Add exam',
              initial: const {'ends': 'Hour 3'},
              fields: [
                const Field('date', 'Exam date', kind: FieldKind.date, required: true),
                Field('subject', 'Subject', kind: FieldKind.choice, options: subjects.keys.toList(), required: true),
                Field('ends', 'Exam ends after',
                    kind: FieldKind.choice, options: [for (var n = 1; n <= 7; n++) 'Hour $n'], required: true),
              ],
              onSave: (v, _) async => saved = await Api.instance.post('/attendance/internal-exams/${cycle['id']}/exams',
                  data: {'date': v['date'], 'subjectId': subjects[v['subject']], 'endsAfterHour': int.parse(v['ends']!.split(' ').last)}),
            ),
          );
          if (!ok || !context.mounted) return;
          final d = dig(saved, 'data');
          final need = (d?['needStaff'] ?? 0) as num;
          showSnack(context, 'Exam saved. ${d?['coachingHours'] ?? 0} coaching hour(s)${need > 0 ? ', $need need a staff member' : ''}.');
          await reload();
        }

        return [
          for (final c in asRows(data['cycles']))
            Card(
              child: Column(children: [
                ListTile(
                  title: Text('Internal ${c['number']}, semester ${c['semester']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                  subtitle: Text('${c['from_date']} to ${c['to_date']}'),
                  trailing: IconButton(
                    tooltip: 'Delete exam duration',
                    icon: const Icon(Icons.delete_outline, color: AppColors.danger),
                    onPressed: () => remove('/${c['id']}', 'Delete this exam duration with its exams and coaching classes?'),
                  ),
                ),
                for (final e in asRows(c['exams']))
                  ListTile(
                    dense: true,
                    title: Text('${e['date']} • ${e['subjectCode']} ${e['subjectName']}'),
                    subtitle: Text('Hours 1 to ${e['endsAfterHour']}'),
                    trailing: IconButton(
                      tooltip: 'Remove exam',
                      icon: const Icon(Icons.close),
                      onPressed: () => remove('/exams/${e['id']}', 'Remove this exam and its coaching classes?'),
                    ),
                  ),
                TextButton.icon(onPressed: () => addExam(c), icon: const Icon(Icons.add), label: const Text('Add exam')),
              ]),
            ),
        ];
      },
      fab: (data, reload) => Builder(
        builder: (context) => FloatingActionButton.extended(
          icon: const Icon(Icons.add),
          label: const Text('New duration'),
          onPressed: () async {
            final semesters = {
              for (final s in asRows(data['semesters'])) 'Semester ${s['semester']} (${s['classes']})': s['semester']
            };
            final ok = await FormPage.open(
              context,
              FormPage(
                title: 'New internal exam duration',
                initial: const {'number': 'Internal 1'},
                fields: [
                  Field('semester', 'Class year', kind: FieldKind.choice, options: semesters.keys.toList(), required: true),
                  const Field('number', 'Internal', kind: FieldKind.choice, options: ['Internal 1', 'Internal 2'], required: true),
                  const Field('from', 'From', kind: FieldKind.date, required: true),
                  const Field('to', 'To', kind: FieldKind.date, required: true),
                ],
                onSave: (v, _) => Api.instance.post('/attendance/internal-exams', data: {
                  'semester': semesters[v['semester']],
                  'number': int.parse(v['number']!.split(' ').last),
                  'fromDate': v['from'],
                  'toDate': v['to'],
                }),
              ),
            );
            if (ok) await reload();
          },
        ),
      ),
    );
