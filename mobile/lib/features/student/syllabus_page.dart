import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

class SyllabusPage extends ConsumerStatefulWidget {
  const SyllabusPage({super.key});

  @override
  ConsumerState<SyllabusPage> createState() => _SyllabusPageState();
}

class _SyllabusPageState extends ConsumerState<SyllabusPage> {
  late int _semester = ref.read(sessionProvider).user?.semester ?? 1;

  @override
  Widget build(BuildContext context) {
    final provider = syllabusProvider(_semester);
    return Scaffold(
      appBar: AppBar(title: const Text('Syllabus'), actions: [
        DropdownButton<int>(
          value: _semester,
          underline: const SizedBox.shrink(),
          items: [for (var s = 1; s <= 8; s++) DropdownMenuItem(value: s, child: Text('Sem $s'))],
          onChanged: (v) => setState(() => _semester = v ?? _semester),
        ),
        const SizedBox(width: 16),
      ]),
      body: AsyncBody(
        value: ref.watch(provider),
        onRefresh: () => ref.refresh(provider.future),
        builder: (courses) => courses.isEmpty
            ? const EmptyState(icon: Icons.menu_book_outlined, title: 'No approved syllabus yet')
            : ListView(padding: const EdgeInsets.all(16), children: [
                for (final c in courses) _course(c),
              ]),
      ),
    );
  }

  Widget _course(Map<String, dynamic> c) {
    final subject = c['subject'] as Map? ?? {};
    final faculty = c['faculty'] as Map? ?? {};
    final units = <String, List<Map>>{};
    for (final t in (c['topics'] as List? ?? []).cast<Map>()) {
      units.putIfAbsent('${t['unit_label'] ?? 'Unit ${t['unit_number']}'}', () => []).add(t);
    }
    return Card(
      child: ExpansionTile(
        shape: const Border(),
        title: Text('${subject['subject_name'] ?? 'Subject'}',
            style: const TextStyle(fontWeight: FontWeight.w700)),
        subtitle: Text('${subject['subject_code'] ?? ''}  •  ${faculty['Name'] ?? ''}',
            style: const TextStyle(color: AppColors.muted, fontSize: 12)),
        childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        expandedCrossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final unit in units.entries) ...[
            Padding(
              padding: const EdgeInsets.only(top: 10, bottom: 4),
              child: Text(unit.key,
                  style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.maroon)),
            ),
            for (final t in unit.value)
              Padding(
                  padding: const EdgeInsets.symmetric(vertical: 3),
                  child: Text('${t['sno'] ?? '•'}.  ${t['topic'] ?? ''}')),
          ],
        ],
      ),
    );
  }
}
