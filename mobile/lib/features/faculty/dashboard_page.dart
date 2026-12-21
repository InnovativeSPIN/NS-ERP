import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

class FacultyDashboardPage extends ConsumerWidget {
  const FacultyDashboardPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(sessionProvider).user!;
    final support = user.supportStaff; // no classes or subjects
    final today = DateFormat('yyyy-MM-dd').format(DateTime.now());
    final classes = ref.watch(dayClassesProvider(today));
    final mentees = ref.watch(menteesProvider);
    final leaves = ref.watch(myLeavesProvider);
    final subjects = ref.watch(subjectsProvider);
    final unread = ref.watch(facultyUnreadProvider);
    final hour = DateTime.now().hour;
    final greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

    Future<void> refresh() async {
      await Future.wait([
        ref.reload(dayClassesProvider(today)),
        ref.reload(menteesProvider),
        ref.reload(myLeavesProvider),
        ref.reload(subjectsProvider),
        ref.reload(facultyNotificationsProvider),
      ]);
    }

    final pendingLeaves = (leaves.value ?? []).where((l) => '${l['status']}'.toLowerCase().contains('pending')).length;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Home'),
        actions: [
          IconButton(
            onPressed: () => context.push('/faculty/notifications'),
            icon: Badge(isLabelVisible: unread > 0, label: Text('$unread'), child: const Icon(Icons.notifications_outlined)),
          ),
        ],
      ),
      body: RefreshIndicator(
        color: AppColors.maroon,
        onRefresh: refresh,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Row(children: [
            UserAvatar(path: user.avatar, name: user.name, size: 52),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(greet, style: const TextStyle(color: AppColors.muted)),
                Text(user.name, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
              ]),
            ),
          ]),
          const SizedBox(height: 16),
          SizedBox(height: 40 + MediaQuery.textScalerOf(context).scale(64), child: Row(children: [
            if (!support) ...[
              Expanded(child: StatTile(label: 'Classes today', value: classes.value == null ? '–' : '${classes.value!.slots.length}', icon: Icons.class_outlined, filled: true)),
              const SizedBox(width: 10),
            ],
            Expanded(child: StatTile(label: 'Mentees', value: mentees.value == null ? '–' : '${mentees.value!.length}', icon: Icons.groups_outlined)),
            const SizedBox(width: 10),
            Expanded(child: StatTile(label: 'Leave pending', value: '$pendingLeaves', icon: Icons.event_busy_outlined)),
          ])),
          if (!support) ...[
          const SizedBox(height: 16),
          SectionCard(
            title: "Today's classes",
            icon: Icons.today_outlined,
            child: classes.when(
              loading: () => const Padding(padding: EdgeInsets.all(12), child: Center(child: CircularProgressIndicator(color: AppColors.maroon))),
              error: (e, _) => Text('$e', style: const TextStyle(color: AppColors.muted)),
              data: (d) => d.slots.isEmpty
                  ? const Text('No classes today.', style: TextStyle(color: AppColors.muted))
                  : Column(children: [
                      for (final s in d.slots)
                        ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          leading: CircleAvatar(
                              radius: 16,
                              backgroundColor: AppColors.beigeLight,
                              child: Text('${s['periodLabel']}', style: const TextStyle(color: AppColors.maroon, fontWeight: FontWeight.w800, fontSize: 12))),
                          title: Text('${s['subjectName']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text('${s['className']}'),
                          trailing: TextButton(
                            onPressed: () => context.push('/faculty/attendance/mark', extra: {
                              'slot': s,
                              'date': today,
                              'students': d.studentsByClass['${s['classSectionId']}'] ?? [],
                            }),
                            child: const Text('Attendance'),
                          ),
                        ),
                    ]),
            ),
          ),
          const SizedBox(height: 12),
          SectionCard(
            title: 'My subjects',
            icon: Icons.menu_book_outlined,
            child: subjects.when(
              loading: () => const SizedBox(height: 24),
              error: (e, _) => Text('$e', style: const TextStyle(color: AppColors.muted)),
              data: (list) => list.isEmpty
                  ? const Text('No subjects assigned yet.', style: TextStyle(color: AppColors.muted))
                  : Column(children: [
                      for (final s in list)
                        ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          title: Text('${s['subject']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                          subtitle: Text('${s['program']}  •  Sem ${s['semester']}'),
                          trailing: StatusChip(s['category'] == 'P' ? 'Lab' : 'Theory'),
                        ),
                    ]),
            ),
          ),
          ],
        ]),
      ),
    );
  }
}
