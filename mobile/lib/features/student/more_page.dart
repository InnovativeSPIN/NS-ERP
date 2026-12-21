import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/resource.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

class MorePage extends ConsumerWidget {
  const MorePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(sessionProvider).user!;
    final unread = ref.watch(unreadCountProvider);
    final items = <(IconData, String, String, int)>[
      (Icons.person_outline, 'My Profile', '/student/profile', 0),
      (Icons.family_restroom_outlined, 'Family & References', '/student/family', 0),
      (Icons.notifications_outlined, 'Notifications', '/student/notifications', unread),
      (Icons.campaign_outlined, 'Announcements', '/student/announcements', 0),
      (Icons.trending_up, 'Performance', '/student/performance', 0),
      (Icons.menu_book_outlined, 'Syllabus', '/student/syllabus', 0),
      (Icons.event_busy_outlined, 'Leave', '/student/leave', 0),
      (Icons.question_answer_outlined, 'My Queries', '/student/queries', 0),
      (Icons.folder_special_outlined, 'Portfolio', '/student/portfolio', 0),
      (Icons.gavel_outlined, 'Disciplinary Record', '/student/disciplinary', 0),
      (Icons.lock_outline, 'Change Password', '/student/change-password', 0),
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('More')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              UserAvatar(path: user.avatar, name: user.name, size: 56),
              const SizedBox(width: 14),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(user.name,
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  Text('${user.rollNo ?? ''}  •  ${user.department ?? ''}',
                      style: const TextStyle(color: AppColors.muted, fontSize: 13)),
                ]),
              ),
            ]),
          ),
        ),
        const SizedBox(height: 12),
        BoxGrid([for (final (icon, label, path, badge) in items) (icon, label, badge, () => context.push(path))]),
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: () async {
            final ok = await showDialog<bool>(
              context: context,
              builder: (c) => AlertDialog(
                title: const Text('Sign out?'),
                actions: [
                  TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
                  TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Sign out')),
                ],
              ),
            );
            if (ok == true) await ref.read(sessionProvider.notifier).logout();
          },
          icon: const Icon(Icons.logout, color: AppColors.danger),
          label: const Text('Sign out', style: TextStyle(color: AppColors.danger)),
          style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
              side: BorderSide(color: AppColors.danger.withValues(alpha: 0.4))),
        ),
      ]),
    );
  }
}
