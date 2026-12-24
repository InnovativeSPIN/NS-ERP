import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../../core/upload_bar.dart';
import '../staff/leave_forms.dart' show StudentLeaveButtons;
import 'data.dart';

const _subTypes = {
  'Casual': ['Personal', 'Family Event', 'Travel', 'Other'],
  'Medical': ['Sick', 'Hospitalization', 'Medical Checkup'],
  'On-Duty': ['Academic', 'Sports', 'Cultural', 'Other'],
  'Special': ['Semester Exams', 'Supplementary', 'Emergency'],
  'Other': ['Emergency', 'Other Reason'],
};

String _date(dynamic v) {
  final d = DateTime.tryParse('$v');
  return d == null ? '-' : DateFormat('d MMM yyyy').format(d.toLocal());
}

class LeavePage extends ConsumerWidget {
  const LeavePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final leaves = ref.watch(leavesProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Leave')),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: AppColors.maroon,
        foregroundColor: Colors.white,
        icon: const Icon(Icons.add),
        label: const Text('Apply'),
        onPressed: () async {
          final done = await showModalBottomSheet<bool>(
            context: context,
            isScrollControlled: true,
            backgroundColor: AppColors.background,
            shape: const RoundedRectangleBorder(
                borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
            builder: (_) => const _ApplySheet(),
          );
          if (done == true) await ref.reload(leavesProvider);
        },
      ),
      body: AsyncBody(
        value: leaves,
        onRefresh: () => ref.reload(leavesProvider),
        builder: (rows) {
          if (rows.isEmpty) {
            return const EmptyState(
                icon: Icons.event_available_outlined,
                title: 'No leave applications',
                subtitle: 'Tap Apply to submit one.');
          }
          return ListView.separated(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 90),
            itemCount: rows.length,
            separatorBuilder: (_, __) => const SizedBox(height: 12),
            itemBuilder: (_, i) => _LeaveCard(l: rows[i]),
          );
        },
      ),
    );
  }
}

class _LeaveCard extends ConsumerWidget {
  final Map<String, dynamic> l;
  const _LeaveCard({required this.l});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = '${l['overall_status'] ?? 'pending'}';
    final canWithdraw = status.toLowerCase() == 'pending';
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
              child: Text('${l['leaveType'] ?? ''} • ${l['leaveSubType'] ?? ''}',
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15))),
          StatusChip(status),
        ]),
        const SizedBox(height: 6),
        Text('${_date(l['startDate'])} → ${_date(l['endDate'])}  (${l['totalDays'] ?? '-'} days)',
            style: const TextStyle(color: AppColors.muted, fontSize: 13)),
        const SizedBox(height: 6),
        Text('Reason: ${l['reason'] ?? ''}'),
        const SizedBox(height: 10),
        Wrap(spacing: 8, children: [
          if (l['mentor_id'] != null) _stage('Mentor', '${l['mentor_approval_status'] ?? ''}'),
          _stage('Class Incharge', '${l['class_incharge_approval_status'] ?? ''}'),
          _stage('HOD', '${l['department_admin_approval_status'] ?? ''}'),
        ]),
        for (final r in [l['mentor_remarks'], l['class_incharge_remarks'], l['department_admin_remarks']])
          if (r != null && '$r'.isNotEmpty)
            Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text('Remark: $r',
                    style: const TextStyle(fontSize: 12, color: AppColors.muted))),
        if (l['cancel_status'] == 'requested')
          Text('Waiting for the HOD to cancel this leave. Your reason: ${l['cancel_reason']}', style: const TextStyle(fontWeight: FontWeight.w600)),
        if (l['cancel_status'] == 'approved') Text('Your request was accepted. Your leave is cancelled by the HOD. Your reason: ${l['cancel_reason']}', style: const TextStyle(color: Colors.green, fontWeight: FontWeight.w700)),
        if (status == 'cancelled' && l['cancel_status'] == null && '${l['cancel_remarks'] ?? ''}'.isNotEmpty) Text('Cancelled: ${l['cancel_remarks']}', style: const TextStyle(color: AppColors.danger)),
        if (l['cancel_status'] == 'refused')
          Text('The HOD did not cancel this leave: ${l['cancel_remarks']}', style: const TextStyle(color: AppColors.danger)),
        StudentLeaveButtons(id: l['id'], document: l['attachment'], approved: status == 'approved'),
        if (status == 'approved' && l['cancel_status'] != 'requested' && '${l['endDate']}'.compareTo(DateFormat('yyyy-MM-dd').format(DateTime.now())) >= 0)
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              onPressed: () => _askToCancel(context, ref),
              child: const Text('Ask HOD to cancel', style: TextStyle(color: AppColors.danger)),
            ),
          ),
        if (canWithdraw)
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              onPressed: () async {
                try {
                  await Api.instance.delete('/student-leaves/approvals/${l['id']}/withdraw');
                  await ref.reload(leavesProvider);
                } on ApiException catch (e) {
                  if (context.mounted) showSnack(context, e.message, error: true);
                }
              },
              child: const Text('Withdraw', style: TextStyle(color: AppColors.danger)),
            ),
          ),
      ]),
    );
  }

  /// An approved leave is cancelled by the HOD, so the student asks and says why.
  Future<void> _askToCancel(BuildContext context, WidgetRef ref) async {
    var text = '';
    final reason = await showDialog<String>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Ask the HOD to cancel this leave?'),
        content: TextField(autofocus: true, maxLines: 3, maxLength: 500, decoration: const InputDecoration(labelText: 'Reason *'), onChanged: (v) => text = v),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c), child: const Text('No')),
          TextButton(onPressed: () => text.trim().isEmpty ? null : Navigator.pop(c, text.trim()), child: const Text('Send')),
        ],
      ),
    );
    if (reason == null) return;
    try {
      await Api.instance.post('/student-leaves/approvals/${l['id']}/cancel-request', data: {'reason': reason});
      await ref.reload(leavesProvider);
      if (context.mounted) showSnack(context, 'Sent to your HOD. The leave stays approved until then.');
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    }
  }

  Widget _stage(String who, String s) => Chip(
        visualDensity: VisualDensity.compact,
        label: Text('$who: ${s.isEmpty ? 'n/a' : s}', style: const TextStyle(fontSize: 11)),
      );
}

