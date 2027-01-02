import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../staff/first_hour.dart';
import 'data.dart';

/// Mark every student present / absent / on duty for one period, then submit.
class MarkAttendancePage extends ConsumerStatefulWidget {
  final Map<String, dynamic> slot;
  final String date;
  final List<Map<String, dynamic>> students;
  const MarkAttendancePage({super.key, required this.slot, required this.date, required this.students});
  @override
  ConsumerState<MarkAttendancePage> createState() => _State();
}

class _State extends ConsumerState<MarkAttendancePage> {
  final Map<String, String> _marks = {};
  Map<String, String>? _beforeAll; // the marks from before "Mark everyone present"
  String _status = ''; // '' = nothing saved yet, else draft / submitted / ...
  bool _loaded = false, _busy = false;
  String? _topicId;
  String? _pickedBatch; // lab hours: the batch in front of the staff member
  bool _deviation = false, _correcting = false;
  final _reason = TextEditingController();

  Map<String, dynamic> get s => widget.slot;
  bool get _isToday => DateFormat('yyyy-MM-dd').format(DateTime.now()) == widget.date;
  // Same rule as the web portal: only today's attendance can be taken or edited, and only until it is submitted
  bool get _locked => _status == 'draft' ? false : (_status.isNotEmpty || !_isToday);
  bool get _readOnly => _locked && !_correcting;

