import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../admin/data.dart';
import 'data.dart';

/// Where one tab of the list comes from and how each row reads.
class PeopleSource {
  final FutureProvider<List<Map<String, dynamic>>> provider;
  final (String, String) Function(Map<String, dynamic>) label;
  final Map<String, Object?> Function(Map<String, dynamic>) details;
  const PeopleSource(this.provider, this.label, this.details);
}

String _join(List<Object?> parts) => parts.where((v) => v != null && v != '').join('  •  ');
String _name(Map s) => '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim();

Map<String, Object?> _studentDetails(Map s) => {
      'Register no.': s['studentId'],
      'Gender': s['gender'],
      'Class': s['class']?['name'],
      'Batch': s['batch'],
      'Semester': s['semester'],
      'Phone': s['phone'],
      'Email': s['email'],
    };

Map<String, Object?> _staffDetails(Map f) => {
      'Staff code': f['faculty_college_code'],
      'Department': f['department']?['short_name'],
      'Designation': f['designation'],
      'Gender': f['gender'],
      'Phone': f['phone_number'],
      'Email': f['email'],
    };

class HodPeoplePage extends StatelessWidget {
  const HodPeoplePage({super.key});

  @override
  Widget build(BuildContext context) => PeoplePage(
        students: PeopleSource(hodStudentsProvider,
            (s) => (_name(s), _join([s['studentId'], s['class']?['name']])), _studentDetails),
        staff: PeopleSource(hodFacultyProvider,
            (f) => ('${f['Name']}', _join([f['faculty_college_code'], f['designation']])), _staffDetails),
      );
}

/// The Principal's lists come from the principal routes, which are already flat.
class PrincipalPeoplePage extends StatelessWidget {
  const PrincipalPeoplePage({super.key});

  @override
  Widget build(BuildContext context) => PeoplePage(
        students: PeopleSource(
          principalStudentsProvider,
          (s) => (
            '${s['name']}',
            _join([
              s['regNo'],
              '${s['year']} ${s['branch'] == '' ? s['department'] : s['branch']}',
              s['section'] == '-' ? null : s['section']
            ])
          ),
          (s) => {
            'Register no.': s['regNo'],
            'Gender': s['gender'],
            'Department': s['department'],
            'Programme': s['programme'],
            'Batch': s['batch'],
            'Semester': s['semester'],
            'Phone': s['phone'],
            'Email': s['email'],
          },
        ),
        staff: PeopleSource(
          principalFacultyProvider,
          (f) => ('${f['name']}', _join([f['code'], f['department'], f['designation']])),
          (f) => {
            'Staff code': f['code'],
            'Department': f['department'],
            'Designation': f['designation'],
            'Qualification': f['qualification'],
            'Status': f['status'],
            'Phone': f['phone'],
            'Email': f['email'],
          },
        ),
      );
}

class AcademicPeoplePage extends StatelessWidget {
  const AcademicPeoplePage({super.key});

  @override
  Widget build(BuildContext context) => PeoplePage(
        students: PeopleSource(allStudentsProvider,
            (s) => (_name(s), _join([s['studentId'], s['class']?['name']])), _studentDetails),
        staff: PeopleSource(
            allFacultyProvider,
            (f) => ('${f['Name']}', _join([f['faculty_college_code'], f['department']?['short_name'], f['designation']])),
            _staffDetails),
      );
}

class PeoplePage extends ConsumerStatefulWidget {
  final PeopleSource students, staff;
  const PeoplePage({super.key, required this.students, required this.staff});
  @override
  ConsumerState<PeoplePage> createState() => _State();
}

class _State extends ConsumerState<PeoplePage> {
  String _query = '';

  void _details(String name, Map<String, Object?> rows) => showModalBottomSheet<void>(
        context: context,
        showDragHandle: true,
        isScrollControlled: true,
        builder: (_) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(name, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              for (final e in rows.entries)
                if (e.value != null && '${e.value}'.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      SizedBox(width: 110, child: Text(e.key, style: const TextStyle(color: AppColors.muted))),
                      Expanded(child: SelectableText('${e.value}')),
                    ]),
                  ),
            ]),
          ),
        ),
      );

  Widget _list(PeopleSource src) => AsyncBody(
        value: ref.watch(src.provider),
        onRefresh: () => ref.refresh(src.provider.future),
        builder: (all) {
          final list = all.where((p) {
            final l = src.label(p);
            return '${l.$1} ${l.$2}'.toLowerCase().contains(_query);
          }).toList();
          if (list.isEmpty) return const EmptyState(icon: Icons.person_search_outlined, title: 'Nobody found');
          return ListView.separated(
            itemCount: list.length,
            separatorBuilder: (_, __) => const Divider(height: 1),
            itemBuilder: (_, i) {
              final l = src.label(list[i]);
              return ListTile(
                leading: Text('${i + 1}', style: const TextStyle(color: AppColors.muted)),
                title: Text(l.$1, style: const TextStyle(fontWeight: FontWeight.w600)),
                subtitle: Text(l.$2),
                onTap: () => _details(l.$1, src.details(list[i])),
              );
            },
          );
        },
      );

  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: 2,
        child: Scaffold(
          appBar: AppBar(
            title: const Text('People'),
            bottom: const TabBar(tabs: [Tab(text: 'Students'), Tab(text: 'Staff')]),
          ),
          body: Column(children: [
            Padding(
              padding: const EdgeInsets.all(12),
              child: TextField(
                decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search name, number or class'),
                onChanged: (v) => setState(() => _query = v.trim().toLowerCase()),
              ),
            ),
            Expanded(child: TabBarView(children: [_list(widget.students), _list(widget.staff)])),
          ]),
        ),
      );
}
