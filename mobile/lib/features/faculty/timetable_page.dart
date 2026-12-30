import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/short_name.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../staff/timetable_sheet.dart';
import 'data.dart';

const _days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

String _hm(dynamic t) {
  final p = '$t'.split(':');
  if (p.length < 2) return '$t';
  var h = int.tryParse(p[0]) ?? 0;
  final ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 == 0 ? 12 : h % 12;
  return '$h:${p[1]} $ap';
}

/// Day-by-day timetable. Also used by the HOD for any class ([source] + [header]).
class FacultyTimetablePage extends ConsumerStatefulWidget {
  final FutureProvider<List<Map<String, dynamic>>>? source;
  final PreferredSizeWidget? header;
  final int? classId; // whose changes to mark when [source] is a class
  const FacultyTimetablePage({super.key, this.source, this.header, this.classId});
  @override
  ConsumerState<FacultyTimetablePage> createState() => _State();
}

class _State extends ConsumerState<FacultyTimetablePage> {
  late int _day = DateTime.now().weekday > 6 ? 0 : DateTime.now().weekday - 1;

  @override
  Widget build(BuildContext context) {
    final source = widget.source ?? facultyTimetableProvider;
    final tt = ref.watch(source);
    final typed = ref.watch(shortNamesProvider).value ?? const <String, dynamic>{};
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.header == null ? 'My Timetable' : 'Timetable'),
        bottom: widget.header,
        actions: [
          IconButton(
            tooltip: 'Download timetable',
            icon: const Icon(Icons.download_outlined),
            onPressed: (tt.value?.isEmpty ?? true) ? null : () => downloadTimetableSheet(context, widget.classId != null ? 'class' : 'faculty', widget.classId ?? 'me'),
          ),
        ],
      ),
      body: AsyncBody(
        value: tt,
        onRefresh: () {
          ref.invalidate(timetableChangesProvider);
          ref.invalidate(classTimetableChangesProvider);
          return ref.refresh(source.future);
        },
        builder: (list) {
          // Every class the faculty teaches, flattened for the chosen day
          final rows = <Map<String, dynamic>>[];
          for (final t in list) {
            final cls = (t['class'] is Map ? t['class']['name'] : '') ?? '';
            for (final s in (t['slots'] is List ? t['slots'] as List : [])) {
              final m = Map<String, dynamic>.from(s as Map);
              if (m['day'] == _days[_day] && m['subject'] != null) rows.add({...m, 'className': cls});
            }
          }
          rows.sort((a, b) => '${a['period']['startTime']}'.compareTo('${b['period']['startTime']}'));
          // a lecture and a lab of one class in the same hour are one row
          final hours = <String, List<Map<String, dynamic>>>{};
          for (final r in rows) {
            hours.putIfAbsent('${r['period']['id']}|${r['className']}', () => []).add(r);
          }
          final grouped = hours.values.toList();
          String what(Map<String, dynamic> r) =>
              '${shortName(typed, r['subject']['code'], r['subject']['name'])}  •  ${r['subject']['name']}${r['sessionType'] == 'lab' ? ' (Lab)' : ''}';
          final changes = ref.watch(widget.classId == null ? timetableChangesProvider : classTimetableChangesProvider(widget.classId!)).value ?? const [];
          final altered = changesOn(changes, _days[_day]);
          // hours this teacher covers that day are extra: they are not in their own rows
          final covers = [for (final c in altered) if (c['mine'] == true) c];
          return Column(children: [
            if (changes.isNotEmpty)
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 160),
                child: SingleChildScrollView(
                  child: SectionCard(
                    title: 'Changes for approved leave',
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      for (final c in changes)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 4),
                          child: Text('${DateFormat('EEE d MMM').format(DateTime.parse('${c['date']}'))}, period ${c['periodLabel']}  •  ${c['className']}  •  ${c['subject']}: '
                              '${c['mine'] == true ? 'you take it' : '${c['substitute']} takes it'} for ${c['original']}'),
                        ),
                    ]),
                  ),
                ),
              ),
            SizedBox(
              height: 52,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                children: [
                  for (var i = 0; i < _days.length; i++)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(_days[i].substring(0, 3)),
                        selected: _day == i,
                        showCheckmark: false,
                        selectedColor: AppColors.maroon,
                        labelStyle: TextStyle(color: _day == i ? Colors.white : AppColors.maroon, fontWeight: FontWeight.w700),
                        onSelected: (_) => setState(() => _day = i),
                      ),
                    ),
                ],
              ),
            ),
            Expanded(
              child: list.isEmpty
                  ? const EmptyState(
                      icon: Icons.calendar_month_outlined,
                      title: 'No timetable yet',
                      subtitle: 'Your classes will appear here once the timetable is published.')
                  : rows.isEmpty && covers.isEmpty
                      ? const EmptyState(icon: Icons.free_breakfast_outlined, title: 'No classes this day')
                      : ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: grouped.length + covers.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 10),
                          itemBuilder: (_, i) {
                            if (i >= grouped.length) {
                              final c = covers[i - grouped.length];
                              return Card(
                                child: ListTile(
                                  leading: CircleAvatar(
                                    backgroundColor: AppColors.beigeLight,
                                    child: Text('${c['periodLabel']}', style: const TextStyle(color: AppColors.maroon, fontWeight: FontWeight.w800)),
                                  ),
                                  title: Text('${c['subject']}  •  ${c['className']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                                  subtitle: changeLine(c),
                                ),
                              );
                            }
                            final r = grouped[i].first;
                            return Card(
                              child: ListTile(
                                leading: CircleAvatar(
                                  backgroundColor: AppColors.beigeLight,
                                  child: Text('${r['period']['label']}',
                                      style: const TextStyle(color: AppColors.maroon, fontWeight: FontWeight.w800)),
                                ),
                                title: Row(children: [
                                  for (final (n, x) in grouped[i].indexed)
                                    Expanded(
                                        child: Padding(
                                            padding: EdgeInsets.only(left: n == 0 ? 0 : 8),
                                            child: Text(what(x), style: const TextStyle(fontWeight: FontWeight.w700)))),
                                ]),
                                subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                  Text(
                                      '${r['className']}  •  ${_hm(r['period']['startTime'])} - ${_hm(r['period']['endTime'])}'
                                      '${widget.source != null && r['faculty'] is Map ? '  •  ${r['faculty']['name']}' : ''}'
                                      '${r['room'] != null ? '  •  ${r['room']}' : ''}'),
                                  for (final c in altered)
                                    if (c['mine'] != true && c['periodSlotId'] == r['period']['id']) changeLine(c),
                                ]),
                              ),
                            );
                          },
                        ),
            ),
          ]);
        },
      ),
    );
  }
}
