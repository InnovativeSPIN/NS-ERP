import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/resource.dart' show openPdf;
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';
import 'leave_plan.dart';

const _types = ['Casual', 'Medical', 'On-Duty', 'Earned', 'Personal', 'Comp-Off', 'Maternity'];

String _d(dynamic v) {
  final t = DateTime.tryParse('$v');
  return t == null ? '$v' : DateFormat('d MMM yyyy').format(t.toLocal());
}

class FacultyLeavePage extends ConsumerWidget {
  const FacultyLeavePage({super.key});

  Future<void> _cancel(BuildContext context, WidgetRef ref, dynamic id) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Cancel this leave request?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('No')),
          TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Yes, cancel')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await Api.instance.put('/leave/$id/cancel');
      await ref.reload(myLeavesProvider);
      await ref.reload(leaveBalanceProvider);
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bal = ref.watch(leaveBalanceProvider);
    final leaves = ref.watch(myLeavesProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Leave')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          final sent = await showModalBottomSheet<bool>(
            context: context,
            isScrollControlled: true,
            showDragHandle: true,
            builder: (_) => const _ApplySheet(),
          );
          if (sent == true) {
            await ref.reload(myLeavesProvider);
            await ref.reload(leaveBalanceProvider);
          }
        },
        icon: const Icon(Icons.add),
        label: const Text('Apply'),
      ),
      body: AsyncBody(
        value: leaves,
        onRefresh: () async {
          await ref.reload(myLeavesProvider);
          await ref.reload(leaveBalanceProvider);
        },
        builder: (rows) => ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 96), children: [
          SizedBox(
            height: 40 + MediaQuery.textScalerOf(context).scale(64),
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                for (final e in (bal.value ?? {}).entries)
                  if (e.value is Map && (e.value['total_allowed'] ?? 0) > 0)
                    Padding(
                      padding: const EdgeInsets.only(right: 10),
                      child: SizedBox(
                        width: 120,
                        child: StatTile(label: '${e.key} left', value: '${e.value['remaining_leaves']}/${e.value['total_allowed']}', icon: Icons.event_available_outlined),
                      ),
                    ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            icon: const Icon(Icons.people_alt_outlined),
            label: const Text('Plan substitutes for my classes, then apply'),
            onPressed: () async {
              await Navigator.of(context).push(MaterialPageRoute(builder: (_) => const LeavePlanPage()));
              ref.invalidate(myLeavesProvider);
              ref.invalidate(leaveBalanceProvider);
            },
          ),
          const SizedBox(height: 12),
          if (rows.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 60),
              child: Column(children: [
                Icon(Icons.event_busy_outlined, size: 56, color: AppColors.gold),
                SizedBox(height: 12),
                Text('No leave requests yet',
                    style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.maroon)),
              ]),
            )
          else
            for (final l in rows)
              Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Expanded(child: Text('${l['leaveType']} leave', style: const TextStyle(fontWeight: FontWeight.w800))),
                      StatusChip('${l['status']}'),
                    ]),
                    const SizedBox(height: 4),
                    Text('${_d(l['startDate'])} - ${_d(l['endDate'])}  •  ${'${l['totalDays']}'.replaceFirst(RegExp(r'\.0+$'), '')} day(s)',
                        style: const TextStyle(color: AppColors.muted, fontSize: 13)),
                    if ('${l['reason'] ?? ''}'.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text('${l['reason']}'),
                    ],
                    TextButton.icon(
                        icon: const Icon(Icons.download_outlined, size: 18), label: const Text('Download report'), onPressed: () => leaveReport(context, l)),
                    if ('${l['status']}'.toLowerCase().contains('pending'))
                      Align(
                        alignment: Alignment.centerRight,
                        child: TextButton(onPressed: () => _cancel(context, ref, l['id']), child: const Text('Cancel request')),
                      ),
                  ]),
                ),
              ),
        ]),
      ),
    );
  }
}

/// The website's "Leave Application Report" PDF.
Future<void> leaveReport(BuildContext context, Map l) => openPdf(context, 'Leave Application Report', {
      'applicantName': l['applicantName'] ?? (l['applicant'] as Map?)?['name'] ?? (l['applicant'] as Map?)?['Name'],
      'leaveType': l['leaveType'],
      'status': l['status'],
      'startDate': _d(l['startDate']),
      'endDate': _d(l['endDate']),
      'totalDays': l['totalDays'],
      'reason': l['reason'],
      'substituteFaculty': l['reassignFacultyName'] ?? l['substituteFacultyName'] ?? (l['substituteFaculty'] as Map?)?['Name'],
      'approverRemarks': l['approvalRemarks'],
      'applicationDate': _d(l['createdAt']),
    }..removeWhere((k, v) => v == null || '$v'.isEmpty));

