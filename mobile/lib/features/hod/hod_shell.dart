import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/session.dart';
import '../../core/theme.dart';

/// Bottom-navigation frame for the HOD portal.
class HodShell extends ConsumerWidget {
  final StatefulNavigationShell shell;
  const HodShell({super.key, required this.shell});

  static const _tabs = [
    (Icons.dashboard_outlined, Icons.dashboard, 'Home'),
    (Icons.task_alt_outlined, Icons.task_alt, 'Approvals'),
    (Icons.groups_outlined, Icons.groups, 'People'),
    (Icons.calendar_month_outlined, Icons.calendar_month, 'Timetable'),
    (Icons.apps_outlined, Icons.apps, 'More'),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // the Office Head leads support staff only: approvals and the More page
    final branches = ref.watch(sessionProvider).user?.supportStaff == true ? const [1, 4] : const [0, 1, 2, 3, 4];
    final at = branches.indexOf(shell.currentIndex);
    return Scaffold(
      body: shell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: at < 0 ? 0 : at,
        onDestinationSelected: (i) => shell.goBranch(branches[i], initialLocation: branches[i] == shell.currentIndex),
        destinations: [
          for (final b in branches)
            NavigationDestination(icon: Icon(_tabs[b].$1), selectedIcon: Icon(_tabs[b].$2, color: AppColors.maroon), label: _tabs[b].$3),
        ],
      ),
    );
  }
}
