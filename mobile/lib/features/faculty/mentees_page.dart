import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';
import 'mentee_detail.dart';

Map<String, dynamic> _m(dynamic v) => v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};

class MenteesPage extends ConsumerStatefulWidget {
  const MenteesPage({super.key});
  @override
  ConsumerState<MenteesPage> createState() => _State();
}

class _State extends ConsumerState<MenteesPage> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final list = ref.watch(menteesProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('My Mentees')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: TextField(
            onChanged: (v) => setState(() => _q = v.trim().toLowerCase()),
            decoration: const InputDecoration(hintText: 'Search name or roll number', prefixIcon: Icon(Icons.search)),
          ),
        ),
        Expanded(
          child: AsyncBody(
            value: list,
            onRefresh: () => ref.reload(menteesProvider),
            builder: (all) {
              final rows = all.where((s) {
                final b = _m(s['basicInfo']);
                return '${b['name']} ${b['rollNumber']}'.toLowerCase().contains(_q);
              }).toList();
              if (rows.isEmpty) {
                return const EmptyState(icon: Icons.groups_outlined, title: 'No mentees found');
              }
              return ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: rows.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (_, i) {
                  final s = rows[i];
                  final b = _m(s['basicInfo']);
                  final photo = '${_m(s['photos'])['studentPhoto'] ?? ''}';
                  return Card(
                    child: ListTile(
                      leading: UserAvatar(path: photo.isEmpty ? null : photo, name: '${b['name']}', size: 44),
                      title: Text('${b['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text('${b['rollNumber']}  •  ${b['department']}  •  ${b['year']} yr'),
                      trailing: const Icon(Icons.chevron_right, color: AppColors.muted),
                      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => MenteeDetailPage('${s['id']}'))),
                    ),
                  );
                },
              );
            },
          ),
        ),
      ]),
    );
  }
}
