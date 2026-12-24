import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../faculty/approvals_page.dart';
import '../faculty/data.dart' show hodStudentLeavesProvider, mentorLeavesProvider, studentCancellationsProvider;
import 'data.dart';
import '../staff/leave_forms.dart';

String _d(dynamic v) {
  final t = DateTime.tryParse('$v');
  return t == null ? '$v' : DateFormat('d MMM yyyy').format(t.toLocal());
}

/// The app theme makes filled buttons full width; these sit beside other things.
final _inline = FilledButton.styleFrom(minimumSize: const Size(96, 40));

Future<bool> _confirm(BuildContext context, String title) async =>
    await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(title),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('No')),
          TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Yes')),
        ],
      ),
    ) ==
    true;

Future<void> _run(BuildContext context, Future<void> Function() action, String done) async {
  try {
    await action();
    if (context.mounted) showSnack(context, done);
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
  }
}

/// Leave waiting on the signed-in person. [canDecide] is false for view-only accounts.
class LeaveApprovals extends ConsumerWidget {
  final bool canDecide;
  final String approved;
  const LeaveApprovals({super.key, this.canDecide = true, required this.approved});

  Future<void> _decide(BuildContext context, WidgetRef ref, Map<String, dynamic> l, String status) async {
    final verb = status == 'approved' ? 'Approve' : 'Reject';
    if (!await _confirm(context, '$verb leave for ${l['applicant']?['name']}?') || !context.mounted) return;
    await _run(context, () async {
      await Api.instance.put('/leave/${l['id']}/status', data: {'status': status});
      await ref.reload(pendingLeavesProvider);
    }, status == 'approved' ? approved : 'Leave rejected');
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    const muted = TextStyle(color: AppColors.muted, fontSize: 13);
    // the leave forms come first; requests an older app sent stay below until they are decided
    final forms = ref.watch(leaveFormQueueProvider).value ?? const [];
    return AsyncBody(
            value: ref.watch(pendingLeavesProvider),
            onRefresh: () {
              ref.invalidate(leaveFormQueueProvider);
              return ref.refresh(pendingLeavesProvider.future);
            },
            builder: (list) => list.isEmpty && forms.isEmpty
                ? const EmptyState(icon: Icons.task_alt, title: 'No leave waiting for you')
                : ListView(padding: const EdgeInsets.all(16), children: [
                    for (final f in forms) LeaveFormDecision(f),
                    for (final l in list)
                      SectionCard(
                        title: '${l['applicant']?['name']}',
                        subtitle: '${l['leaveType']} leave  •  ${'${l['totalDays']}'.replaceFirst(RegExp(r'\.0+$'), '')} day(s)',
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${_d(l['startDate'])} - ${_d(l['endDate'])}', style: muted),
                          const SizedBox(height: 6),
                          Text('${l['reason'] ?? ''}'),
                          if (l['substituteFaculty'] != null)
                            Text('Covered by ${l['substituteFaculty']['Name']}', style: muted),
                          if (canDecide)
                            Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                            TextButton(
                                onPressed: () => _decide(context, ref, l, 'rejected'),
                                child: const Text('Reject', style: TextStyle(color: AppColors.danger))),
                            const SizedBox(width: 8),
                            FilledButton(
                                style: _inline,
                                onPressed: () => _decide(context, ref, l, 'approved'),
                                child: const Text('Approve')),
                          ]),
                        ]),
                      ),
                  ]),
          );
  }
}

class PrincipalApprovalsPage extends ConsumerWidget {
  const PrincipalApprovalsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => DefaultTabController(
        length: 3,
        child: Scaffold(
          appBar: AppBar(title: const Text('Leave approvals'), bottom: const TabBar(tabs: [Tab(text: 'Waiting'), Tab(text: 'Approved'), Tab(text: 'Rejected')])),
          body: TabBarView(children: [
            LeaveApprovals(
              canDecide: !(ref.watch(sessionProvider).user?.isReadOnlyPrincipal ?? false),
              approved: 'Leave approved',
            ),
            const ApprovedByMe(),
            const ApprovedByMe(studentStages: 'rejected'),
          ]),
        ),
      );
}

class HodApprovalsPage extends ConsumerWidget {
  const HodApprovalsPage({super.key});

  Future<void> _approveAttendance(BuildContext context, WidgetRef ref, Map<String, dynamic> s, String date) async {
    await _run(context, () async {
      await Api.instance.post('/attendance/approve-session', data: {
        'classId': s['classId'],
        'subjectId': s['subjectId'],
        'attendanceDate': date,
        'periodSlotId': s['periodSlotId'],
      });
      await ref.reload(dayMonitorProvider);
    }, 'Attendance approved');
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return DefaultTabController(
      length: 7,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Approvals'),
          bottom: const TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [Tab(text: 'Staff leave'), Tab(text: 'Student leave'), Tab(text: 'Cancel requests'), Tab(text: 'All student requests'), Tab(text: 'Mentees\' leave'), Tab(text: 'Attendance'), Tab(text: 'Approved')]),
        ),
        body: TabBarView(children: [
          const LeaveApprovals(approved: 'Approved and sent on for final approval'),
          studentLeaveQueue(hodStudentLeavesProvider, 'dept-admin'),
          studentLeaveQueue(studentCancellationsProvider, 'cancellation'),
          const ApprovedByMe(studentStages: 'department'),
          studentLeaveQueue(mentorLeavesProvider, 'mentor'),
          AsyncBody(
            value: ref.watch(dayMonitorProvider),
            onRefresh: () => ref.reload(dayMonitorProvider),
            builder: (m) {
              final slots = [for (final s in (m['slots'] as List? ?? [])) Map<String, dynamic>.from(s as Map)];
              if (slots.isEmpty) return const EmptyState(icon: Icons.event_available, title: 'No classes today');
              // Waiting for approval first, then not marked, then done
              int rank(Map s) => s['status'] == 'approved' ? 2 : s['status'] == 'pending' ? 1 : 0;
              slots.sort((a, b) => rank(a) != rank(b) ? rank(a) - rank(b) : '${a['startTime']}'.compareTo('${b['startTime']}'));
              return ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: slots.length,
                itemBuilder: (_, i) {
                  final s = slots[i];
                  return Card(
                    child: ListTile(
                      title: Text('${s['className']}  •  ${s['periodLabel']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text('${s['subjectName']}\n${s['facultyName'] ?? ''}'
                          '${rank(s) == 1 ? '' : '  •  ${s['presentCount']} present, ${s['absentCount']} absent'}'),
                      trailing: switch (rank(s)) {
                        0 => FilledButton(style: _inline, onPressed: () => _approveAttendance(context, ref, s, '${m['date']}'), child: const Text('Approve')),
                        1 => const StatusChip('not marked'),
                        _ => const StatusChip('approved'),
                      },
                    ),
                  );
                },
              );
            },
          ),
          const ApprovedByMe(studentStages: 'dept-admin,mentor,class-incharge'),
        ]),
      ),
    );
  }
}
