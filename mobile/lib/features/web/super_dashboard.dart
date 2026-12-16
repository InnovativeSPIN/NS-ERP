/// Super admin dashboard: the college in numbers and three small charts.
library;

import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

typedef _Json = Map<String, dynamic>;

final _dashboard = FutureProvider.autoDispose<_Json>((_) async {
  final stats = Map<String, dynamic>.from(await Api.instance.data('/users/stats/dashboard') as Map);
  final today = Map<String, dynamic>.from(await Api.instance.data('/executive/daily-attendance') as Map);
  return {'stats': stats, 'today': today};
});

num _n(dynamic v) => v is num ? v : num.tryParse('$v') ?? 0;

class SuperDashboard extends ConsumerWidget {
  const SuperDashboard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final data = ref.watch(_dashboard);
    return data.when(
      loading: () => const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator(color: AppColors.maroon))),
      error: (e, _) => Card(
        child: ListTile(
          leading: const Icon(Icons.error_outline, color: AppColors.danger),
          title: const Text('The dashboard could not load'),
          trailing: TextButton(onPressed: () => ref.invalidate(_dashboard), child: const Text('Try again')),
        ),
      ),
      data: (d) {
        final stats = d['stats'] as Map, today = d['today'] as Map;
        final overview = today['overview'] as Map? ?? {};
        final departments = [for (final x in (today['departmentWise'] as List? ?? [])) Map<String, dynamic>.from(x as Map)]
          ..removeWhere((x) => _n(x['totalStrength']) == 0)
          ..sort((a, b) => _n(b['totalStrength']).compareTo(_n(a['totalStrength'])));
        final gender = overview['gender'] as Map? ?? {};
        final present = _n(overview['totalPresent']), absent = _n(overview['totalAbsent']), notMarked = _n(overview['totalNotMarked']);

        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(
            // grows with the phone's font size, or the numbers overflow their tiles
            height: 40 + MediaQuery.textScalerOf(context).scale(64),
            child: Row(children: [
              Expanded(child: StatTile(label: 'Students', value: '${stats['totalStudents'] ?? 0}', icon: Icons.groups_outlined, filled: true)),
              const SizedBox(width: 8),
              Expanded(child: StatTile(label: 'Faculty', value: '${stats['totalFaculty'] ?? 0}', icon: Icons.badge_outlined)),
              const SizedBox(width: 8),
              Expanded(child: StatTile(label: 'Departments', value: '${stats['totalDepartments'] ?? 0}', icon: Icons.apartment_outlined)),
            ]),
          ),
          const SizedBox(height: 12),
          _Panel(
            title: 'Students by department',
            child: departments.isEmpty
                ? const Text('No data yet', style: TextStyle(color: AppColors.muted))
                : LayoutBuilder(builder: (_, box) => SingleChildScrollView(
                    // every department needs room for its name; scroll when they do not all fit
                    scrollDirection: Axis.horizontal,
                    child: SizedBox(
                    height: 190,
                    width: box.maxWidth > 34 + departments.length * 46.0 ? box.maxWidth : 34 + departments.length * 46.0,
                    child: BarChart(BarChartData(
                      gridData: const FlGridData(drawVerticalLine: false),
                      borderData: FlBorderData(show: false),
                      titlesData: FlTitlesData(
                        topTitles: const AxisTitles(),
                        rightTitles: const AxisTitles(),
                        leftTitles: const AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: 34)),
                        bottomTitles: AxisTitles(
                          sideTitles: SideTitles(
                            showTitles: true,
                            reservedSize: 28,
                            getTitlesWidget: (v, _) {
                              final i = v.toInt();
                              if (i < 0 || i >= departments.length) return const SizedBox.shrink();
                              return Padding(
                                padding: const EdgeInsets.only(top: 6),
                                child: Text('${departments[i]['shortName']}', style: const TextStyle(fontSize: 9), maxLines: 1, overflow: TextOverflow.clip),
                              );
                            },
                          ),
                        ),
                      ),
                      barGroups: [
                        for (var i = 0; i < departments.length; i++)
                          BarChartGroupData(x: i, barRods: [
                            BarChartRodData(toY: _n(departments[i]['totalStrength']).toDouble(), color: AppColors.maroon, width: 14, borderRadius: BorderRadius.circular(3)),
                          ]),
                      ],
                    )),
                  ))),
          ),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: _Panel(
                title: 'Students: boys and girls',
                child: _Donut(
                  parts: [
                    ('Boys', _n((gender['male'] as Map?)?['strength']), AppColors.maroon),
                    ('Girls', _n((gender['female'] as Map?)?['strength']), AppColors.gold),
                    ('Other', _n((gender['other'] as Map?)?['strength']), AppColors.muted),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _Panel(
                title: "Today's attendance",
                child: _Donut(
                  parts: [
                    ('Present', present, AppColors.success),
                    ('Absent', absent, AppColors.danger),
                    ('Not marked', notMarked, AppColors.beige),
                  ],
                ),
              ),
            ),
          ]),
          Card(
            child: ListTile(
              leading: const Icon(Icons.fact_check_outlined, color: AppColors.maroon),
              title: Text('${overview['markedPeriods'] ?? 0} of ${overview['totalScheduledPeriods'] ?? 0} periods marked today'),
              subtitle: Text('${overview['pendingPeriods'] ?? 0} still pending  •  attendance ${overview['attendancePercentage'] ?? 0}%'),
            ),
          ),
        ]);
      },
    );
  }
}

class _Panel extends StatelessWidget {
  final String title;
  final Widget child;
  const _Panel({required this.title, required this.child});
  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
            const SizedBox(height: 10),
            child,
          ]),
        ),
      );
}

class _Donut extends StatelessWidget {
  final List<(String, num, Color)> parts;
  const _Donut({required this.parts});
  @override
  Widget build(BuildContext context) {
    final total = parts.fold<num>(0, (a, p) => a + p.$2);
    if (total == 0) return const Text('No data yet', style: TextStyle(color: AppColors.muted));
    return Column(children: [
      SizedBox(
        height: 110,
        child: PieChart(PieChartData(
          sectionsSpace: 2,
          centerSpaceRadius: 26,
          sections: [for (final p in parts) if (p.$2 > 0) PieChartSectionData(value: p.$2.toDouble(), color: p.$3, radius: 22, showTitle: false)],
        )),
      ),
      const SizedBox(height: 6),
      for (final p in parts)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 1),
          child: Row(children: [
            Container(width: 9, height: 9, decoration: BoxDecoration(color: p.$3, shape: BoxShape.circle)),
            const SizedBox(width: 6),
            Expanded(child: Text(p.$1, style: const TextStyle(fontSize: 11))),
            Text('${p.$2}', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700)),
          ]),
        ),
    ]);
  }
}
