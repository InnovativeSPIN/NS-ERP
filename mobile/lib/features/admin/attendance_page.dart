import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

const _muted = TextStyle(color: AppColors.muted, fontSize: 13);

/// Class-by-class attendance for a chosen day; tap a class for its hours.
class PrincipalAttendancePage extends ConsumerStatefulWidget {
  const PrincipalAttendancePage({super.key});
  @override
  ConsumerState<PrincipalAttendancePage> createState() => _State();
}

class _State extends ConsumerState<PrincipalAttendancePage> {
  DateTime _day = DateUtils.dateOnly(DateTime.now());

  void _hours(int classId, String name, String date) => showModalBottomSheet<void>(
        context: context,
        showDragHandle: true,
        builder: (_) => Consumer(builder: (context, ref, __) {
          final provider = classHoursProvider((classId, date));
          return AsyncBody(
            value: ref.watch(provider),
            onRefresh: () => ref.refresh(provider.future),
            builder: (hours) => hours.isEmpty
                ? EmptyState(icon: Icons.event_available, title: 'No periods for $name')
                : ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), children: [
                    Text(name, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                    for (final h in hours)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: Text('${h['hour']}',
                            style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.maroon)),
                        title: Text('${h['subject'] ?? h['code'] ?? ''}'),
                        subtitle: Text('${h['faculty'] ?? ''}\n'
                            '${h['total'] == null ? 'Not marked' : '${h['present']} present, ${h['absent']} absent, ${h['od']} OD'}'),
                      ),
                  ]),
          );
        }),
      );

  @override
  Widget build(BuildContext context) {
    final date = DateFormat('yyyy-MM-dd').format(_day);
    final today = DateUtils.dateOnly(DateTime.now());
    final provider = daySummaryProvider(date);
    return Scaffold(
      appBar: AppBar(title: const Text('Attendance')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(8, 8, 8, 0),
          child: Row(children: [
            IconButton(
                onPressed: () => setState(() => _day = _day.subtract(const Duration(days: 1))),
                icon: const Icon(Icons.chevron_left)),
            Expanded(
              child: OutlinedButton.icon(
                icon: const Icon(Icons.event),
                label: Text(_day == today
                    ? 'Today, ${DateFormat('d MMM').format(_day)}'
                    : DateFormat('EEE, d MMM yyyy').format(_day)),
                onPressed: () async {
                  final picked = await showDatePicker(
                      context: context, initialDate: _day, firstDate: DateTime(2020), lastDate: today);
                  if (picked != null) setState(() => _day = picked);
                },
              ),
            ),
            IconButton(
                onPressed: _day == today ? null : () => setState(() => _day = _day.add(const Duration(days: 1))),
                icon: const Icon(Icons.chevron_right)),
          ]),
        ),
        Expanded(
          child: AsyncBody(
            value: ref.watch(provider),
            onRefresh: () => ref.refresh(provider.future),
            builder: (data) {
              final classes =
                  (data['yearSectionWise'] as List? ?? []).where((c) => (c['strength'] ?? 0) > 0).toList();
              if (classes.isEmpty) return const EmptyState(icon: Icons.event_busy_outlined, title: 'No classes found');
              return ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: classes.length,
                itemBuilder: (_, i) {
                  final c = classes[i];
                  final counted = (c['present'] ?? 0) + (c['absent'] ?? 0) > 0;
                  return Card(
                    child: ListTile(
                      title: Text('${c['className']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text('${c['markedPeriods']}/${c['scheduledPeriods']} periods marked\n'
                          '${counted ? '${c['present']} present, ${c['absent']} absent of ${c['strength']}' : '${c['strength']} students, not marked'}'),
                      trailing: Text(counted ? '${c['percentage']}%' : '–',
                          style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.maroon)),
                      onTap: () => _hours(c['classId'] as int, '${c['className']}', date),
                    ),
                  );
                },
              );
            },
          ),
        ),
        const Padding(padding: EdgeInsets.all(4), child: Text('Tap a class to see it period by period', style: _muted)),
      ]),
    );
  }
}
