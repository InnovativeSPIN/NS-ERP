import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

class DisciplinaryPage extends ConsumerWidget {
  const DisciplinaryPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      appBar: AppBar(title: const Text('Disciplinary Record')),
      body: AsyncBody(
        value: ref.watch(disciplinaryProvider),
        onRefresh: () => ref.reload(disciplinaryProvider),
        builder: (rows) {
          if (rows.isEmpty) {
            return const EmptyState(
                icon: Icons.verified_outlined, title: 'A clean record', subtitle: 'No incidents on file.');
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: rows.length,
            separatorBuilder: (_, __) => const SizedBox(height: 12),
            itemBuilder: (_, i) {
              final r = rows[i];
              final when = DateTime.tryParse('${r['incidentDate'] ?? r['createdAt']}');
              return SectionCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(
                        child: Text('${r['type'] ?? 'Record'}'.toUpperCase(),
                            style: const TextStyle(
                                fontWeight: FontWeight.w800, color: AppColors.maroon))),
                    StatusChip(r['resolved'] == true ? 'resolved' : 'open'),
                  ]),
                  if (when != null)
                    Text(DateFormat('d MMM yyyy').format(when.toLocal()),
                        style: const TextStyle(fontSize: 12, color: AppColors.muted)),
                  const SizedBox(height: 8),
                  Text('${r['description'] ?? ''}'),
                  if ('${r['actionTaken'] ?? ''}'.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text('Action: ${r['actionTaken']}',
                        style: const TextStyle(fontSize: 13, color: AppColors.muted)),
                  ],
                ]),
              );
            },
          );
        },
      ),
    );
  }
}
