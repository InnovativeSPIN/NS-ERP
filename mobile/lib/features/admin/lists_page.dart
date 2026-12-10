import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/files.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

const _muted = TextStyle(color: AppColors.muted, fontSize: 13);

String _date(dynamic v) {
  final t = DateTime.tryParse('$v');
  return t == null ? '$v' : DateFormat('d MMM yyyy').format(t.toLocal());
}

class DepartmentsPage extends ConsumerWidget {
  const DepartmentsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: const Text('Departments')),
        body: AsyncBody(
          value: ref.watch(departmentsProvider),
          onRefresh: () => ref.refresh(departmentsProvider.future),
          builder: (list) => ListView(padding: const EdgeInsets.all(16), children: [
            for (final d in list)
              SectionCard(
                title: '${d['code']}',
                subtitle: '${d['full_name']}',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('HOD: ${d['headOfDepartment']}'),
                  Text(
                      '${d['studentCount']} students  •  ${d['facultyCount']} staff'
                      '${d['parentName'] == null ? '' : ' (shared with ${d['parentName']})'}',
                      style: _muted),
                ]),
              ),
          ]),
        ),
      );
}

class AnnouncementsPage extends ConsumerWidget {
  const AnnouncementsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: const Text('Announcements')),
        body: AsyncBody(
          value: ref.watch(announcementsProvider),
          onRefresh: () => ref.refresh(announcementsProvider.future),
          builder: (list) => list.isEmpty
              ? const EmptyState(icon: Icons.campaign_outlined, title: 'No announcements')
              : ListView(padding: const EdgeInsets.all(16), children: [
                  for (final a in list)
                    SectionCard(
                      title: '${a['title']}',
                      subtitle:
                          '${_date(a['createdAt'])}${a['creatorName'] == null ? '' : '  •  ${a['creatorName']}'}',
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${a['message'] ?? ''}'),
                        for (final f in (a['attachments'] as List? ?? []))
                          TextButton.icon(
                            icon: const Icon(Icons.attach_file),
                            label: Text('${f['name']}'),
                            onPressed: () async {
                              try {
                                await openProtectedFile('${f['url']}');
                              } catch (e) {
                                if (context.mounted) {
                                  showSnack(context, e is ApiException ? e.message : 'Could not open the file',
                                      error: true);
                                }
                              }
                            },
                          ),
                      ]),
                    ),
                ]),
        ),
      );
}

/// College events and holidays from today onwards.
class CalendarPage extends ConsumerWidget {
  const CalendarPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final today = DateFormat('yyyy-MM-dd').format(DateTime.now());
    return Scaffold(
      appBar: AppBar(title: const Text('Calendar')),
      body: AsyncBody(
        value: ref.watch(calendarProvider),
        onRefresh: () => ref.refresh(calendarProvider.future),
        builder: (data) {
          String day(dynamic v) => '$v'.length >= 10 ? '$v'.substring(0, 10) : '$v';
          final items = [
            for (final e in (data['events'] as List? ?? []))
              (
                day(e['event_date']),
                '${e['title']}',
                [e['category'], e['venue'], e['department']].where((v) => v != null && v != '').join('  •  ')
              ),
            for (final h in (data['holidays'] as List? ?? [])) (day(h['date']), '${h['name']}', 'Holiday'),
          ].where((x) => x.$1.compareTo(today) >= 0).toList()
            ..sort((a, b) => a.$1.compareTo(b.$1));
          if (items.isEmpty) return const EmptyState(icon: Icons.event_outlined, title: 'Nothing coming up');
          return ListView(padding: const EdgeInsets.all(16), children: [
            for (final x in items)
              Card(
                child: ListTile(
                  title: Text(x.$2, style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text('${_date(x.$1)}${x.$3.isEmpty ? '' : '  •  ${x.$3}'}'),
                ),
              ),
          ]);
        },
      ),
    );
  }
}
