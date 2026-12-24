import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';

final _api = Api.instance;

Map<String, dynamic> _map(dynamic v) =>
    v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};
List<Map<String, dynamic>> _list(dynamic v) =>
    v is List ? v.map((e) => _map(e)).toList() : <Map<String, dynamic>>[];

final facultyProfileProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (ref) async => _map(await _api.data('/faculty/me/profile')));

final subjectsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/faculty/me/subjects')));

/// `{timetables: [{class, slots, ...}]}` - one entry per class the faculty teaches.
final facultyTimetableProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(_map(await _api.get('/timetable-display/my-timetable'))['timetables']));

/// The classes a faculty takes on [date] (yyyy-MM-dd) with each class's students.
class DayClasses {
  final List<Map<String, dynamic>> slots;
  final Map<String, List<Map<String, dynamic>>> studentsByClass;
  DayClasses(this.slots, this.studentsByClass);
}

final dayClassesProvider = FutureProvider.autoDispose.family<DayClasses, String>((ref, date) async {
  final d = _map(await _api.data('/attendance/faculty/timetable/$date'));
  final by = _map(d['studentsByClass']);
  return DayClasses(_list(d['slots']), {for (final e in by.entries) e.key: _list(e.value)});
});

/// Existing attendance for one class period, if any: `{status, marks{studentId: P/A/OD}}`.
class ExistingAttendance {
  final String status;
  final Map<String, String> marks;
  ExistingAttendance(this.status, this.marks);
}

final existingAttendanceProvider =
    FutureProvider.autoDispose.family<ExistingAttendance?, Map<String, String>>((ref, q) async {
  final rows = _list(await _api.data('/attendance', query: q));
  final period = q['period'];
  for (final r in rows) {
    if ('${r['period']}' == period || '${r['subjectId']}' == q['subject']) {
      final marks = <String, String>{};
      for (final s in (r['students'] is List ? r['students'] as List : [])) {
        final m = _map(s);
        marks['${m['studentId']}'] = '${m['status']}';
      }
      return ExistingAttendance('${r['approvalStatus'] ?? 'submitted'}', marks);
    }
  }
  return null;
});

final menteesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(_map(await _api.get('/faculty/mentorship/my-mentees'))['data']));

final leaveBalanceProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (ref) async => _map(await _api.data('/leave/balance')));

final myLeavesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/leave/my-leaves')));

final colleaguesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/faculty/me/department-colleagues')));

class FacultyNotifications {
  final List<Map<String, dynamic>> items;
  final int unread;
  FacultyNotifications(this.items, this.unread);
}

final facultyNotificationsProvider = FutureProvider.autoDispose<FacultyNotifications>((ref) async {
  final items = _list(await _api.data('/leave/notifications'));
  return FacultyNotifications(items, items.where((n) => n['isRead'] != true).length);
});

final facultyUnreadProvider = Provider.autoDispose<int>(
    (ref) => ref.watch(facultyNotificationsProvider).value?.unread ?? 0);

/// Topics still to be covered for a subject in a class (for the attendance coverage note).
final pendingTopicsProvider =
    FutureProvider.autoDispose.family<List<Map<String, dynamic>>, Map<String, String>>((ref, q) async {
  try {
    return _list(await _api.data('/faculty/academics/course-plans/pending', query: q));
  } catch (_) {
    return <Map<String, dynamic>>[]; // optional: attendance can still be taken
  }
});

// ---------- approvals ----------
Future<List<Map<String, dynamic>>> _rows(String path) async => _list(await _api.data(path));

final ciLeavesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) => _rows('/student-leaves/approvals/pending/class-incharge'));
final mentorLeavesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) => _rows('/student-leaves/approvals/pending/mentor'));
final studentCancellationsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) => _rows('/student-leaves/approvals/pending/cancellations'));
final hodStudentLeavesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) => _rows('/student-leaves/approvals/pending/dept-admin'));
final ciProjectsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) => _rows('/student/projects/class-incharge?approvalStatus=pending'));
final ciCertificatesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) => _rows('/student/certifications/class-incharge?approvalStatus=pending'));
final ciSportsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) => _rows('/student/extracurricular/sports/class-incharge?approvalStatus=pending'));
final ciEventsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) => _rows('/student/extracurricular/events/class-incharge?approvalStatus=pending'));

final substitutionLeavesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final me = await ref.watch(facultyProfileProvider.future);
  return _rows('/faculty/alteration/pending/${me['faculty_id']}');
});
final periodRequestsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) => _rows('/faculty/alteration-plan/my-requests'));

/// Class hours and department work colleagues gave this teacher on a leave, on-duty or permission form.
final leaveFormRequestsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final d = await Api.instance.data('/staff-leave/approvals') as Map;
  return [...d['classes'] as List? ?? const [], ...d['works'] as List? ?? const []].map((e) => Map<String, dynamic>.from(e as Map)).toList();
});

/// Subject-class pairs this teacher is assigned to.
final assignmentsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) => _rows('/faculty/academics/my-subjects'));

/// Approved leave cover still to come for the signed-in teacher.
final timetableChangesProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>(
    (ref) async => _list(await _api.data('/timetable-display/changes/faculty/me')));

/// The same for one class, for the HOD's class view.
final classTimetableChangesProvider = FutureProvider.autoDispose.family<List<Map<String, dynamic>>, int>(
    (ref, id) async => _list(await _api.data('/timetable-display/changes/class/$id')));
