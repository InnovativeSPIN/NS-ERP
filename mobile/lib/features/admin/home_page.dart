import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

const _muted = TextStyle(color: AppColors.muted, fontSize: 13);

Widget _header(AppUser user, String title) => Row(children: [
      UserAvatar(path: user.avatar, name: user.name, size: 52),
      const SizedBox(width: 12),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: _muted),
          Text(user.name, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
        ]),
      ),
    ]);

Widget _tiles(List<(String, String, IconData)> items) => Builder(
    builder: (context) => SizedBox(
      height: 40 + MediaQuery.textScalerOf(context).scale(64),
      child: Row(children: [
        for (var i = 0; i < items.length; i++) ...[
          if (i > 0) const SizedBox(width: 10),
          Expanded(child: StatTile(label: items[i].$1, value: items[i].$2, icon: items[i].$3, filled: i == 0)),
        ],
      ]),
    ));

/// Per-department totals from the class rows. The server files an M.E. class under its B.E.
/// department, but here an M.E. department (one with a parent) counts on its own.
List<Map<String, dynamic>> departmentTotals(List classes, List<Map<String, dynamic>> departments) {
  final pg = {for (final d in departments) if (d['parent_id'] != null) d['id']: '${d['code']}'};
  final rows = <String, Map<String, dynamic>>{};
  for (final c in classes) {
    final r = rows.putIfAbsent('${pg[c['branchId']] ?? c['department']}', () => {});
    for (final k in ['strength', 'present', 'absent', 'markedPeriods', 'scheduledPeriods', 'markedHours', 'attendedHours']) {
      r[k] = (r[k] ?? 0) + (c[k] ?? 0);
    }
  }
  return [
    for (final name in rows.keys.toList()..sort())
      if (rows[name]!['strength'] > 0) {'name': name, ...rows[name]!}
  ];
}

/// Today across the college, for the Principal and Vice Principal.
class PrincipalHomePage extends ConsumerWidget {
  const PrincipalHomePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(sessionProvider).user!;
    final provider = daySummaryProvider(DateFormat('yyyy-MM-dd').format(DateTime.now()));
    final departments = ref.watch(departmentsProvider).value ?? const [];
    return Scaffold(
      appBar: AppBar(title: const Text('Home')),
      body: AsyncBody(
        value: ref.watch(provider),
        onRefresh: () => ref.refresh(provider.future),
        builder: (data) {
          final o = data['overview'] as Map? ?? {};
          final staff = data['faculty']?['college'] as Map? ?? {};
          final away = staff['onLeave'] as List? ?? [];
          final depts = departmentTotals(data['yearSectionWise'] as List? ?? [], departments);
          return ListView(padding: const EdgeInsets.all(16), children: [
            _header(user, user.isReadOnlyPrincipal ? 'Vice Principal' : 'Principal'),
            const SizedBox(height: 16),
            _tiles([
              ('Students', '${o['totalStrength'] ?? 0}', Icons.school_outlined),
              ('Present', '${o['totalPresent'] ?? 0}', Icons.how_to_reg_outlined),
              ('Absent', '${o['totalAbsent'] ?? 0}', Icons.person_off_outlined),
            ]),
            const SizedBox(height: 12),
            SectionCard(
              title: 'Attendance today',
              icon: Icons.fact_check_outlined,
              child: Text(
                  (o['totalScheduledPeriods'] ?? 0) == 0
                      ? 'No classes scheduled today.'
                      : '${o['markedPeriods']} of ${o['totalScheduledPeriods']} periods marked  •  ${o['attendancePercentage']}% attendance',
                  style: _muted),
            ),
            const SizedBox(height: 12),
            SectionCard(
              title: 'Departments',
              icon: Icons.apartment_outlined,
              child: Column(children: [
                for (final d in depts)
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text('${d['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${d['strength']} students  •  ${d['markedPeriods']}/${d['scheduledPeriods']} periods marked'),
                    trailing: Text(d['markedHours'] == 0 ? '–' : '${(100 * d['attendedHours'] / d['markedHours']).round()}%',
                        style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.maroon)),
                  ),
              ]),
            ),
            const SizedBox(height: 12),
            SectionCard(
              title: 'Staff on leave today',
              subtitle: '${away.length} away',
              icon: Icons.badge_outlined,
              child: away.isEmpty
                  ? const Text('Nobody is recorded as away.', style: _muted)
                  : Column(children: [
                      for (final f in away)
                        ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          title: Text('${f['name']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                          subtitle: Text('${f['reason']}'),
                        ),
                    ]),
            ),
          ]);
        },
      ),
    );
  }
}

class AcademicHomePage extends ConsumerWidget {
  const AcademicHomePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(sessionProvider).user!;
    final students = ref.watch(allStudentsProvider);
    final staff = ref.watch(allFacultyProvider);
    final depts = ref.watch(departmentsProvider);
    final news = ref.watch(announcementsProvider);
    String count(AsyncValue<List> v) => v.value == null ? '–' : '${v.value!.length}';
    return Scaffold(
      appBar: AppBar(title: const Text('Home')),
      body: RefreshIndicator(
        color: AppColors.maroon,
        onRefresh: () => Future.wait([
          ref.reload(allStudentsProvider),
          ref.reload(allFacultyProvider),
          ref.reload(departmentsProvider),
          ref.reload(announcementsProvider),
        ]),
        child: ListView(padding: const EdgeInsets.all(16), children: [
          _header(user, 'Academic Admin'),
          const SizedBox(height: 16),
          _tiles([
            ('Students', count(students), Icons.school_outlined),
            ('Staff', count(staff), Icons.badge_outlined),
            ('Departments', count(depts), Icons.apartment_outlined),
          ]),
          const SizedBox(height: 12),
          SectionCard(
            title: 'Latest announcements',
            icon: Icons.campaign_outlined,
            child: news.when(
              loading: () => const SizedBox(height: 24),
              error: (e, _) => Text('$e', style: _muted),
              data: (list) => list.isEmpty
                  ? const Text('Nothing posted yet.', style: _muted)
                  : Column(children: [
                      for (final a in list.take(3))
                        ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          title: Text('${a['title']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                          onTap: () => context.push('/account/announcements'),
                        ),
                    ]),
            ),
          ),
        ]),
      ),
    );
  }
}
