import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

String _v(dynamic v, [String suffix = '']) => v == null ? '—' : '$v$suffix';

class PerformancePage extends ConsumerWidget {
  const PerformancePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: const Text('Performance')),
        body: AsyncBody(
          value: ref.watch(performanceProvider),
          onRefresh: () => ref.refresh(performanceProvider.future),
          builder: (d) {
            final s = d['summary'] as Map? ?? {};
            final semesters = (d['semesters'] as List? ?? []).cast<Map>();
            return ListView(padding: const EdgeInsets.all(16), children: [
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 12,
                crossAxisSpacing: 12,
                childAspectRatio: 1.55,
                children: [
                  StatTile(
                      label: 'CGPA',
                      value: (num.tryParse('${s['cgpa']}') ?? 0).toStringAsFixed(2),
                      icon: Icons.school_outlined,
                      filled: true),
                  StatTile(label: 'Standing arrears', value: _v(s['arrears']), icon: Icons.error_outline),
                  StatTile(label: 'Credits earned', value: _v(s['creditsEarned']), icon: Icons.stars_outlined),
                  StatTile(
                      label: s['currentOnly'] == true ? 'Attendance (this sem)' : 'Overall attendance',
                      value: _v(s['attendance'], '%'),
                      icon: Icons.fact_check_outlined),
                ],
              ),
              const SizedBox(height: 12),
              for (final sem in semesters) _semester(sem),
            ]);
          },
        ),
      );

  Widget _semester(Map s) {
    final title = Text('Year ${s['year']} · Sem ${s['semester']}',
        style: const TextStyle(fontWeight: FontWeight.w700));
    if (s['recorded'] != true) {
      return Card(
          child: ListTile(title: title, subtitle: Text('${s['academicYear'] ?? ''}  •  Not recorded')));
    }
    return Card(
      child: ExpansionTile(
        shape: const Border(),
        title: title,
        subtitle: Text(
            'GPA ${_v(s['gpa'])}  •  Arrears ${s['gpa'] == null ? '—' : s['arrears']}  •  Attendance ${_v(s['attendance'], '%')}\n${s['outcome'] ?? ''}',
            style: const TextStyle(fontSize: 12, color: AppColors.muted)),
        childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        expandedCrossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final x in (s['subjects'] as List? ?? []).cast<Map>())
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${x['code']} · ${x['name']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                Text(
                    'Int 1 ${_v(x['internal1'])}   Int 2 ${_v(x['internal2'])}   Total ${_v(x['total'])}   '
                    'Grade ${_v(x['grade'])}   Att ${_v(x['attendance'], '%')}',
                    style: TextStyle(
                        fontSize: 12,
                        color: x['status'] == 'fail' ? AppColors.danger : AppColors.muted)),
              ]),
            ),
        ],
      ),
    );
  }
}
