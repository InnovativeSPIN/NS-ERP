import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/resource.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../web/screens.dart';
import 'data.dart';

class FacultyMorePage extends ConsumerWidget {
  const FacultyMorePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(sessionProvider).user!;
    final admin = user.isPrincipal || user.isAcademic;
    // The notification feed is for teaching staff
    final unread = admin ? 0 : ref.watch(facultyUnreadProvider);
    final items = <(IconData, String, String, int)>[
      if (user.marksOfficer) (Icons.grading_outlined, 'Publish Internal Marks', '/exam', 0),
      if (user.isHod && !user.supportStaff) ...[
        (Icons.fact_check_outlined, 'Take Attendance', '/hod/my-attendance', 0),
        (Icons.groups_outlined, 'My Mentees', '/hod/my-mentees', 0),
      ],
      if (admin) ...[
        // The server does not give the Vice Principal the announcements list
        if (!user.isReadOnlyPrincipal) (Icons.campaign_outlined, 'Announcements', '/account/announcements', 0),
        if (user.isPrincipal) (Icons.event_outlined, 'Calendar', '/account/calendar', 0),
        (Icons.person_outline, 'My Profile', '/account/profile', 0),
        (Icons.lock_outline, 'Change Password', '/account/change-password', 0),
      ] else if (user.supportStaff) ...[
        if (user.isHod) (Icons.person_outline, 'My Profile', '/faculty/profile', 0),
        if (user.isHod) (Icons.campaign_outlined, 'Announcements', '/faculty/announcements', 0),
        (Icons.event_busy_outlined, 'Leave', '/faculty/leave', 0),
        (Icons.notifications_outlined, 'Notifications', '/faculty/notifications', unread),
        (Icons.lock_outline, 'Change Password', '/faculty/change-password', 0),
      ] else ...[
        (Icons.person_outline, 'My Profile', '/faculty/profile', 0),
        (Icons.campaign_outlined, 'Announcements', '/faculty/announcements', 0),
        (Icons.notifications_outlined, 'Notifications', '/faculty/notifications', unread),
        (Icons.event_busy_outlined, 'Leave', '/faculty/leave', 0),
        (Icons.edit_note_outlined, 'Internal Marks', '/faculty/marks', 0),
        (Icons.how_to_reg_outlined, 'Class In-charge Approvals', '/faculty/class-incharge', 0),
        (Icons.swap_horiz_outlined, 'Leave and Substitution Requests', '/faculty/substitutions', 0),
        if (user.isHod) (Icons.school_outlined, 'Academics', '/staff/academics', 0),
        (Icons.menu_book_outlined, 'My Course Plans', '/staff/course-plans', 0),
        (Icons.question_answer_outlined, 'Student Queries', '/staff/queries', 0),
        (Icons.assignment_outlined, 'Assessments', '/staff/assessments', 0),
        (Icons.bar_chart_outlined, 'Reports', '/staff/reports', 0),
        if (user.isHod) ...[
          (Icons.library_books_outlined, 'Faculty Course Plans', '/staff/department-course-plans', 0),
          (Icons.edit_calendar_outlined, 'Timetable Editor', '/staff/timetable-editor', 0),
          (Icons.account_tree_outlined, 'Subject Allocation', '/staff/subject-allocation', 0),
          (Icons.rule_outlined, 'Course Plan Approvals', '/staff/plan-approvals', 0),
          (Icons.supervisor_account_outlined, 'Assign Class In-charge', '/staff/class-incharges', 0),
          (Icons.diversity_3_outlined, 'Mentorship Allocation', '/staff/mentor-allocation', 0),
        ],
        (Icons.lock_outline, 'Change Password', '/faculty/change-password', 0),
      ],
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('More')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              UserAvatar(path: user.avatar, name: user.name, size: 56),
              const SizedBox(width: 14),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(user.name,
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  Text(user.department ?? '',
                      style: const TextStyle(color: AppColors.muted, fontSize: 13)),
                ]),
              ),
            ]),
          ),
        ),
        const SizedBox(height: 12),
        BoxGrid([for (final (icon, label, path, badge) in items) (icon, label, badge, () => context.push(path))]),
        // the rest of this login's website sidebar
        if (ref.watch(sessionProvider).teaching)
          Card(
            child: ListTile(
              leading: const Icon(Icons.arrow_back, color: AppColors.maroon),
              title: const Text('Back to office', style: TextStyle(fontWeight: FontWeight.w700)),
              onTap: () => ref.read(sessionProvider.notifier).exitTeaching(),
            ),
          ),
        if (user.isPrincipal && user.role != 'secretary') ...[
          Card(
            child: ListTile(
              leading: const Icon(Icons.description_outlined, color: AppColors.maroon),
              title: const Text('My Course Plan', style: TextStyle(fontWeight: FontWeight.w700)),
              subtitle: const Text('Upload the course plan of the subjects I teach'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () async {
                final router = GoRouter.of(context);
                try {
                  await ref.read(sessionProvider.notifier).enterTeaching();
                  router.go('/faculty/dashboard');
                  router.push('/staff/course-plans');
                } catch (e) {
                  if (context.mounted) showSnack(context, '$e', error: true);
                }
              },
            ),
          ),
          Card(
            child: ListTile(
              leading: const Icon(Icons.menu_book_outlined, color: AppColors.maroon),
              title: const Text('My Teaching', style: TextStyle(fontWeight: FontWeight.w700)),
              subtitle: const Text('My subjects, course plans, attendance and marks'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () async {
                try {
                  await ref.read(sessionProvider.notifier).enterTeaching();
                } catch (e) {
                  if (context.mounted) showSnack(context, '$e', error: true);
                }
              },
            ),
          ),
        ],
        if (user.isPrincipal) MenuList(principalMenu(edit: !user.isReadOnlyPrincipal)),
        // the website's Principal profile page keeps the same records as a teacher's
        if (user.isPrincipal && !user.isReadOnlyPrincipal) MenuList(myRecords),
        if (user.isAcademic) MenuList(academicMenu),
        if ((user.isFaculty || user.isHod) && !user.supportStaff) MenuList(myRecords),
        if (user.isHod && !user.supportStaff) MenuList(hodExtras),
        if (user.isFaculty && !user.supportStaff) MenuList(teachingExtras(hod: false, placementCoordinator: user.placement)),
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: () async {
            final ok = await showDialog<bool>(
              context: context,
              builder: (c) => AlertDialog(
                title: const Text('Sign out?'),
                actions: [
                  TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
                  TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Sign out')),
                ],
              ),
            );
            if (ok == true) await ref.read(sessionProvider.notifier).logout();
          },
          icon: const Icon(Icons.logout, color: AppColors.danger),
          label: const Text('Sign out', style: TextStyle(color: AppColors.danger)),
          style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
              side: BorderSide(color: AppColors.danger.withValues(alpha: 0.4))),
        ),
      ]),
    );
  }
}
