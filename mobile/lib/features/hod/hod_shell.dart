import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';

/// Bottom-navigation frame for the HOD portal.
class HodShell extends StatelessWidget {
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
  Widget build(BuildContext context) => Scaffold(
        body: shell,
        bottomNavigationBar: NavigationBar(
          selectedIndex: shell.currentIndex,
          onDestinationSelected: (i) => shell.goBranch(i, initialLocation: i == shell.currentIndex),
          destinations: [
            for (final t in _tabs)
              NavigationDestination(
                  icon: Icon(t.$1), selectedIcon: Icon(t.$2, color: AppColors.maroon), label: t.$3),
          ],
        ),
      );
}
