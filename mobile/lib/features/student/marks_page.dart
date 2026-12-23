import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../faculty/marks.dart';
import 'data.dart';

double _n(dynamic v) => double.tryParse('$v') ?? 0;

class MarksPage extends ConsumerWidget {
  const MarksPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final marks = ref.watch(marksProvider);
    final summary = ref.watch(marksSummaryProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Marks')),
      body: AsyncBody(
        value: marks,
        onRefresh: () async {
          await ref.reload(marksProvider);
          await ref.reload(marksSummaryProvider);
          await ref.reload(internalMarksProvider);
        },
        builder: (rows) {
          final internals = ref.watch(internalMarksProvider).value ?? const [];
          if (rows.isEmpty && internals.isEmpty) {
            return const EmptyState(
                icon: Icons.workspace_premium_outlined,
                title: 'No marks yet',
                subtitle: 'Results appear here once they are published.');
          }
          final bySem = <int, List<Map<String, dynamic>>>{};
          for (final r in rows) {
            bySem.putIfAbsent(int.tryParse('${r['semester']}') ?? 0, () => []).add(r);
          }
          final gpaOf = <int, double>{
            for (final s in ((summary.value?['semesters'] as List?) ?? const []))
              int.tryParse('${(s as Map)['semester']}') ?? 0: _n(s['gpa'])
          };
          final sems = bySem.keys.toList()..sort();
          return ListView(padding: const EdgeInsets.all(16), children: [
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                  color: AppColors.maroon, borderRadius: BorderRadius.circular(16)),
              child: Row(children: [
                const Icon(Icons.school_outlined, color: AppColors.beige, size: 30),
                const SizedBox(width: 14),
                const Expanded(
                    child: Text('Cumulative GPA',
                        style: TextStyle(color: Colors.white70, fontSize: 14))),
                Text(_n(summary.value?['cgpa']).toStringAsFixed(2),
                    style: const TextStyle(
                        color: Colors.white, fontSize: 26, fontWeight: FontWeight.w800)),
              ]),
            ),
            const SizedBox(height: 14),
            if (internals.isNotEmpty) ...[
              SectionCard(
                title: 'Internal exams',
                icon: Icons.edit_note,
                child: Column(children: [
                  for (final m in internals)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      title: Text('${(m['subject'] as Map?)?['subject_name'] ?? 'Subject'}',
                          style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text(m['view'] is Map
                          ? 'Sem ${m['semester']}  •  ${m['view']['sheetLabel']}\n${viewText(m['view'] as Map)}'
                          : 'Sem ${m['semester']}  •  Internal ${m['internalNumber']}  •  '
                              'Exam ${_n(m['internalScore']).toStringAsFixed(0)}  Assessment ${_n(m['assessmentScore']).toStringAsFixed(0)}'),
                      // 2025 keeps exam and assignment separate: no total
                      trailing: Text(m['view'] is Map ? showMark(m['view']['total'] as num?) : _n(m['totalScore']).toStringAsFixed(0),
                          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.maroon)),
                    ),
                ]),
              ),
              const SizedBox(height: 12),
            ],
            for (final sem in sems.reversed) ...[
              SectionCard(
                title: 'Semester $sem',
                subtitle: gpaOf[sem] != null ? 'GPA ${gpaOf[sem]!.toStringAsFixed(2)}' : null,
                icon: Icons.menu_book_outlined,
                child: Column(children: [
                  for (final m in bySem[sem]!) _MarkRow(m: m),
                ]),
              ),
              const SizedBox(height: 12),
            ],
          ]);
        },
      ),
    );
  }
}

class _MarkRow extends StatelessWidget {
  final Map<String, dynamic> m;
  const _MarkRow({required this.m});

  @override
  Widget build(BuildContext context) {
    final subj = m['subject'] is Map ? m['subject'] as Map : const {};
    final status = '${m['status'] ?? ''}';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${subj['subject_name'] ?? 'Subject'}',
                style: const TextStyle(fontWeight: FontWeight.w600)),
            Text(
                '${subj['subject_code'] ?? ''}  •  Int ${_n(m['internalMarks']).toStringAsFixed(0)}  Ext ${_n(m['externalMarks']).toStringAsFixed(0)}  Total ${_n(m['totalMarks']).toStringAsFixed(0)}',
                style: const TextStyle(fontSize: 12, color: AppColors.muted)),
          ]),
        ),
        const SizedBox(width: 8),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text('${m['grade'] ?? '-'}',
              style: const TextStyle(
                  fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.maroon)),
          StatusChip(status),
        ]),
      ]),
    );
  }
}
