import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../faculty/timetable_page.dart';
import 'data.dart';

/// The HOD's own timetable, or any active class of the department.
class HodTimetablePage extends ConsumerStatefulWidget {
  const HodTimetablePage({super.key});
  @override
  ConsumerState<HodTimetablePage> createState() => _State();
}

class _State extends ConsumerState<HodTimetablePage> {
  int _classId = 0; // 0 = my own timetable

  @override
  Widget build(BuildContext context) {
    final classes = ref.watch(hodClassesProvider).value ?? [];
    return FacultyTimetablePage(
      source: _classId == 0 ? null : classTimetableProvider(_classId),
      classId: _classId == 0 ? null : _classId,
      header: PreferredSize(
        preferredSize: const Size.fromHeight(104),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
          child: Column(children: [DropdownButton<int>(
            value: _classId,
            isExpanded: true,
            style: const TextStyle(color: AppColors.maroon, fontWeight: FontWeight.w700, fontSize: 15),
            items: [
              const DropdownMenuItem(value: 0, child: Text('My timetable')),
              for (final c in classes) DropdownMenuItem(value: c['id'] as int, child: Text('${c['name']}')),
            ],
            onChanged: (v) => setState(() => _classId = v ?? 0),
          ),
          // assigning hours, the CSV template and bulk upload live in the editor
          SizedBox(
            width: double.infinity,
            height: 40,
            child: OutlinedButton.icon(
                icon: const Icon(Icons.edit_calendar_outlined, size: 18),
                label: const Text('Assign timetable / bulk upload'),
                onPressed: () => context.push('/staff/timetable-editor')),
          ),
          ]),
        ),
      ),
    );
  }
}