  /// A saved hour is changed only through the HOD, as on the website.
  Future<void> _sendCorrection() async {
    final why = TextEditingController();
    final send = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Send to HOD for correction'),
        content: TextField(controller: why, maxLines: 3, decoration: const InputDecoration(labelText: 'Reason')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Send')),
        ],
      ),
    );
    if (send != true || !mounted) return;
    if (why.text.trim().isEmpty) return showSnack(context, 'Give a reason for the correction', error: true);
    setState(() => _busy = true);
    try {
      await Api.instance.post('/attendance/correction-request', data: {
        'classId': s['classSectionId'],
        'subjectId': s['subjectId'],
        'attendanceDate': widget.date,
        'periodSlotId': s['periodId'],
        'reason': why.text.trim(),
        'proposedChanges': [
          for (final x in widget.students) {'studentId': int.parse('${x['id']}'), 'toStatus': _marks['${x['id']}'] ?? 'present'}
        ],
      });
      if (!mounted) return;
      setState(() => _correcting = false);
      showSnack(context, 'Correction request submitted to HOD');
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  Map<String, String> get _query => {
        'class': '${s['classSectionId']}',
        'date': widget.date,
        'subject': '${s['subjectId']}',
        'period': '${s['periodId']}',
      };

  String? get _batch => _pickedBatch ?? s['labGroup'] as String?;

  List<String> get _labBatches => s['isLabSession'] == true
      ? (widget.students.map((x) => x['lab_group']).whereType<String>().toSet().toList()..sort())
      : const [];

  List<Map<String, dynamic>> get _students {
    final all = widget.students;
    final batch = _batch;
    final hasBatches = all.any((x) => x['lab_group'] != null);
    // a split hour has a batch whether it is a lab or a theory class
    return (batch != null && hasBatches)
        ? all.where((x) => x['lab_group'] == batch).toList()
        : all;
  }

  @override
  void initState() {
    super.initState();
    ref.read(existingAttendanceProvider(_query).future).then((e) {
      if (!mounted) return;
      setState(() {
        if (e != null) {
          _marks.addAll(e.marks);
          _status = e.status;
        }
        _loaded = true;
      });
    }).catchError((_) {
      if (mounted) setState(() => _loaded = true);
    });
  }

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  int _count(String v) => _marks.values.where((x) => x == v).length;

  Future<void> _save(String approval) async {
    final students = _students;
    final unmarked = students.where((x) => _marks['${x['id']}'] == null).length;
    if (approval == 'submitted' && unmarked > 0) {
      showSnack(context, '$unmarked student(s) are not marked yet.', error: true);
      return;
    }
    if (_deviation && _reason.text.trim().isEmpty) {
      showSnack(context, 'Please give the reason for the deviation.', error: true);
      return;
    }
    final marked = students.where((x) => _marks['${x['id']}'] != null).toList();
    if (marked.isEmpty) {
      showSnack(context, 'Mark at least one student first.', error: true);
      return;
    }
    setState(() => _busy = true);
    try {
      final topics = ref.read(pendingTopicsProvider({'subjectId': '${s['subjectId']}', 'classId': '${s['classSectionId']}'})).value ?? [];
      final topic = topics.firstWhere((t) => '${t['id']}' == _topicId, orElse: () => {});
      final body = await Api.instance.post('/attendance', data: {
        'classId': s['classSectionId'],
        'subjectId': s['subjectId'],
        'facultyId': s['facultyId'],
        'attendanceDate': widget.date,
        'periodSlotId': s['periodId'],
        'periodNumber': int.tryParse('${s['periodLabel']}') ?? s['periodId'],
        'masterSlotId': s['masterSlotId'],
        'academicYear': s['academicYear'],
        'semester': s['semester'],
        'sessionType': s['sessionType'] ?? 'theory',
        'isLabSession': s['isLabSession'] == true,
        'labGroup': _batch,
        'pairedPeriodSlotId': s['pairedPeriodId'],
        'markPairedLabHours': false,
        'approvalStatus': approval,
        'lesson_plan_id': _topicId == null ? null : int.tryParse(_topicId!),
        'students': [
          for (final x in marked)
            {
              'studentId': int.parse('${x['id']}'),
              'status': _marks['${x['id']}'],
              'remarks': topic['topic'] ?? '',
            }
        ],
        'coverageStatus': _deviation ? 'deviation' : 'completed',
        'periodsCovered': _deviation ? 0 : 1,
        'deviationReason': _deviation ? _reason.text.trim() : null,
      });
      if (!mounted) return;
      setState(() => _status = approval);
      showSnack(context, (body is Map ? body['message'] : null)?.toString() ??
          (approval == 'draft' ? 'Saved as draft' : 'Attendance submitted'));
      ref.invalidate(existingAttendanceProvider(_query));
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final students = _students;
    final topics = ref.watch(pendingTopicsProvider(
        {'subjectId': '${s['subjectId']}', 'classId': '${s['classSectionId']}'})).value ?? [];
    final when = DateFormat('EEE, d MMM').format(DateTime.parse(widget.date));
    return Scaffold(
      appBar: AppBar(title: Text('${s['subjectName']}', overflow: TextOverflow.ellipsis)),
      bottomNavigationBar: _correcting
          ? SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                child: FilledButton(onPressed: _busy ? null : _sendCorrection, child: const Text('Send correction to HOD')),
              ),
            )
          : _locked || !_loaded
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                child: Row(children: [
                  Expanded(
                    child: OutlinedButton(
                        onPressed: _busy ? null : () => _save('draft'), child: const Text('Save draft')),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    flex: 2,
                    child: FilledButton(
                        onPressed: _busy ? null : () => _save('submitted'),
                        child: _busy
                            ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                            : const Text('Submit attendance')),
                  ),
                ]),
              ),
            ),
      body: !_loaded
          ? const Center(child: CircularProgressIndicator(color: AppColors.maroon))
          : ListView(padding: const EdgeInsets.all(16), children: [
              if (_labBatches.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    const Text('Lab batch', style: TextStyle(fontWeight: FontWeight.w700)),
                    for (final b in _labBatches)
                      ChoiceChip(label: Text('Batch $b'), selected: _batch == b, onSelected: (_) => setState(() => _pickedBatch = b)),
                  ]),
                ),
              Text('${s['className']}  •  Period ${s['periodLabel']}  •  $when',
                  style: const TextStyle(color: AppColors.muted)),
              const SizedBox(height: 12),
              if (_isToday && !_locked)
                FirstHourNotice({'classId': s['classSectionId'], 'subjectId': s['subjectId'], 'periodSlotId': s['periodId']}),
              if (_locked)
                Card(
                  color: AppColors.beigeLight,
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Text(_status.isEmpty ? 'Attendance can only be taken for today. Past days are view-only.' : 'This attendance is ${_status.replaceAll('_', ' ')} and cannot be changed directly.'),
                  ),
                ),
              if (_locked && _status.isNotEmpty && !_correcting)
                OutlinedButton.icon(
                  icon: const Icon(Icons.edit_note),
                  label: const Text('Request a correction'),
                  onPressed: () => setState(() => _correcting = true),
                ),
              if (_correcting) const Text('Change the students below, then send it to your HOD.', style: TextStyle(color: AppColors.muted)),
              if (_locked) const SizedBox(height: 8),
              SizedBox(height: 40 + MediaQuery.textScalerOf(context).scale(64), child: Row(children: [
                Expanded(child: StatTile(label: 'Present', value: '${_count('present')}', icon: Icons.check_circle_outline)),
                const SizedBox(width: 8),
                Expanded(child: StatTile(label: 'Absent', value: '${_count('absent')}', icon: Icons.cancel_outlined)),
                const SizedBox(width: 8),
                Expanded(child: StatTile(label: 'OD', value: '${_count('od')}', icon: Icons.work_outline)),
              ])),
              const SizedBox(height: 12),
              if (!_locked) ...[
                Row(children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => setState(() {
                        _beforeAll = Map.of(_marks);
                        for (final x in students) {
                          _marks['${x['id']}'] = 'present';
                        }
                      }),
                      icon: const Icon(Icons.done_all),
                      label: const Text('Mark everyone present'),
                    ),
                  ),
                  // brings back the marks from before, so only the absentees need setting after it
                  if (_beforeAll != null) ...[
                    const SizedBox(width: 8),
                    OutlinedButton.icon(
                      onPressed: () => setState(() {
                        _marks
                          ..clear()
                          ..addAll(_beforeAll!);
                        _beforeAll = null;
                      }),
                      icon: const Icon(Icons.undo),
                      label: const Text('Undo'),
                    ),
                  ],
                ]),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: () => _byDigits(students),
                  icon: const Icon(Icons.dialpad),
                  label: const Text('Mark by last 2 roll digits'),
                ),
                const SizedBox(height: 12),
              ],
              for (final x in students) _studentRow(x),
              if (!_locked) ...[
                const SizedBox(height: 16),
                SectionCard(
                  title: 'Class coverage',
                  icon: Icons.menu_book_outlined,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (topics.isEmpty)
                      const Text('No pending topics. Add a course plan on the web to track coverage.',
                          style: TextStyle(color: AppColors.muted, fontSize: 13))
                    else
                      DropdownButtonFormField<String>(
                        initialValue: _topicId,
                        isExpanded: true,
                        decoration: const InputDecoration(labelText: 'Topic covered'),
                        items: [
                          for (final t in topics)
                            DropdownMenuItem(
                                value: '${t['id']}',
                                child: Text('${t['topic']}', overflow: TextOverflow.ellipsis)),
                        ],
                        onChanged: (v) => setState(() => _topicId = v),
                      ),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Plan was not followed'),
                      value: _deviation,
                      onChanged: (v) => setState(() => _deviation = v),
                    ),
                    if (_deviation)
                      TextField(
                          controller: _reason,
                          decoration: const InputDecoration(labelText: 'Reason for the deviation')),
                  ]),
                ),
                const SizedBox(height: 80),
              ],
            ]),
    );
  }

  /// The website's shortcut: type "1004, 1017" and those get one status, the rest not yet marked are present.
  Future<void> _byDigits(List<Map<String, dynamic>> students) async {
    var typed = '', status = 'absent';
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: const Text('Last 4 digits of roll numbers'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(
              autofocus: true,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(hintText: '1004, 1017, 1023'),
              onChanged: (v) => typed = v,
            ),
            const SizedBox(height: 12),
            SegmentedButton<String>(
              segments: const [ButtonSegment(value: 'absent', label: Text('Absent')), ButtonSegment(value: 'od', label: Text('OD')), ButtonSegment(value: 'present', label: Text('Present'))],
              selected: {status},
              onSelectionChanged: (v) => set(() => status = v.first),
            ),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
            TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Apply')),
          ],
        ),
      ),
    );
    if (ok != true || !mounted) return;
    final digits = typed.split(RegExp(r'[,\s]+')).where((d) => d.isNotEmpty).toSet();
    final bad = digits.where((d) => !RegExp(r'^\d{4}$').hasMatch(d)).firstOrNull;
    if (bad != null) return showSnack(context, '"$bad" is not a 4-digit number', error: true);
    bool matches(Map x) {
      final roll = '${x['rollNumber'] ?? ''}';
      return roll.length >= 4 && digits.contains(roll.substring(roll.length - 4));
    }

    if (!students.any(matches)) return showSnack(context, 'No matching students found', error: true);
    setState(() {
      for (final x in students) {
        final id = '${x['id']}';
        if (matches(x)) {
          _marks[id] = status;
        } else {
          _marks[id] ??= 'present';
        }
      }
    });
  }

  Widget _studentRow(Map<String, dynamic> x) {
    final id = '${x['id']}';
    final cur = _marks[id];
    final photo = '${x['photo'] ?? ''}';
    final name = '${x['firstName'] ?? ''} ${x['lastName'] ?? ''}'.trim();
    Widget chip(String v, String label, Color c) => Padding(
          padding: const EdgeInsets.only(left: 6),
          child: ChoiceChip(
            label: Text(label),
            selected: cur == v,
            showCheckmark: false,
            selectedColor: c,
            labelStyle: TextStyle(
                color: cur == v ? Colors.white : AppColors.maroon, fontWeight: FontWeight.w700, fontSize: 12),
            visualDensity: VisualDensity.compact,
            onSelected: _readOnly ? null : (_) => setState(() => _marks[id] = v),
          ),
        );
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      // one tap on the student flips present and absent; OD stays on its own button
      child: InkWell(
        onTap: _readOnly ? null : () => setState(() => _marks[id] = cur == 'present' ? 'absent' : 'present'),
        child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Row(children: [
          UserAvatar(path: photo.isEmpty || photo.contains('default') ? null : photo, name: name, size: 38),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14), maxLines: 1, overflow: TextOverflow.ellipsis),
              Text('${x['rollNumber'] ?? ''}', style: const TextStyle(color: AppColors.muted, fontSize: 12)),
            ]),
          ),
          chip('present', 'P', AppColors.success),
          chip('absent', 'A', AppColors.danger),
          chip('od', 'OD', AppColors.maroon),
        ]),
      ),
      ),
    );
  }
}
