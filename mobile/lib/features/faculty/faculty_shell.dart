import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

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
    return Scaffold(
      body: shell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: shell.currentIndex,
        onDestinationSelected: (i) => shell.goBranch(i, initialLocation: i == shell.currentIndex),
        destinations: [
          for (var i = 0; i < _tabs.length; i++)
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
