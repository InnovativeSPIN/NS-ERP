import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';

final _api = Api.instance;

List<Map<String, dynamic>> _list(dynamic v) =>
    v is List ? [for (final e in v) Map<String, dynamic>.from(e as Map)] : [];
Map<String, dynamic> _map(dynamic v) => v is Map ? Map<String, dynamic>.from(v) : {};

String _pad(dynamic v) => '$v'.replaceAllMapped(RegExp(r'\d+'), (m) => m[0]!.padLeft(20, '0'));

/// Whole-college attendance for one day (yyyy-MM-dd): overview, departments, classes, staff away.
final daySummaryProvider = FutureProvider.autoDispose.family<Map<String, dynamic>, String>(
    (ref, date) async => _map(await _api.data('/executive/daily-attendance', query: {'date': date})));

final classHoursProvider = FutureProvider.autoDispose.family<List<Map<String, dynamic>>, (int, String)>(
    (ref, key) async => _list(await _api.data('/principal/attendance/hours', query: {'classId': key.$1, 'date': key.$2})));

/// Students by register number. The Principal and Academic admin may read different routes.
final principalStudentsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async =>
    _list(await _api.data('/principal/students'))..sort((a, b) => _pad(a['regNo']).compareTo(_pad(b['regNo']))));

final principalFacultyProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async =>
    _list(await _api.data('/principal/faculty'))
      ..sort((a, b) => _pad('${a['department']} ${a['code']}').compareTo(_pad('${b['department']} ${b['code']}'))));

final allStudentsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async =>
    _list(await _api.data('/students', query: {'limit': 0}))
      ..sort((a, b) => _pad(a['studentId']).compareTo(_pad(b['studentId']))));

final allFacultyProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  String key(Map f) => _pad('${f['department']?['short_name']} ${f['faculty_college_code']}');
  return _list(await _api.data('/faculty', query: {'limit': 0}))..sort((a, b) => key(a).compareTo(key(b)));
});

final departmentsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/departments')));

final announcementsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/announcements')));

final calendarProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (ref) async => _map(await _api.data('/principal/events')));