/// Leave the HOD has already approved, each with its report.
class ApprovedLeavesPage extends StatelessWidget {
  const ApprovedLeavesPage({super.key});

  Future<List<Map>> _load() async => [
        for (final status in ['hod_approved', 'approved'])
          ...(await Api.instance.data('/leave', query: {'status': status}) as List? ?? []).cast<Map>()
      ];

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Approved Leaves')),
        body: FutureBuilder<List<Map>>(
          future: _load(),
          builder: (context, snap) {
            if (snap.hasError) return Center(child: Text('${snap.error}'));
            if (!snap.hasData) return const Center(child: CircularProgressIndicator());
            if (snap.data!.isEmpty) return const Center(child: Text('No approved leave'));
            return ListView(children: [
              for (final l in snap.data!)
                ListTile(
                  title: Text('${l['applicantName'] ?? (l['applicant'] as Map?)?['name'] ?? ''}  •  ${l['leaveType']}'),
                  subtitle: Text('${_d(l['startDate'])} - ${_d(l['endDate'])}'),
                  trailing: IconButton(tooltip: 'Download report', icon: const Icon(Icons.download_outlined), onPressed: () => leaveReport(context, l)),
                ),
            ]);
          },
        ),
      );
}

class _ApplySheet extends ConsumerStatefulWidget {
  const _ApplySheet();
  @override
  ConsumerState<_ApplySheet> createState() => _ApplyState();
}

class _ApplyState extends ConsumerState<_ApplySheet> {
  String? _type;
  DateTime? _from, _to;
  String? _cover;
  final _reason = TextEditingController(), _load = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _reason.dispose();
    _load.dispose();
    super.dispose();
  }

  Future<void> _date(bool from) async {
    final d = await showDatePicker(
        context: context,
        initialDate: (from ? _from : _to) ?? DateTime.now(),
        firstDate: DateTime.now().subtract(const Duration(days: 30)),
        lastDate: DateTime.now().add(const Duration(days: 365)));
    if (d != null) setState(() => from ? _from = d : _to = d);
  }

  Future<void> _submit() async {
    if (_type == null || _from == null || _to == null || _reason.text.trim().isEmpty) {
      setState(() => _error = 'Please fill the leave type, both dates and the reason.');
      return;
    }
    if (_to!.isBefore(_from!)) {
      setState(() => _error = 'The end date cannot be before the start date.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final f = DateFormat('yyyy-MM-dd');
      await Api.instance.postForm(
        '/leave',
        FormData.fromMap({
          'leaveType': _type,
          'startDate': f.format(_from!),
          'endDate': f.format(_to!),
          'reason': _reason.text.trim(),
          'loadAssign': _load.text.trim(),
          if (_cover != null) 'reassignFacultyId': _cover,
        }),
      );
      if (mounted) {
        Navigator.pop(context, true);
        showSnack(context, 'Leave request sent to your HOD');
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colleagues = ref.watch(colleaguesProvider).value ?? [];
    Widget dateBtn(String label, DateTime? v, bool from) => Expanded(
          child: OutlinedButton.icon(
            onPressed: () => _date(from),
            icon: const Icon(Icons.event, size: 18),
            label: Text(v == null ? label : DateFormat('d MMM yyyy').format(v)),
          ),
        );
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.viewInsetsOf(context).bottom + 20),
      child: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Apply for leave', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
          const SizedBox(height: 14),
          DropdownButtonFormField<String>(
            initialValue: _type,
            decoration: const InputDecoration(labelText: 'Leave type'),
            items: [for (final t in _types) DropdownMenuItem(value: t, child: Text(t))],
            onChanged: (v) => setState(() => _type = v),
          ),
          const SizedBox(height: 12),
          Row(children: [dateBtn('From', _from, true), const SizedBox(width: 10), dateBtn('To', _to, false)]),
          const SizedBox(height: 12),
          TextField(controller: _reason, maxLines: 2, decoration: const InputDecoration(labelText: 'Reason')),
          const SizedBox(height: 12),
          TextField(controller: _load, maxLines: 2, decoration: const InputDecoration(labelText: 'How your classes will be handled (optional)')),
          if (colleagues.isNotEmpty) ...[
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: _cover,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Colleague to cover your classes (optional)'),
              items: [
                for (final c in colleagues)
                  DropdownMenuItem(value: '${c['faculty_id']}', child: Text('${c['Name']}', overflow: TextOverflow.ellipsis)),
              ],
              onChanged: (v) => setState(() => _cover = v),
            ),
          ],
          if (_error != null) ...[
            const SizedBox(height: 10),
            Text(_error!, style: const TextStyle(color: AppColors.danger)),
          ],
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _busy ? null : _submit,
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
            child: _busy
                ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Text('Send request'),
          ),
        ]),
      ),
    );
  }
}
