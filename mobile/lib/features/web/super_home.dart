/// Super admin's home: the website's sidebar as a menu.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/resource.dart';
import '../../core/session.dart';
import '../staff/leave_forms.dart' show LeaveOfficePage;
import 'screens.dart';
import 'super_dashboard.dart';

class SuperHome extends ConsumerWidget {
  const SuperHome({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: Text(ref.watch(sessionProvider).user?.name ?? 'Super Admin')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          const SuperDashboard(),
          const SizedBox(height: 12),
          MenuList(superMenu),
          if (RegExp(r'^super[-_ ]?admin$').hasMatch(ref.watch(sessionProvider).user?.role ?? ''))
            Card(
              child: Column(children: [
                for (final (i, icon, title) in const [(0, Icons.event_busy_outlined, 'Cancellation Requests'), (1, Icons.account_balance_wallet_outlined, 'Leave Accounts')])
                  ListTile(
                    leading: Icon(icon),
                    title: Text(title),
                    subtitle: const Text('Leave Management'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => LeaveOfficePage(superAdmin: true, tab: i))),
                  ),
              ]),
            ),
          if (RegExp(r'^super[-_ ]?admin$').hasMatch(ref.watch(sessionProvider).user?.role ?? '')) MenuList(hourReportMenu),
          const SizedBox(height: 12),
          Card(
            child: ListTile(
              leading: const Icon(Icons.grading_outlined),
              title: const Text('Publish Internal Marks'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => context.push('/exam'),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: ListTile(
              leading: const Icon(Icons.smart_toy_outlined),
              title: const Text('Feedback'),
              subtitle: const Text('Sent through ispin'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => context.push('/super/feedback'),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Column(children: [
              ListTile(leading: const Icon(Icons.person_outline), title: const Text('My Profile'), onTap: () => context.push('/account/profile')),
              ListTile(leading: const Icon(Icons.lock_outline), title: const Text('Change Password'), onTap: () => context.push('/account/change-password')),
              ListTile(leading: const Icon(Icons.logout), title: const Text('Log out'), onTap: () => ref.read(sessionProvider.notifier).logout()),
            ]),
          ),
        ]),
      );
}
