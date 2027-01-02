// The server names a notification's page by its website address; this is the matching screen in the app.
import 'package:go_router/go_router.dart';

import 'session.dart';

String? notificationRoute(String path, AppUser user) {
  bool has(String word) => path.contains(word);
  final student = user.isStudent;
  final office = user.isPrincipal;
  if (has('announcement') || has('circular')) {
    return student ? '/student/announcements' : user.isFaculty || user.isHod ? '/faculty/announcements' : '/account/announcements';
  }
  if (student) {
    if (has('portfolio')) return '/student/portfolio';
    if (has('leave')) return '/student/leave';
    if (has('timetable')) return '/student/timetable';
    if (has('attendance')) return '/student/attendance';
    if (has('mark') || has('result')) return '/student/marks';
    return null;
  }
  // a cancellation request waiting for the Super Admin
  if (user.isSuperAdmin) {
    return has('superadmin/leave') ? '/super/leave' : has('superadmin/feedback') ? '/super/feedback' : null;
  }
  if (office) return has('leave') || has('approv') ? '/principal/approvals' : null;
  if (!user.isFaculty && !user.isHod) return null;
  if (has('communication')) return '/staff/queries';
  if (has('course-plan-approvals')) return '/staff/plan-approvals';
  if (has('course-plan') || has('course plan')) return '/staff/course-plans';
  // a student's leave waiting for the HOD
  if (has('department-admin/leave') && has('student=1')) return '/hod/approvals';
  if (has('alteration') || (has('leave') && has('tab=approvals'))) return '/faculty/substitutions';
  if (has('department-admin/leave')) return '/hod/approvals';
  if (has('leave')) return '/faculty/leave';
  if (has('timetable')) return user.isHod ? '/hod/timetable' : '/faculty/timetable';
  if (has('attendance')) return user.isHod ? '/hod/my-attendance' : '/faculty/attendance';
  if (has('class-incharge')) return '/faculty/class-incharge';
  return null;
}

/** Bottom-tab screens are switched to; the rest open on top, so Back returns. */
void openRoute(GoRouter router, String route) {
  const tabs = ['/student/attendance', '/student/marks', '/student/timetable', '/faculty/attendance', '/faculty/timetable',
    '/hod/approvals', '/hod/timetable', '/principal/approvals'];
  tabs.contains(route) ? router.go(route) : router.push(route);
}
