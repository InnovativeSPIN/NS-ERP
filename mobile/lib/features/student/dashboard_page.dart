import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

double _num(dynamic v) => double.tryParse('$v') ?? 0;

class DashboardPage extends ConsumerWidget {
  const DashboardPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(sessionProvider).user!;
    final summary = ref.watch(marksSummaryProvider);
    final attendance = ref.watch(attendanceProvider);
    final unread = ref.watch(unreadCountProvider);

    Future<void> reloadAll() async {
      for (final p in [marksProvider, projectsProvider, certificationsProvider, sportsProvider, eventsProvider]) {
        ref.invalidate(p);
      }
      await Future.wait([
        ref.reload(marksSummaryProvider),
        ref.reload(attendanceProvider),
        ref.reload(notificationsProvider),
      ]);
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('NS-ERP'),
        actions: [
          IconButton(
            onPressed: () => context.push('/student/notifications'),
            icon: Badge(
                isLabelVisible: unread > 0,
                label: Text('$unread'),
                child: const Icon(Icons.notifications_outlined)),
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: RefreshIndicator(
        color: AppColors.maroon,
        onRefresh: reloadAll,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          _Banner(user: user),
          const SizedBox(height: 14),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 1.55,
            children: [
              StatTile(
                  label: 'Roll Number',
                  value: user.rollNo ?? '-',
                  icon: Icons.badge_outlined,
                  filled: true),
              StatTile(
                  label: 'Department',
                  value: user.department ?? '-',
                  icon: Icons.apartment_outlined),
              StatTile(
                  label: 'Year / Semester',
                  value: '${user.year ?? '-'} / ${user.semester ?? '-'}',
                  icon: Icons.calendar_today_outlined),
              StatTile(
                  label: 'CGPA',
                  value: summary.value == null
                      ? '...'
                      : _num(summary.value!['cgpa']).toStringAsFixed(2),
                  icon: Icons.school_outlined),
            ],
          ),
          const SizedBox(height: 14),
          SectionCard(
            title: 'Attendance',
            subtitle: 'Current semester overview',
            icon: Icons.donut_large_outlined,
            child: attendance.when(
              loading: () => const SizedBox(
                  height: 160, child: Center(child: CircularProgressIndicator(color: AppColors.maroon))),
              error: (e, _) => Text('$e', style: const TextStyle(color: AppColors.muted)),
              data: (d) => _AttendanceDonut(data: d),
            ),
          ),
          const SizedBox(height: 14),
          SectionCard(
            title: 'GPA Trend',
            subtitle: 'Semester-wise',
            icon: Icons.show_chart,
            child: summary.when(
              loading: () => const SizedBox(
                  height: 160, child: Center(child: CircularProgressIndicator(color: AppColors.maroon))),
              error: (e, _) => Text('$e', style: const TextStyle(color: AppColors.muted)),
              data: (d) => _GpaChart(semesters: (d['semesters'] as List?) ?? const []),
            ),
          ),
          const SizedBox(height: 14),
          SectionCard(
            title: 'Recent Marks',
            subtitle: 'Latest examination results',
            icon: Icons.workspace_premium_outlined,
            child: _RecentMarks(ref.watch(marksProvider).value),
          ),
          const SizedBox(height: 14),
          SectionCard(
            title: 'Portfolio Overview',
            subtitle: 'Approved achievements and activities',
            icon: Icons.folder_special_outlined,
            child: Row(children: [
              for (final (label, rows) in [
                ('Projects', ref.watch(projectsProvider).value),
                ('Certifications', ref.watch(certificationsProvider).value),
                ('Sports', ref.watch(sportsProvider).value),
                ('Events', ref.watch(eventsProvider).value),
              ])
                Expanded(
                  child: InkWell(
                    onTap: () => context.push('/student/portfolio'),
                    child: Column(children: [
                      Text(rows == null ? '-' : '${rows.where((r) => r['approvalStatus'] == 'approved').length}',
                          style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: AppColors.maroon)),
                      FittedBox(child: Text(label, style: const TextStyle(fontSize: 12, color: AppColors.muted))),
                    ]),
                  ),
                ),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _RecentMarks extends StatelessWidget {
  final List<Map<String, dynamic>>? rows;
  const _RecentMarks(this.rows);

  @override
  Widget build(BuildContext context) {
    final r = rows;
    if (r == null || r.isEmpty) {
      return Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Text(r == null ? '...' : 'No marks recorded yet', style: const TextStyle(color: AppColors.muted)));
    }
    return Column(children: [
      for (final m in r.take(5))
        ListTile(
          contentPadding: EdgeInsets.zero,
          dense: true,
          title: Text('${(m['subject'] as Map?)?['subject_name'] ?? '-'}', style: const TextStyle(fontWeight: FontWeight.w600)),
          subtitle: Text('Int ${m['internalMarks'] ?? '-'}  •  Ext ${m['externalMarks'] ?? '-'}  •  Total ${m['totalMarks'] ?? '-'}'),
          trailing: Text('${m['grade'] ?? '-'}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.maroon)),
        ),
    ]);
  }
}

class _Banner extends StatelessWidget {
  final AppUser user;
  const _Banner({required this.user});
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(18),
          gradient: const LinearGradient(
              colors: [AppColors.maroon, AppColors.maroonLight, Color(0xFFB59A72)],
              begin: Alignment.centerLeft,
              end: Alignment.centerRight),
        ),
        child: Row(children: [
          UserAvatar(path: user.avatar, name: user.name, size: 52),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Welcome back,', style: TextStyle(color: Colors.white70, fontSize: 13)),
              Text(user.name,
                  style: const TextStyle(
                      color: Colors.white, fontSize: 19, fontWeight: FontWeight.w800),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis),
            ]),
          ),
        ]),
      );
}

class _AttendanceDonut extends StatelessWidget {
  final Map<String, dynamic> data;
  const _AttendanceDonut({required this.data});

