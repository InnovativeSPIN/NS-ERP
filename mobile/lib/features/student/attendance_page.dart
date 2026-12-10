import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

double _n(dynamic v) => double.tryParse('$v') ?? 0;

class AttendancePage extends ConsumerWidget {
  const AttendancePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final att = ref.watch(attendanceProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Attendance')),
      body: AsyncBody(
        value: att,
        onRefresh: () => ref.reload(attendanceProvider),
        builder: (d) {
          final subjects = ((d['subjectWiseStats'] as List?) ?? const [])
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
          final minimum = _n(d['minimumAttendance']);
          if (subjects.isEmpty) {
            return const EmptyState(
                icon: Icons.fact_check_outlined,
                title: 'No attendance yet',
                subtitle: 'It appears here once classes are marked.');
          }
          return ListView(padding: const EdgeInsets.all(16), children: [
            if (d['medicalReport'] == true)
              const Padding(
                padding: EdgeInsets.only(bottom: 12),
                child: Chip(
                    avatar: Icon(Icons.medical_services_outlined, size: 16),
                    label: Text('Medical report on file: minimum lowered')),
              ),
            for (final s in subjects) ...[
              _SubjectCard(s: s, minimum: minimum),
              const SizedBox(height: 12),
            ],
          ]);
        },
      ),
    );
  }
}

class _SubjectCard extends StatelessWidget {
  final Map<String, dynamic> s;
  final double minimum;
  const _SubjectCard({required this.s, required this.minimum});

  @override
  Widget build(BuildContext context) {
    final conducted = _n(s['totalConducted']).round();
    final attended = _n(s['attended']).round();
    final pct = _n(s['percentage']);
    final ok = pct >= minimum;
    final color = ok ? AppColors.success : AppColors.danger;

    // Classes still needed in a row to reach the minimum
    int need = 0;
    if (!ok && minimum < 100) {
      need = (((minimum / 100) * conducted - attended) / (1 - minimum / 100)).ceil();
      if (need < 0) need = 0;
    }

    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${s['subjectName'] ?? 'Subject'}',
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
              Text('${s['subjectCode'] ?? ''}',
                  style: const TextStyle(fontSize: 12, color: AppColors.muted)),
            ]),
          ),
          Text('${pct.round()}%',
              style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: color)),
        ]),
        const SizedBox(height: 10),
        ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: LinearProgressIndicator(
              value: (pct / 100).clamp(0, 1),
              minHeight: 8,
              color: color,
              backgroundColor: color.withValues(alpha: 0.12)),
        ),
        const SizedBox(height: 10),
        Row(children: [
          _chip('Held', '$conducted'),
          const SizedBox(width: 8),
          _chip('Present', '$attended'),
          const SizedBox(width: 8),
          _chip('Absent', '${(_n(s['absent'])).round()}'),
        ]),
        if (!ok && need > 0) ...[
          const SizedBox(height: 10),
          Text('Attend the next $need classes in a row to reach ${minimum.round()}%.',
              style: const TextStyle(fontSize: 12, color: AppColors.danger)),
        ],
        for (final k in ['internal1', 'internal2'])
          if (s[k] is Map && _n((s[k] as Map)['total']) > 0)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                  'Internal ${k.substring(8)}: ${(s[k] as Map)['attended']}/${(s[k] as Map)['total']} hours',
                  style: const TextStyle(fontSize: 12, color: AppColors.muted)),
            ),
      ]),
    );
  }

  Widget _chip(String l, String v) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
            color: AppColors.beigeLight, borderRadius: BorderRadius.circular(10)),
        child: Text('$l  $v', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
      );
}
