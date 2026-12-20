import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/session.dart';

final _api = Api.instance;

Map<String, dynamic> _map(dynamic v) =>
    v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};
List<Map<String, dynamic>> _list(dynamic v) =>
    v is List ? v.map((e) => _map(e)).toList() : <Map<String, dynamic>>[];

final profileProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (ref) async => _map(await _api.data('/students/me/profile')));

final internalMarksProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/student/marks/internal')));
final marksSummaryProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (ref) async => _map(await _api.data('/student/marks/summary')));

final marksProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/student/marks')));

final attendanceProvider = FutureProvider.autoDispose<Map<String, dynamic>>((ref) async {
  final id = ref.watch(sessionProvider).user?.id;
  return _map(await _api.data('/student/attendance/student/$id'));
});

/// `{student, timetableMaster, slots}` or an empty map when none is published.
final timetableProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (ref) async => _map(await _api.data('/timetable-display/my-class-timetable')));

class NotificationsData {
  final List<Map<String, dynamic>> items;
  final int unread;
  NotificationsData(this.items, this.unread);
}

final notificationsProvider = FutureProvider.autoDispose<NotificationsData>((ref) async {
  final body = await _api.get('/student/notifications', query: {'limit': 200});
  final b = _map(body);
  return NotificationsData(_list(b['data']), int.tryParse('${b['unreadCount']}') ?? 0);
});

final leavesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/student-leaves/approvals/my-applications')));

final disciplinaryProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/student/disciplinary')));

final projectsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/student/projects')));

final certificationsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/student/certifications')));

final sportsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/student/extracurricular/sports')));

final eventsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/student/extracurricular/events')));

final performanceProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (ref) async => _map(await _api.data('/performance/me')));

final syllabusProvider = FutureProvider.autoDispose.family<List<Map<String, dynamic>>, int>(
    (ref, semester) async => _list(await _api.data('/student/syllabus', query: {'semester': semester})));

/// Number of unread notifications, for the bell badge.
final unreadCountProvider = Provider.autoDispose<int>(
    (ref) => ref.watch(notificationsProvider).value?.unread ?? 0);

/// Approved leave cover still to come for the student's class.
final classChangesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async =>
    [for (final c in await Api.instance.data('/timetable-display/changes/class/me') as List) Map<String, dynamic>.from(c as Map)]);
