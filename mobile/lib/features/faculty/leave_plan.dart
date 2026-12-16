/// The website's Leave Management steps: pick the dates, get a substitute to accept every
/// class, then send the leave application.
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

typedef Json = Map<String, dynamic>;
List<Json> _rows(dynamic v) => [for (final e in (v as List? ?? [])) Map<String, dynamic>.from(e as Map)];

const _alter = '/faculty/alteration-plan';
const _types = ['Casual', 'Medical', 'Earned', 'On-Duty', 'Personal', 'Maternity', 'Comp-Off'];

/// The substitution request already made for a period (matched on date and period, as the website does).
Json? recordFor(Json period, List<Json> records) {
  for (final r in records) {
    if ('${r['start_date']}'.split('T').first != period['date']) continue;
    try {
      if ('${(jsonDecode('${r['reason']}') as Map)['period_slot_id']}' == '${period['period_slot_id']}') return r;
    } catch (_) {/* a hand-written reason belongs to no period */}
  }
  return null;
}

class LeavePlanPage extends StatefulWidget {
  const LeavePlanPage({super.key});
  @override
  State<LeavePlanPage> createState() => _LeavePlanState();
}

class _LeavePlanState extends State<LeavePlanPage> {
  DateTime? _from, _to;
  List<Json> _periods = [], _subjects = [], _records = [];
  final _staff = <String, List<Json>>{}; // slot id + date -> who can cover it
  final _pickStaff = <String, int>{}, _pickSubject = <String, int>{};
  final _classSubjects = <String, List<Json>>{}; // that class's subjects, each with its free staff member
  String? _type;
  final _reason = TextEditingController();
  bool _busy = false, _searched = false;
  Timer? _poll;

  static final _iso = DateFormat('yyyy-MM-dd');
  String _key(Json p) => '${p['id']}-${p['date']}';

  @override
  void initState() {
    super.initState();
    _resume();
  }

  @override
  void dispose() {
    _poll?.cancel();
    _reason.dispose();
    super.dispose();
  }

  /// A plan that was started but not yet applied is picked up again.
  Future<void> _resume() async {
    try {
      final open = _rows(await Api.instance.data('$_alter/my-plan')).where((r) => r['leave_id'] == null).toList();
      if (open.isEmpty || !mounted) return;
      final dates = [for (final r in open) DateTime.parse('${r['start_date']}'.split('T').first)]..sort();
      setState(() {
        _from = dates.first;
        _to = dates.last;
      });
      await _find();
    } on ApiException catch (_) {/* nothing to resume */}
  }

