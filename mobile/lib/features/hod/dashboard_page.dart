import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../faculty/data.dart';
import '../staff/leave_forms.dart' show leaveFormQueueProvider;
import 'data.dart';

class HodDashboardPage extends ConsumerWidget {
  const HodDashboardPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(sessionProvider).user!;
    final students = ref.watch(hodStudentsProvider);
    final faculty = ref.watch(hodFacultyProvider);
    final leaves = ref.watch(pendingLeavesProvider);
    final forms = ref.watch(leaveFormQueueProvider);
    final monitor = ref.watch(dayMonitorProvider);
    final live = ref.watch(liveClassesProvider);
    final unread = ref.watch(facultyUnreadProvider);
    final summary = (monitor.value?['summary'] as Map?) ?? const {};
    String count(AsyncValue<List> v) => v.value == null ? '–' : '${v.value!.length}';
    const muted = TextStyle(color: AppColors.muted);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Home'),
        actions: [
          IconButton(
            onPressed: () => context.push('/faculty/notifications'),
            icon: Badge(
                isLabelVisible: unread > 0,
                label: Text('$unread'),
                child: const Icon(Icons.notifications_outlined)),
          ),
        ],
      ),
      body: RefreshIndicator(
        color: AppColors.maroon,
        onRefresh: () => Future.wait([
          ref.reload(hodStudentsProvider),
          ref.reload(hodFacultyProvider),
          ref.reload(pendingLeavesProvider),
          ref.reload(leaveFormQueueProvider),
          ref.reload(dayMonitorProvider),
          ref.reload(liveClassesProvider),
        ]),
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Row(children: [
            UserAvatar(path: user.avatar, name: user.name, size: 52),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('HOD  •  ${user.department ?? ''}', style: muted),
                Text(user.name, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
              ]),
            ),
          ]),
          const SizedBox(height: 16),
          SizedBox(
            height: 40 + MediaQuery.textScalerOf(context).scale(64),
            child: Row(children: [
              Expanded(child: StatTile(label: 'Students', value: count(students), icon: Icons.school_outlined, filled: true)),
              const SizedBox(width: 10),
              Expanded(child: StatTile(label: 'Staff', value: count(faculty), icon: Icons.badge_outlined)),
              const SizedBox(width: 10),
              Expanded(child: StatTile(label: 'Leave pending', value: leaves.value == null || forms.value == null ? '–' : '${leaves.value!.length + forms.value!.length}', icon: Icons.event_busy_outlined)),
            ]),
          ),
          const SizedBox(height: 16),
          SectionCard(
            title: 'Live classes now',
            icon: Icons.sensors,
            child: live.when(
              loading: () => const SizedBox(height: 24),
              error: (e, _) => Text('$e', style: muted),
              data: (list) => list.isEmpty
                  ? const Text('No class is running right now.', style: muted)
                  : Column(children: [
                      for (final c in list)
                        ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          leading: const Icon(Icons.circle, size: 10, color: AppColors.success),
                          title: Text('${c['className']}  •  ${c['subject']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text('${c['faculty'] ?? ''}'),
                        ),
                    ]),
            ),
          ),
          const SizedBox(height: 12),
          SectionCard(
            title: 'Attendance today',
            icon: Icons.fact_check_outlined,
            child: monitor.when(
              loading: () => const SizedBox(height: 24),
              error: (e, _) => Text('$e', style: muted),
              data: (_) => Text(
                  (summary['totalScheduled'] ?? 0) == 0
                      ? 'No classes scheduled today.'
                      : '${summary['marked']} of ${summary['totalScheduled']} periods marked  •  ${summary['approved']} approved',
                  style: muted),
            ),
          ),
        ]),
      ),
    );
  }
}
