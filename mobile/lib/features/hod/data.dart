import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../faculty/data.dart';

final _api = Api.instance;

List<Map<String, dynamic>> _list(dynamic v) =>
    v is List ? [for (final e in v) Map<String, dynamic>.from(e as Map)] : [];
Map<String, dynamic> _map(dynamic v) => v is Map ? Map<String, dynamic>.from(v) : {};

/// Numeric-aware order, so register numbers and staff codes read in sequence.
int _natural(dynamic a, dynamic b) {
  String pad(dynamic v) => '$v'.replaceAllMapped(RegExp(r'\d+'), (m) => m[0]!.padLeft(20, '0'));
  return pad(a).compareTo(pad(b));
}

Future<dynamic> _departmentId(Ref ref) async =>
    (await ref.watch(facultyProfileProvider.future))['department_id'];

final hodStudentsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final rows = _list(await _api.data('/students/department/${await _departmentId(ref)}'));
  return rows..sort((a, b) => _natural(a['studentId'], b['studentId']));
});

final hodFacultyProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final rows = _list(await _api.data('/faculty', query: {'department': await _departmentId(ref), 'limit': 0}));
  return rows..sort((a, b) => _natural(a['faculty_college_code'], b['faculty_college_code']));
});

final hodClassesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final rows = _list(await _api.data('/classes', query: {'department_id': await _departmentId(ref), 'active_timetable': 1}));
  return rows.where((c) => c['status'] == 'active').toList()
    ..sort((a, b) => '${a['name']}'.compareTo('${b['name']}'));
});

/// One class's timetable, shaped like `/my-timetable` so the same screen shows it.
final classTimetableProvider =
    FutureProvider.autoDispose.family<List<Map<String, dynamic>>, int>((ref, classId) async {
  final r = _map(await _api.get('/timetable-display/view/$classId'));
  return [
    {'class': {'name': _map(r['timetableMaster'])['className']}, 'slots': r['slots'] ?? []}
  ];
});

final pendingLeavesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/leave/pending-approvals', query: {'limit': 100})));

/// Every scheduled class period of the department today, with its attendance status.
final dayMonitorProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (ref) async => _map(await _api.data('/attendance/hod/daily-monitor')));

final liveClassesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/timetable-display/live')));
