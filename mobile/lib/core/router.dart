import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/admin/admin_shell.dart';
import '../features/admin/attendance_page.dart';
import '../features/admin/home_page.dart';
import '../features/admin/lists_page.dart';
import '../features/auth/login_page.dart';
import '../features/faculty/approvals_page.dart';
import '../features/faculty/marks_page.dart';
import '../features/faculty/attendance_page.dart';
import '../features/faculty/dashboard_page.dart';
import '../features/faculty/faculty_shell.dart';
import '../features/staff/leave_forms.dart';
import '../features/faculty/mark_attendance_page.dart';
import '../features/faculty/mentees_page.dart';
import '../features/faculty/more_page.dart';
import '../features/account_profile.dart';
import '../features/faculty/profile_page.dart';
import '../features/faculty/timetable_page.dart';
import '../features/hod/approvals_page.dart';
import '../features/hod/dashboard_page.dart';
import '../features/hod/hod_shell.dart';
import '../features/hod/people_page.dart';
import '../features/hod/timetable_page.dart';
import '../features/student/attendance_page.dart';
import '../features/student/change_password_page.dart';
import '../features/student/dashboard_page.dart';
import '../features/student/disciplinary_page.dart';
import '../features/student/leave_page.dart';
import '../features/student/queries_page.dart';
import '../features/student/marks_page.dart';
import '../features/student/more_page.dart';
import '../features/notification_history.dart';
import '../features/student/performance_page.dart';
import '../features/student/portfolio_page.dart';
import '../features/student/profile_page.dart';
import '../features/student/student_shell.dart';
import '../features/student/syllabus_page.dart';
import '../features/student/timetable_page.dart';
import 'session.dart';
import 'theme.dart';
import '../features/staff/portal.dart';
import '../features/staff/course_plan.dart';
import '../features/staff/academics.dart';
import '../features/staff/timetable_edit.dart';
import '../features/exam/exam_cell.dart';
import '../features/web/super_home.dart';
import '../features/web/ispin_feedback.dart';
import '../features/student/family_page.dart';

/// Re-evaluates redirects whenever the session changes.
class _SessionListenable extends ChangeNotifier {
  _SessionListenable(Ref ref) {
    ref.listen(sessionProvider, (_, __) => notifyListeners());
  }
}

/// Lets code outside the widget tree (update dialog, push taps) reach the navigator.
final rootNavKey = GlobalKey<NavigatorState>();

