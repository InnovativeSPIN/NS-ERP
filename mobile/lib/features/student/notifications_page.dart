import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/resource.dart' show confirmDialog;
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

class NotificationsPage extends ConsumerWidget {
  const NotificationsPage({super.key});

  Future<void> _run(BuildContext context, WidgetRef ref, Future<dynamic> Function() call) async {
    try {
      await call();
      await ref.reload(notificationsProvider);
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final n = ref.watch(notificationsProvider);
    final api = Api.instance;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          if ((n.value?.unread ?? 0) > 0)
            TextButton(
                onPressed: () => _run(context, ref, () => api.put('/student/notifications/read-all')),
                child: const Text('Mark all read')),
          if (n.value?.items.isNotEmpty ?? false)
            IconButton(
                tooltip: 'Clear all',
                icon: const Icon(Icons.delete_sweep_outlined),
                onPressed: () async {
                  if (await confirmDialog(context, 'Clear all notifications?') && context.mounted) {
                    await _run(context, ref, () => api.delete('/student/notifications/clear-all'));
                  }
                }),
        ],
      ),
      body: AsyncBody(
        value: n,
        onRefresh: () => ref.reload(notificationsProvider),
        builder: (d) {
          if (d.items.isEmpty) {
            return const EmptyState(
                icon: Icons.notifications_none, title: 'You are all caught up');
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: d.items.length,
            separatorBuilder: (_, __) => const SizedBox(height: 10),
            itemBuilder: (_, i) {
              final m = d.items[i];
              final read = m['isRead'] == true;
              final when = DateTime.tryParse('${m['createdAt']}')?.toLocal();
              return Dismissible(
                key: ValueKey(m['id']),
                direction: DismissDirection.endToStart,
                background: Container(
                  alignment: Alignment.centerRight,
                  padding: const EdgeInsets.only(right: 20),
                  decoration: BoxDecoration(
                      color: AppColors.danger, borderRadius: BorderRadius.circular(16)),
                  child: const Icon(Icons.delete_outline, color: Colors.white),
                ),
                onDismissed: (_) => _run(context, ref, () => api.delete('/student/notifications/${m['id']}')),
                child: Card(
                  color: read ? Colors.white : AppColors.beigeLight,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(16),
                    onTap: read
                        ? null
                        : () => _run(context, ref, () => api.put('/student/notifications/${m['id']}/read')),
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Container(
                          width: 8,
                          height: 8,
                          margin: const EdgeInsets.only(top: 6, right: 10),
                          decoration: BoxDecoration(
                              color: read ? Colors.transparent : AppColors.maroon,
                              shape: BoxShape.circle),
                        ),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('${m['title'] ?? ''}',
                                style: TextStyle(
                                    fontWeight: read ? FontWeight.w600 : FontWeight.w800)),
                            const SizedBox(height: 4),
                            Text('${m['message'] ?? ''}',
                                style: const TextStyle(color: AppColors.muted, fontSize: 13)),
                            if (when != null) ...[
                              const SizedBox(height: 6),
                              Text(DateFormat('d MMM, h:mm a').format(when),
                                  style: const TextStyle(fontSize: 11, color: AppColors.muted)),
                            ],
                          ]),
                        ),
                      ]),
                    ),
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
