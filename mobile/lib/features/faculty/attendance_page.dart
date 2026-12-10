import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../staff/first_hour.dart';
import 'data.dart';

String _hm(dynamic t) {
  final p = '$t'.split(':');
  if (p.length < 2) return '$t';
  var h = int.tryParse(p[0]) ?? 0;
  final ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 == 0 ? 12 : h % 12;
  return '$h:${p[1]} $ap';
}

/// Pick a day, see the classes you take, tap one to mark attendance.
class FacultyAttendancePage extends ConsumerStatefulWidget {
  const FacultyAttendancePage({super.key});
  @override
  ConsumerState<FacultyAttendancePage> createState() => _State();
}

class _State extends ConsumerState<FacultyAttendancePage> {
  DateTime _date = DateTime.now();
  String get _key => DateFormat('yyyy-MM-dd').format(_date);

  Future<void> _pick() async {
    final d = await showDatePicker(
        context: context,
        initialDate: _date,
        firstDate: DateTime.now().subtract(const Duration(days: 60)),
        lastDate: DateTime.now());
    if (d != null) setState(() => _date = d);
  }

  @override
  Widget build(BuildContext context) {
    final day = ref.watch(dayClassesProvider(_key));
    final today = DateFormat('yyyy-MM-dd').format(DateTime.now()) == _key;
    return Scaffold(
      appBar: AppBar(title: const Text('Attendance')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: Row(children: [
            IconButton(
                onPressed: () => setState(() => _date = _date.subtract(const Duration(days: 1))),
                icon: const Icon(Icons.chevron_left)),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: _pick,
                icon: const Icon(Icons.event, size: 18),
                label: Text(today ? 'Today, ${DateFormat('d MMM').format(_date)}' : DateFormat('EEE, d MMM yyyy').format(_date)),
              ),
            ),
            IconButton(
                onPressed: today ? null : () => setState(() => _date = _date.add(const Duration(days: 1))),
                icon: const Icon(Icons.chevron_right)),
          ]),
        ),
        Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
          TextButton.icon(
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => examDayPage())),
              icon: const Icon(Icons.event_available_outlined, size: 18),
              label: const Text('Exam day')),
          TextButton.icon(
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => pendingHoursPage())),
              icon: const Icon(Icons.pending_actions_outlined, size: 18),
              label: const Text('Pending hours')),
        ]),
        Expanded(
          child: AsyncBody(
            value: day,
            onRefresh: () => ref.reload(dayClassesProvider(_key)),
            builder: (d) {
              if (d.slots.isEmpty) {
                return const EmptyState(
                    icon: Icons.event_available_outlined,
                    title: 'No classes on this day',
                    subtitle: 'Pick another date to see its classes.');
              }
              final slots = [...d.slots]..sort((a, b) => (int.tryParse('${a['periodId']}') ?? 0).compareTo(int.tryParse('${b['periodId']}') ?? 0));
              return ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: slots.length,
                separatorBuilder: (_, __) => const SizedBox(height: 10),
                itemBuilder: (_, i) {
                  final s = slots[i];
                  final lab = s['isLabSession'] == true && s['sessionType'] == 'lab';
                  return Card(
                    child: ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                      leading: CircleAvatar(
                        backgroundColor: AppColors.beigeLight,
                        child: Text('${s['periodLabel']}',
                            style: const TextStyle(color: AppColors.maroon, fontWeight: FontWeight.w800)),
                      ),
                      title: Text('${s['subjectName']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text(
                          '${s['className']}  •  ${_hm(s['startTime'])} - ${_hm(s['endTime'])}${lab ? '  •  Lab' : ''}'),
                      trailing: const Icon(Icons.chevron_right, color: AppColors.muted),
                      onTap: () => context.push('/faculty/attendance/mark', extra: {
                        'slot': s,
                        'date': _key,
                        'students': d.studentsByClass['${s['classSectionId']}'] ?? [],
                      }),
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
