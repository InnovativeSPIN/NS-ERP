import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/short_name.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../../core/resource.dart' show dig, openPdf;
import 'data.dart';

const _days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

class TimetablePage extends ConsumerStatefulWidget {
  const TimetablePage({super.key});
  @override
  ConsumerState<TimetablePage> createState() => _TimetablePageState();
}

class _TimetablePageState extends ConsumerState<TimetablePage> {
  late int _day = (DateTime.now().weekday - 1).clamp(0, 5); // Sunday falls back to Saturday

  @override
  Widget build(BuildContext context) {
    final tt = ref.watch(timetableProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Timetable')),
      body: AsyncBody(
        value: tt,
        onRefresh: () {
          ref.invalidate(classChangesProvider);
          return ref.refresh(timetableProvider.future);
        },
        builder: (d) {
          final slots = ((d['slots'] as List?) ?? const [])
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
          if (slots.isEmpty) {
            return const EmptyState(
                icon: Icons.calendar_month_outlined,
                title: 'No timetable published',
                subtitle: 'Your class timetable will appear here.');
          }
          final master = d['timetableMaster'] is Map ? d['timetableMaster'] as Map : const {};
          final cls = master['class'] is Map ? (master['class'] as Map)['name'] : null;
          final today = slots.where((s) => s['day'] == _days[_day]).toList()
            ..sort((a, b) => (_p(a)['id'] as num).compareTo(_p(b)['id'] as num));

          final altered = changesOn(ref.watch(classChangesProvider).value ?? const [], _days[_day]);

          return Column(children: [
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                icon: const Icon(Icons.picture_as_pdf_outlined, size: 18),
                label: const Text('Download timetable'),
                onPressed: () => openPdf(context, 'Timetable ${cls ?? ''}', [
                  for (final s in [...slots]..sort((a, b) {
                      final day = _days.indexOf('${a['day']}') - _days.indexOf('${b['day']}');
                      return day != 0 ? day : (_p(a)['id'] as num).compareTo(_p(b)['id'] as num);
                    }))
                    {
                      'day': s['day'],
                      'period': _p(s)['periodNumber'] ?? _p(s)['id'],
                      'code': dig(s, 'subject.code'),
                      'subject': dig(s, 'subject.name'),
                      'faculty': dig(s, 'faculty.name'),
                      'room': s['room'],
                    }
                ]),
              ),
            ),
            if (cls != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
                child: Align(
                    alignment: Alignment.centerLeft,
                    child: Text('$cls  •  ${master['academicYear'] ?? ''}',
                        style: const TextStyle(color: AppColors.muted))),
              ),
            SizedBox(
              height: 56,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                itemCount: _days.length,
                separatorBuilder: (_, __) => const SizedBox(width: 8),
                itemBuilder: (_, i) => ChoiceChip(
                  label: Text(_days[i].substring(0, 3)),
                  selected: i == _day,
                  selectedColor: AppColors.maroon,
                  labelStyle: TextStyle(
                      color: i == _day ? Colors.white : AppColors.maroon,
                      fontWeight: FontWeight.w700),
                  onSelected: (_) => setState(() => _day = i),
                ),
              ),
            ),
            Expanded(
              child: ListView(padding: const EdgeInsets.all(16), children: [
                if (today.isEmpty)
                  const Padding(
                      padding: EdgeInsets.symmetric(vertical: 24),
                      child: Center(child: Text('No classes', style: TextStyle(color: AppColors.muted)))),
                for (final s in today) ...[
                  Padding(padding: const EdgeInsets.only(bottom: 10), child: _SlotCard(slot: s)),
                  for (final c in altered)
                    if (c['periodSlotId'] == _p(s)['id']) Padding(padding: const EdgeInsets.fromLTRB(8, 0, 8, 10), child: changeLine(c)),
                ],
                Card(
                  child: Column(children: [
                    const ListTile(title: Text('Class Administration', style: TextStyle(fontWeight: FontWeight.w700))),
                    for (final (role, who) in [
                      ('Class Coordinator', master['classCoordinator']),
                      ('Assistant Coordinator', master['assistantCoordinator']),
                    ])
                      if (who != null || role == 'Class Coordinator')
                        ListTile(
                          leading: const Icon(Icons.person_outline, color: AppColors.maroon),
                          title: Text(_personName(who)),
                          subtitle: Text([role, if (who is Map && who['email'] != null) '${who['email']}'].join('  •  ')),
                        ),
                  ]),
                ),
              ]),
            ),
          ]);
        },
      ),
    );
  }

  Map<String, dynamic> _p(Map s) =>
      s['period'] is Map ? Map<String, dynamic>.from(s['period'] as Map) : {'id': 0};
}

String _personName(dynamic p) {
  if (p is String) return p;
  if (p is! Map) return 'Not assigned';
  final full = '${p['firstName'] ?? ''} ${p['lastName'] ?? ''}'.trim();
  final name = '${p['name'] ?? p['Name'] ?? p['full_name'] ?? full}';
  return name.isEmpty ? 'Not assigned' : name;
}

class _SlotCard extends ConsumerWidget {
  final Map<String, dynamic> slot;
  const _SlotCard({required this.slot});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final typed = ref.watch(shortNamesProvider).value ?? const <String, dynamic>{};
    final p = slot['period'] is Map ? slot['period'] as Map : const {};
    final subj = slot['subject'] is Map ? slot['subject'] as Map : null;
    final fac = slot['faculty'] is Map ? slot['faculty'] as Map : null;
    final room = '${slot['room'] ?? ''}';
    final alt = slot['isAlteration'] == true;
    return Card(
      child: IntrinsicHeight(
        child: Row(children: [
          Container(
            width: 84,
            padding: const EdgeInsets.all(12),
            decoration: const BoxDecoration(
              color: AppColors.beigeLight,
              borderRadius: BorderRadius.horizontal(left: Radius.circular(16)),
            ),
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              Text('${p['label'] ?? ''}',
                  style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.maroon)),
              const SizedBox(height: 4),
              Text('${_t(p['startTime'])}\n${_t(p['endTime'])}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 11, color: AppColors.muted)),
            ]),
          ),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(subj?['name']?.toString() ?? 'Free period',
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                if (subj?['code'] != null)
                  Text('${shortName(typed, subj!['code'], subj['name'])}  •  ${subj['code']}',
                      style: const TextStyle(fontSize: 12, color: AppColors.muted)),
                const SizedBox(height: 6),
                Wrap(spacing: 10, runSpacing: 4, children: [
                  if (fac?['name'] != null) _meta(Icons.person_outline, '${fac!['name']}'),
                  if (room.isNotEmpty) _meta(Icons.meeting_room_outlined, room),
                  if (alt) _meta(Icons.swap_horiz, 'Altered'),
                ]),
              ]),
            ),
          ),
        ]),
      ),
    );
  }

  String _t(dynamic v) {
    final s = '$v';
    return s.length >= 5 ? s.substring(0, 5) : s;
  }

  Widget _meta(IconData i, String t) => Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(i, size: 14, color: AppColors.gold),
        const SizedBox(width: 4),
        Text(t, style: const TextStyle(fontSize: 12, color: AppColors.muted)),
      ]);
}