class _ApplySheet extends StatefulWidget {
  const _ApplySheet();
  @override
  State<_ApplySheet> createState() => _ApplySheetState();
}

class _ApplySheetState extends State<_ApplySheet> {
  String? _type, _sub;
  DateTime? _from, _to;
  final _reason = TextEditingController();
  PlatformFile? _file;
  double? _sent;
  bool _busy = false;
  String? _error;

  int get _days => (_from == null || _to == null) ? 0 : _to!.difference(_from!).inDays + 1;

  Future<void> _pick(bool start) async {
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      initialDate: (start ? _from : _to) ?? now,
      // a leave that is already over cannot be approved
      firstDate: DateTime(now.year, now.month, now.day),
      lastDate: now.add(const Duration(days: 365)),
    );
    if (d == null) return;
    setState(() {
      if (start) {
        _from = d;
        if (_to != null && _to!.isBefore(d)) _to = d;
      } else {
        _to = d;
      }
    });
  }

  Future<void> _submit() async {
    if (_type == null || _sub == null || _from == null || _to == null || _reason.text.trim().isEmpty) {
      setState(() => _error = 'Fill in every field.');
      return;
    }
    if (_to!.isBefore(_from!)) {
      setState(() => _error = 'The end date is before the start date.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final fmt = DateFormat('yyyy-MM-dd');
      final form = FormData.fromMap({
        'leaveType': _type,
        'leaveSubType': _sub,
        'startDate': fmt.format(_from!),
        'endDate': fmt.format(_to!),
        'totalDays': '$_days',
        'reason': _reason.text.trim(),
        if (_file?.path != null)
          'attachment': await MultipartFile.fromFile(_file!.path!, filename: _file!.name),
      });
      await Api.instance.postForm('/student-leaves/approvals/submit', form, onSend: (sent, total) {
        if (mounted && _file != null && total > 0) setState(() => _sent = sent / total);
      });
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _sent = null;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Apply for leave',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: AppColors.maroon)),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            initialValue: _type,
            decoration: const InputDecoration(labelText: 'Leave type'),
            items: [for (final t in _subTypes.keys) DropdownMenuItem(value: t, child: Text(t))],
            onChanged: (v) => setState(() {
              _type = v;
              _sub = null;
            }),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            key: ValueKey(_type),
            initialValue: _sub,
            decoration: const InputDecoration(labelText: 'Reason category'),
            items: [
              for (final t in (_subTypes[_type] ?? const <String>[]))
                DropdownMenuItem(value: t, child: Text(t))
            ],
            onChanged: (v) => setState(() => _sub = v),
          ),
          const SizedBox(height: 12),
          const Text('Goes to your mentor, then your class incharge, then the HOD.', style: TextStyle(color: AppColors.muted, fontSize: 13)),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: _dateBtn('From', _from, () => _pick(true))),
            const SizedBox(width: 10),
            Expanded(child: _dateBtn('To', _to, () => _pick(false))),
          ]),
          if (_days > 0)
            Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text('$_days day${_days > 1 ? 's' : ''}',
                    style: const TextStyle(color: AppColors.muted))),
          const SizedBox(height: 12),
          TextField(
              controller: _reason,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Reason')),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: _busy ? null : () async {
              final r = await FilePicker.pickFiles(
                  type: FileType.custom, allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png']);
              if (r.isNotEmpty) setState(() => _file = r.first);
            },
            icon: const Icon(Icons.attach_file),
            label: Text(_file?.name ?? 'Attach document (optional)', overflow: TextOverflow.ellipsis),
          ),
          if (_file != null) UploadBar(name: _file!.name, sent: _sent),
          if (_error != null)
            Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Text(_error!, style: const TextStyle(color: AppColors.danger))),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _busy ? null : _submit,
            child: _busy
                ? const SizedBox(
                    width: 22,
                    height: 22,
                    child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                : const Text('Submit application'),
          ),
        ]),
      ),
    );
  }

  Widget _dateBtn(String l, DateTime? d, VoidCallback onTap) => OutlinedButton(
        onPressed: onTap,
        style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(52),
            alignment: Alignment.centerLeft,
            foregroundColor: AppColors.maroon),
        child: Text(d == null ? l : '$l: ${DateFormat('d MMM').format(d)}'),
      );
}
