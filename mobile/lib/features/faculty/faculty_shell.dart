import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/session.dart';
import '../../core/theme.dart';
import 'data.dart';

/// Bottom-navigation frame for the faculty portal.
class FacultyShell extends ConsumerWidget {
  final StatefulNavigationShell shell;
  const FacultyShell({super.key, required this.shell});

  static const _tabs = [
    (Icons.dashboard_outlined, Icons.dashboard, 'Home'),
    (Icons.fact_check_outlined, Icons.fact_check, 'Attendance'),
    (Icons.calendar_month_outlined, Icons.calendar_month, 'Timetable'),
    (Icons.groups_outlined, Icons.groups, 'Mentees'),
    (Icons.apps_outlined, Icons.apps, 'More'),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final unread = ref.watch(facultyUnreadProvider);
    // non-teaching staff see Home and More only (More leads to leave management)
    final shown = (ref.watch(sessionProvider).user?.supportStaff ?? false) ? const [0, 4] : const [0, 1, 2, 3, 4];
    final at = shown.indexOf(shell.currentIndex);
    return Scaffold(
      body: shell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: at < 0 ? 0 : at,
        onDestinationSelected: (i) => shell.goBranch(shown[i], initialLocation: shown[i] == shell.currentIndex),
        destinations: [
          for (final i in shown)
            NavigationDestination(
              icon: Badge(
                  isLabelVisible: i == 4 && unread > 0,
                  label: Text('$unread'),
                  child: Icon(_tabs[i].$1)),
              selectedIcon: Icon(_tabs[i].$2, color: AppColors.maroon),
              label: _tabs[i].$3,
            ),
        ],
      ),
    );
  }
}
