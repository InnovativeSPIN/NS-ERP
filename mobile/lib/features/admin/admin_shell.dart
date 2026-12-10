import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';

typedef AdminTab = (IconData, IconData, String);

const principalTabs = <AdminTab>[
  (Icons.dashboard_outlined, Icons.dashboard, 'Home'),
  (Icons.fact_check_outlined, Icons.fact_check, 'Attendance'),
  (Icons.groups_outlined, Icons.groups, 'People'),
  (Icons.task_alt_outlined, Icons.task_alt, 'Approvals'),
  (Icons.apps_outlined, Icons.apps, 'More'),
];

const academicTabs = <AdminTab>[
  (Icons.dashboard_outlined, Icons.dashboard, 'Home'),
  (Icons.groups_outlined, Icons.groups, 'People'),
  (Icons.apartment_outlined, Icons.apartment, 'Departments'),
  (Icons.apps_outlined, Icons.apps, 'More'),
];

/// Bottom-navigation frame for the Principal and Academic admin portals.
class AdminShell extends StatelessWidget {
  final StatefulNavigationShell shell;
  final List<AdminTab> tabs;
  const AdminShell({super.key, required this.shell, required this.tabs});

  @override
  Widget build(BuildContext context) => Scaffold(
        body: shell,
        bottomNavigationBar: NavigationBar(
          selectedIndex: shell.currentIndex,
          onDestinationSelected: (i) => shell.goBranch(i, initialLocation: i == shell.currentIndex),
          destinations: [
            for (final t in tabs)
              NavigationDestination(
                  icon: Icon(t.$1), selectedIcon: Icon(t.$2, color: AppColors.maroon), label: t.$3),
          ],
        ),
      );
}