  Future<void> _run(Future<void> Function() job) async {
    setState(() => _busy = true);
    try {
      await job();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _find() async {
    if (_from == null || _to == null) return showSnack(context, 'Pick both dates', error: true);
    if (_to!.isBefore(_from!)) return showSnack(context, 'The end date is before the start date', error: true);
    await _run(() async {
      final data = await Api.instance.data('/faculty/leave-request/periods-for-dates',
          query: {'startDate': _iso.format(_from!), 'endDate': _iso.format(_to!)});
      _periods = data is Map ? _rows(data['periods']) : [];
      _subjects = data is Map ? _rows(data['availableSubjects']) : [];
      _staff.clear();
      _classSubjects.clear();
      _pickStaff.clear();
      _pickSubject.clear();
      if (_periods.isNotEmpty) {
        final alt = await Api.instance.post('/faculty/leave-request/alternative-faculty', data: {'periods': _periods});
        for (final item in _rows((alt as Map)['data'])) {
          final p = item['period'] as Map;
          _staff['${p['id']}-${p['date']}'] = _rows(item['alternative_faculty']);
          _classSubjects['${p['id']}-${p['date']}'] = _rows(item['class_subjects']);
        }
      }
      await _refresh();
      _searched = true;
      _poll?.cancel();
      // the website checks every few seconds whether a substitute has answered
      _poll = Timer.periodic(const Duration(seconds: 8), (_) => _refresh().catchError((_) {}));
    });
  }

  Future<void> _refresh() async {
    if (_from == null || _to == null) return;
    final rows = _rows(await Api.instance
        .data('$_alter/my-plan', query: {'startDate': _iso.format(_from!), 'endDate': _iso.format(_to!)}));
    if (mounted) setState(() => _records = rows);
  }

  List<Json> _subjectsFor(String key) => (_classSubjects[key]?.isNotEmpty ?? false) ? _classSubjects[key]! : _subjects;

  /// The subject's own staff member fills in by itself when free that hour.
  void _chooseSubject(String key, int? id) {
    setState(() {
      if (id == null) {
        _pickSubject.remove(key);
        return;
      }
      _pickSubject[key] = id;
      if (!(_classSubjects[key]?.isNotEmpty ?? false)) return;
      final staff = _classSubjects[key]!.where((s) => s['id'] == id).firstOrNull?['faculty_id'] as int?;
      if (staff == null) {
        _pickStaff.remove(key);
        showSnack(context, "That subject's staff is not free this hour. Choose another staff member.");
      } else {
        _pickStaff[key] = staff;
      }
    });
  }

  Future<void> _send(Json p) async {
    final key = _key(p);
    final staff = _pickStaff[key];
    if (staff == null) return showSnack(context, 'Pick a substitute', error: true);
    final subjectId = _pickSubject[key];
    final subject = _subjectsFor(key).where((s) => s['id'] == subjectId).firstOrNull;
    final record = recordFor(p, _records);
    await _run(() async {
      if (record != null) {
        await Api.instance.patch('$_alter/${record['id']}/reassign', data: {'new_substitute_faculty_id': staff});
      } else {
        await Api.instance.post('$_alter/request-period', data: {
          'substitute_faculty_id': staff,
          'period': {
            'date': p['date'],
            'period_slot_id': p['period_slot_id'],
            'period_label': p['period_label'],
            'subject_id': subject?['id'] ?? (p['subject'] as Map?)?['id'] ?? p['subject_id'],
            'subject_name': subject?['subject_name'] ?? (p['subject'] as Map?)?['name'],
            'class_id': (p['class'] as Map?)?['id'] ?? p['class_id'],
            'class_name': (p['class'] as Map?)?['name'],
            'room': p['room'],
            'master_id': p['master_id'],
          },
          'startDate': _iso.format(_from!),
          'endDate': _iso.format(_to!),
        });
      }
      _pickStaff.remove(key);
      await _refresh();
    });
  }

  Future<bool> _confirm(String title) async =>
      await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(title: Text(title), actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('No')),
          TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Yes')),
        ]),
      ) ??
      false;

  Future<void> _cancel(Json record) async {
    if (!await _confirm('Cancel this substitution request?')) return;
    await _run(() async {
      await Api.instance.delete('$_alter/${record['id']}/cancel');
      await _refresh();
    });
  }

  Future<void> _clear() async {
    if (!await _confirm('Clear every request that is not yet applied?')) return;
    await _run(() async {
      await Api.instance.delete('$_alter/abort-draft');
      _poll?.cancel();
      _from = _to = null;
      _periods = [];
      _records = [];
      _searched = false;
    });
  }

  Future<void> _apply() async {
    if (_type == null || _reason.text.trim().isEmpty) return showSnack(context, 'Pick the leave type and give a reason', error: true);
    await _run(() async {
      await Api.instance.post('/faculty/leave-request/submit-with-plan', data: {
        'leaveType': _type,
        'startDate': _iso.format(_from!),
        'endDate': _iso.format(_to!),
        'reason': _reason.text.trim(),
        'plan_record_ids': [for (final p in _periods) recordFor(p, _records)!['id']],
      });
      if (!mounted) return;
      showSnack(context, 'Leave application submitted');
      Navigator.pop(context, true);
    });
  }

  Widget _date(String label, DateTime? value, void Function(DateTime) set) => Expanded(
        child: OutlinedButton.icon(
          icon: const Icon(Icons.event, size: 18),
          label: Text(value == null ? label : DateFormat('d MMM yyyy').format(value)),
          onPressed: () async {
            final d = await showDatePicker(
                context: context,
                initialDate: value ?? DateTime.now(),
                firstDate: DateTime.now().subtract(const Duration(days: 30)),
                lastDate: DateTime.now().add(const Duration(days: 365)));
            if (d == null) return;
            _poll?.cancel();
            setState(() {
              set(d);
              _periods = [];
              _searched = false;
            });
          },
        ),
      );

  Widget _period(Json p) {
    final key = _key(p);
    final record = recordFor(p, _records);
    final status = '${record?['status'] ?? ''}';
    final applied = record?['leave_id'] != null;
    final staff = _staff[key] ?? [];
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(
                child: Text(
                    '${DateFormat('EEE d MMM').format(DateTime.parse('${p['date']}'))}  •  Hour ${p['period_label']}',
                    style: const TextStyle(fontWeight: FontWeight.w800))),
            StatusChip(applied ? 'applied' : status.isEmpty ? 'unassigned' : status),
          ]),
          Text('${(p['subject'] as Map?)?['name'] ?? p['notes'] ?? '-'}  •  ${(p['class'] as Map?)?['name'] ?? ''}  •  ${p['room'] ?? ''}',
              style: const TextStyle(color: AppColors.muted, fontSize: 13)),
          if (record != null)
            Text('Substitute: ${(record['substitute_faculty'] as Map?)?['Name'] ?? '-'}'),
          if (!applied && (record == null || status == 'rejected')) ...[
            const SizedBox(height: 8),
            if (record == null)
              DropdownButtonFormField<int>(
                initialValue: _pickSubject[key],
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Subject to be taken (own subject if blank)'),
                items: [
                  for (final s in _subjectsFor(key))
                    DropdownMenuItem(value: s['id'] as int, child: Text('${s['subject_name']}', overflow: TextOverflow.ellipsis)),
                ],
                onChanged: (v) => _chooseSubject(key, v),
              ),
            const SizedBox(height: 8),
            DropdownButtonFormField<int>(
              key: ValueKey('staff-$key-${_pickStaff[key]}'),
              initialValue: _pickStaff[key],
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Substitute'),
              items: [
                for (final f in staff)
                  DropdownMenuItem(
                      value: f['faculty_id'] as int,
                      child: Text('${f['name']}${f['isExpert'] == true ? '  (teaches this)' : ''}', overflow: TextOverflow.ellipsis)),
              ],
              onChanged: (v) => v == null ? _pickStaff.remove(key) : _pickStaff[key] = v,
            ),
          ],
          if (!applied)
            Row(mainAxisAlignment: MainAxisAlignment.end, children: [
              if (record != null) TextButton(onPressed: _busy ? null : () => _cancel(record), child: const Text('Cancel request')),
              if (record == null || status == 'rejected')
                TextButton(onPressed: _busy ? null : () => _send(p), child: Text(record == null ? 'Send request' : 'Send again')),
            ]),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final records = [for (final p in _periods) recordFor(p, _records)];
    final open = records.where((r) => r?['leave_id'] == null).toList();
    final noClasses = _searched && _periods.isEmpty;
    final ready = noClasses || (open.isNotEmpty && open.length == _periods.length && open.every((r) => r?['status'] == 'approved'));
    int count(String? status) => open.where((r) => r?['status'] == status).length;
    return Scaffold(
      appBar: AppBar(title: const Text('Leave with substitutes'), actions: [
        if (_periods.isNotEmpty) ...[
          IconButton(tooltip: 'Check for answers', icon: const Icon(Icons.refresh), onPressed: () => _run(_refresh)),
          IconButton(tooltip: 'Clear the plan', icon: const Icon(Icons.delete_outline), onPressed: _clear),
        ],
      ]),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            _date('From', _from, (d) => _from = d),
            const SizedBox(width: 10),
            _date('To', _to, (d) => _to = d),
          ]),
          const SizedBox(height: 8),
          FilledButton(onPressed: _busy ? null : _find, child: const Text('Find my classes')),
          const SizedBox(height: 10),
          if (_busy) const LinearProgressIndicator(),
          if (_searched && _periods.isEmpty)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Text('You have no classes on these days, so no substitute is needed. Apply for the leave below.', textAlign: TextAlign.center),
            ),
          if (_periods.isNotEmpty) ...[
            Text('Confirmed ${count('approved')}  •  Waiting ${count('pending')}  •  Rejected ${count('rejected')}  •  Unassigned ${count(null)}',
                style: const TextStyle(color: AppColors.muted)),
            const SizedBox(height: 8),
            for (final p in _periods) _period(p),
          ],
          if (ready) ...[
            const Divider(),
            DropdownButtonFormField<String>(
              initialValue: _type,
              decoration: const InputDecoration(labelText: 'Leave type'),
              items: [for (final t in _types) DropdownMenuItem(value: t, child: Text(t))],
              onChanged: (v) => _type = v,
            ),
            const SizedBox(height: 10),
            TextField(controller: _reason, maxLines: 3, decoration: const InputDecoration(labelText: 'Reason')),
            if (_to!.difference(_from!).inDays >= 2)
              const Padding(
                padding: EdgeInsets.only(top: 8),
                child: Text('More than 2 days: Executive Admin approval is also needed.', style: TextStyle(color: AppColors.muted)),
              ),
            const SizedBox(height: 12),
            FilledButton(onPressed: _busy ? null : _apply, child: const Text('Submit leave')),
          ],
        ]),
      ),
    );
  }
}
