// Every notification this person received (pushes, circulars and the older lists); a tap opens its page.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../core/api.dart';
import '../core/notification_routes.dart';
import '../core/session.dart';
import '../core/theme.dart';
import '../core/widgets.dart';
import 'faculty/data.dart';
import 'student/data.dart';

typedef _Note = Map<String, dynamic>;

final notificationHistoryProvider = FutureProvider.autoDispose<List<_Note>>((ref) async {
  final student = ref.watch(sessionProvider).user?.isStudent == true;
  final seen = <String>{};
  final all = <_Note>[];
  Object? failure;
  Future<void> add(Future<Iterable<_Note>> Function() load) async {
    try {
      for (final n in await load()) {
        if (seen.add('${n['title']}|${n['message']}')) all.add(n);
      }
    } catch (e) {
      failure = e;
    }
  }

  // pushes first: they know which page to open
  await add(() async => ((await Api.instance.data('/notifications/push')) as List).map((n) => {
        'id': n['id'], 'title': n['title'], 'message': n['message'], 'createdAt': n['createdAt'],
        'read': n['is_read'] == true, 'path': n['action_url'],
      }));
  await add(() async => ((await Api.instance.data('/announcements')) as List).map((a) => {
        'title': 'Circular: ${a['title']}', 'message': a['message'] ?? '', 'createdAt': a['createdAt'],
        'read': true, 'path': '/announcements',
      }));
  await add(() async => (student ? (await ref.watch(notificationsProvider.future)).items : (await ref.watch(facultyNotificationsProvider.future)).items)
      .map((n) => {
            'title': n['title'], 'message': n['message'], 'createdAt': n['createdAt'], 'read': n['isRead'] == true,
            'path': n['actionUrl'] ?? '${n['title']}'.toLowerCase(),
          }));
  if (all.isEmpty && failure != null) throw failure!;
  all.sort((a, b) => '${b['createdAt']}'.compareTo('${a['createdAt']}'));
  return all;
});

class NotificationHistoryPage extends ConsumerWidget {
  const NotificationHistoryPage({super.key});

  Future<void> _open(BuildContext context, WidgetRef ref, _Note note) async {
    final user = ref.read(sessionProvider).user;
    final route = user == null ? null : notificationRoute('${note['path'] ?? ''}', user);
    final router = GoRouter.of(context);
    if (note['read'] != true && note['id'] != null) {
      try {
        await Api.instance.patch('/notifications/push/${note['id']}/read');
        ref.invalidate(notificationHistoryProvider);
      } on ApiException catch (e) {
        if (context.mounted) showSnack(context, e.message, error: true);
      }
    }
    if (route != null) openRoute(router, route);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: const Text('Notifications')),
        body: AsyncBody(
          value: ref.watch(notificationHistoryProvider),
          onRefresh: () => ref.refresh(notificationHistoryProvider.future),
          builder: (items) => items.isEmpty
              ? const EmptyState(icon: Icons.notifications_none, title: 'No notifications yet')
              : ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 10),
                  itemBuilder: (_, i) {
                    final m = items[i];
                    final read = m['read'] == true;
                    final when = DateTime.tryParse('${m['createdAt']}')?.toLocal();
                    return Card(
                      color: read ? Colors.white : AppColors.beigeLight,
                      child: ListTile(
                        onTap: () => _open(context, ref, m),
                        title: Text('${m['title'] ?? ''}', style: TextStyle(fontWeight: read ? FontWeight.w600 : FontWeight.w800)),
                        subtitle: Text(
                            '${m['message'] ?? ''}${when == null ? '' : '\n${DateFormat('d MMM, h:mm a').format(when)}'}',
                            maxLines: 4, overflow: TextOverflow.ellipsis),
                        trailing: const Icon(Icons.chevron_right),
                      ),
                    );
                  },
                ),
        ),
      );
}
