import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/notification_routes.dart';
import 'package:ns_erp/core/session.dart';

AppUser _as(String role) => AppUser(id: 1, name: 'x', email: 'x@y.z', role: role);

void main() {
  test('a notification opens the page it is about', () {
    expect(notificationRoute('/faculty/course-plan', _as('faculty')), '/staff/course-plans');
    expect(notificationRoute('/admin/department-admin/course-plan-approvals', _as('department-admin')), '/staff/plan-approvals');
    expect(notificationRoute('/student/academics/leave', _as('student')), '/student/leave');
    expect(notificationRoute('/faculty/leave-management', _as('faculty')), '/faculty/leave');
    expect(notificationRoute('/faculty/leave-management?tab=approvals', _as('faculty')), '/faculty/substitutions');
    expect(notificationRoute('/announcements', _as('student')), '/student/announcements');
    expect(notificationRoute('/', _as('faculty')), isNull);
  });
}