final routerProvider = Provider<GoRouter>((ref) {
  final listenable = _SessionListenable(ref);
  return GoRouter(
    navigatorKey: rootNavKey,
    initialLocation: '/',
    refreshListenable: listenable,
    redirect: (context, state) {
      final s = ref.read(sessionProvider);
      final at = state.matchedLocation;
      if (s.restoring) return at == '/' ? null : '/';
      final user = s.user;
      if (user == null) return at == '/login' ? null : '/login';
      final staff = user.isFaculty || user.isHod;
      final admin = user.isPrincipal || user.isAcademic;
      if (user.mustChangePassword) return at == '/force-password' ? null : '/force-password';
      if (user.isExamCell) return at.startsWith('/exam') ? null : '/exam';
      if (at.startsWith('/exam') && !user.marksOfficer) return '/';
      if (user.isSuperAdmin) return at == '/super' || at == '/super/leave' || at == '/super/feedback' || at.startsWith('/account') || at.startsWith('/exam') ? null : '/super';
      if (at == '/super') return '/';
      if (user.isLeaveAdmin) return at == '/leave-admin' || at.startsWith('/account') ? null : '/leave-admin';
      if (at == '/leave-admin') return '/';
      // A role the website has no pages for either
      if (!user.isStudent && !staff && !admin) return at == '/no-screens' ? null : '/no-screens';
      final home = user.isStudent
          ? '/student/dashboard'
          : user.isHod && user.supportStaff
              ? '/hod/approvals' // the Office Head
          : user.isHod
              ? '/hod/dashboard'
              : user.isPrincipal
                  ? '/principal/home'
                  : user.isAcademic
                      ? '/academic/home'
                      : '/faculty/dashboard';
      if (at == '/' || at == '/login' || at == '/force-password') return home;
      // Each role only sees its own screens
      if (at.startsWith('/student') && !user.isStudent) return home;
      // A HOD also teaches, so the staff screens are shared
      if (at.startsWith('/faculty') && !staff) return home;
      if (at.startsWith('/principal') && !user.isPrincipal) return home;
      if (at.startsWith('/academic') && !user.isAcademic) return home;
      if (at.startsWith('/account') && !admin) return home;
      if (at.startsWith('/hod') && !user.isHod) return home;
      if (at.startsWith('/staff') && !staff) return home;
      return null;
    },
    routes: [
      GoRoute(path: '/', builder: (_, __) => const _Splash()),
      GoRoute(path: '/login', builder: (_, __) => const LoginPage()),
      GoRoute(path: '/exam', builder: (_, __) => const ExamCellHome()),
      GoRoute(path: '/exam/profile', builder: (_, __) => const AccountProfilePage()),
      GoRoute(path: '/exam/change-password', builder: (_, __) => const ChangePasswordPage()),
      GoRoute(
          path: '/no-screens',
          builder: (_, __) => Scaffold(
                appBar: AppBar(title: const Text('NS ERP')),
                body: Center(
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    const Padding(padding: EdgeInsets.all(24), child: Text('This login has no pages. Ask the office to check its role.', textAlign: TextAlign.center)),
                    FilledButton(onPressed: () => ref.read(sessionProvider.notifier).logout(), child: const Text('Log out')),
                  ]),
                ),
              )),
      GoRoute(path: '/super', builder: (_, __) => const SuperHome()),
      GoRoute(path: '/super/feedback', builder: (_, __) => const IspinFeedbackPage()),
      GoRoute(path: '/super/leave', builder: (_, __) => const LeaveOfficePage(superAdmin: true)),
      GoRoute(
          path: '/leave-admin',
          builder: (_, __) => LeaveOfficePage(onLogout: () => ref.read(sessionProvider.notifier).logout())),
      GoRoute(path: '/force-password', builder: (_, __) => const ChangePasswordPage(forced: true)),
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => StudentShell(shell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(path: '/student/dashboard', builder: (_, __) => const DashboardPage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/student/attendance', builder: (_, __) => const AttendancePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/student/marks', builder: (_, __) => const MarksPage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/student/timetable', builder: (_, __) => const TimetablePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/student/more', builder: (_, __) => const MorePage()),
          ]),
        ],
      ),
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => FacultyShell(shell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(path: '/faculty/dashboard', builder: (_, __) => const FacultyDashboardPage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/faculty/attendance', builder: (_, __) => const FacultyAttendancePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/faculty/timetable', builder: (_, __) => const FacultyTimetablePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/faculty/mentees', builder: (_, __) => const MenteesPage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/faculty/more', builder: (_, __) => const FacultyMorePage()),
          ]),
        ],
      ),
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => HodShell(shell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(path: '/hod/dashboard', builder: (_, __) => const HodDashboardPage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/hod/approvals', builder: (_, __) => const HodApprovalsPage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/hod/people', builder: (_, __) => const HodPeoplePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/hod/timetable', builder: (_, __) => const HodTimetablePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/hod/more', builder: (_, __) => const FacultyMorePage()),
          ]),
        ],
      ),
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => AdminShell(shell: shell, tabs: principalTabs),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(path: '/principal/home', builder: (_, __) => const PrincipalHomePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/principal/attendance', builder: (_, __) => const PrincipalAttendancePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/principal/people', builder: (_, __) => const PrincipalPeoplePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/principal/approvals', builder: (_, __) => const PrincipalApprovalsPage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/principal/more', builder: (_, __) => const FacultyMorePage()),
          ]),
        ],
      ),
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => AdminShell(shell: shell, tabs: academicTabs),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(path: '/academic/home', builder: (_, __) => const AcademicHomePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/academic/people', builder: (_, __) => const AcademicPeoplePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/academic/departments', builder: (_, __) => const DepartmentsPage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/academic/more', builder: (_, __) => const FacultyMorePage()),
          ]),
        ],
      ),
      GoRoute(path: '/staff/queries', builder: (_, __) => const QueriesPage()),
      GoRoute(path: '/staff/assessments', builder: (_, __) => const AssessmentsPage()),
      GoRoute(path: '/staff/reports', builder: (_, __) => const ReportsPage()),
      GoRoute(path: '/staff/plan-approvals', builder: (_, __) => const PlanApprovalsPage()),
      GoRoute(path: '/staff/class-incharges', builder: (_, __) => const ClassInchargeManagePage()),
      GoRoute(path: '/staff/mentor-allocation', builder: (_, __) => const MentorAllocationPage()),
      GoRoute(path: '/staff/subject-allocation', builder: (_, __) => const SubjectAllocationPage()),
      GoRoute(path: '/staff/academics', builder: (_, __) => const AcademicsPage()),
      GoRoute(path: '/staff/course-plans', builder: (_, __) => const CoursePlansPage()),
      GoRoute(path: '/staff/department-course-plans', builder: (_, __) => const CoursePlansPage(department: true)),
      GoRoute(path: '/account/profile', builder: (_, __) => const AccountProfilePage()),
      GoRoute(path: '/staff/timetable-editor', builder: (_, __) => const TimetableMastersPage()),
      GoRoute(path: '/account/announcements', builder: (_, __) => const AnnouncementsPage()),
      GoRoute(path: '/account/calendar', builder: (_, __) => const CalendarPage()),
      GoRoute(path: '/account/change-password', builder: (_, __) => const ChangePasswordPage()),
      GoRoute(path: '/hod/my-attendance', builder: (_, __) => const FacultyAttendancePage()),
      GoRoute(path: '/hod/my-mentees', builder: (_, __) => const MenteesPage()),
      GoRoute(
        path: '/faculty/attendance/mark',
        builder: (_, state) {
          final x = state.extra as Map<String, dynamic>;
          return MarkAttendancePage(
            slot: Map<String, dynamic>.from(x['slot'] as Map),
            date: x['date'] as String,
            students: (x['students'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList(),
          );
        },
      ),
      GoRoute(path: '/faculty/class-incharge', builder: (_, __) => const ClassInchargePage()),
      GoRoute(path: '/faculty/substitutions', builder: (_, __) => const SubstitutionsPage()),
      GoRoute(path: '/faculty/marks', builder: (_, __) => const FacultyMarksPage()),
      GoRoute(path: '/faculty/profile', builder: (_, __) => const FacultyProfilePage()),
      GoRoute(path: '/faculty/notifications', builder: (_, __) => const NotificationHistoryPage()),
      GoRoute(path: '/faculty/leave', builder: (_, __) => const LeaveFormsPage()),
      GoRoute(path: '/faculty/change-password', builder: (_, __) => const ChangePasswordPage()),
      GoRoute(path: '/student/announcements', builder: (_, __) => const AnnouncementsPage()),
      GoRoute(path: '/student/family', builder: (_, __) => const FamilyPage()),
      GoRoute(path: '/faculty/announcements', builder: (_, __) => const AnnouncementsPage()),
      GoRoute(path: '/student/performance', builder: (_, __) => const PerformancePage()),
      GoRoute(path: '/student/syllabus', builder: (_, __) => const SyllabusPage()),
      GoRoute(path: '/student/profile', builder: (_, __) => const ProfilePage()),
      GoRoute(path: '/student/notifications', builder: (_, __) => const NotificationHistoryPage()),
      GoRoute(path: '/student/leave', builder: (_, __) => const LeavePage()),
      GoRoute(path: '/student/queries', builder: (_, __) => const StudentQueriesPage()),
      GoRoute(path: '/student/portfolio', builder: (_, __) => const PortfolioPage()),
      GoRoute(path: '/student/disciplinary', builder: (_, __) => const DisciplinaryPage()),
      GoRoute(path: '/student/change-password', builder: (_, __) => const ChangePasswordPage()),
    ],
  );
});

class _Splash extends StatelessWidget {
  const _Splash();
  @override
  Widget build(BuildContext context) => const Scaffold(
        backgroundColor: AppColors.maroon,
        body: Center(child: CircularProgressIndicator(color: AppColors.beige)),
      );
}