  @override
  Widget build(BuildContext context) {
    final subjects = (data['subjectWiseStats'] as List?) ?? const [];
    double conducted = 0, attended = 0;
    for (final s in subjects) {
      conducted += _num((s as Map)['totalConducted']);
      attended += _num(s['attended']);
    }
    if (conducted == 0) {
      return const Padding(
          padding: EdgeInsets.symmetric(vertical: 24),
          child: Center(child: Text('No attendance recorded yet', style: TextStyle(color: AppColors.muted))));
    }
    final pct = attended / conducted * 100;
    final minimum = _num(data['minimumAttendance']);
    final ok = pct >= minimum;
    return SizedBox(
      height: 170,
      child: Row(children: [
        SizedBox(
          width: 150,
          child: Stack(alignment: Alignment.center, children: [
            PieChart(PieChartData(
              sectionsSpace: 2,
              centerSpaceRadius: 48,
              sections: [
                PieChartSectionData(
                    value: attended,
                    color: ok ? AppColors.gold : AppColors.warning,
                    radius: 14,
                    showTitle: false),
                PieChartSectionData(
                    value: conducted - attended,
                    color: AppColors.maroon.withValues(alpha: 0.75),
                    radius: 14,
                    showTitle: false),
              ],
            )),
            Column(mainAxisSize: MainAxisSize.min, children: [
              Text('${pct.round()}%',
                  style: const TextStyle(
                      fontSize: 24, fontWeight: FontWeight.w800, color: AppColors.maroon)),
              const Text('overall', style: TextStyle(fontSize: 11, color: AppColors.muted)),
            ]),
          ]),
        ),
        const SizedBox(width: 16),
        Expanded(
          child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
            _legend(AppColors.gold, 'Present', '${attended.round()} hrs'),
            const SizedBox(height: 8),
            _legend(AppColors.maroon, 'Absent', '${(conducted - attended).round()} hrs'),
            const SizedBox(height: 12),
            Text(ok ? 'Above the ${minimum.round()}% minimum' : 'Below the ${minimum.round()}% minimum',
                style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: ok ? AppColors.success : AppColors.danger)),
          ]),
        ),
      ]),
    );
  }

  Widget _legend(Color c, String l, String v) => Row(children: [
        Container(width: 10, height: 10, decoration: BoxDecoration(color: c, shape: BoxShape.circle)),
        const SizedBox(width: 8),
        Text(l, style: const TextStyle(color: AppColors.muted)),
        const Spacer(),
        Text(v, style: const TextStyle(fontWeight: FontWeight.w700)),
      ]);
}

class _GpaChart extends StatelessWidget {
  final List semesters;
  const _GpaChart({required this.semesters});
  @override
  Widget build(BuildContext context) {
    if (semesters.isEmpty) {
      return const Padding(
          padding: EdgeInsets.symmetric(vertical: 24),
          child: Center(child: Text('No marks data available yet', style: TextStyle(color: AppColors.muted))));
    }
    final spots = [
      for (final s in semesters) FlSpot(_num((s as Map)['semester']), _num(s['gpa'])),
    ];
    return SizedBox(
      height: 170,
      child: LineChart(LineChartData(
        minY: 0,
        maxY: 10,
        gridData: FlGridData(
            drawVerticalLine: false,
            horizontalInterval: 2,
            getDrawingHorizontalLine: (_) =>
                FlLine(color: AppColors.maroon.withValues(alpha: 0.08), strokeWidth: 1)),
        borderData: FlBorderData(show: false),
        titlesData: FlTitlesData(
          topTitles: const AxisTitles(),
          rightTitles: const AxisTitles(),
          leftTitles: AxisTitles(
              sideTitles: SideTitles(
                  showTitles: true,
                  reservedSize: 26,
                  interval: 2,
                  getTitlesWidget: (v, _) => Text(v.toInt().toString(),
                      style: const TextStyle(fontSize: 10, color: AppColors.muted)))),
          bottomTitles: AxisTitles(
              sideTitles: SideTitles(
                  showTitles: true,
                  interval: 1,
                  getTitlesWidget: (v, _) => Text('S${v.toInt()}',
                      style: const TextStyle(fontSize: 10, color: AppColors.muted)))),
        ),
        lineBarsData: [
          LineChartBarData(
            spots: spots,
            isCurved: true,
            color: AppColors.gold,
            barWidth: 3,
            dotData: const FlDotData(show: true),
            belowBarData: BarAreaData(show: true, color: AppColors.gold.withValues(alpha: 0.12)),
          ),
        ],
      )),
    );
  }
}
