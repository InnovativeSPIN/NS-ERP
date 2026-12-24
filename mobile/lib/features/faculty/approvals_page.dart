import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/files.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import '../staff/leave_forms.dart' show ApprovedByMe;
import 'data.dart';

String _day(dynamic v) {
  final d = DateTime.tryParse('$v');
  return d == null ? '' : DateFormat('d MMM').format(d.toLocal());
}

/// Asks for a remark before approving or rejecting; null means cancelled.
Future<String?> _remark(BuildContext context, String title, {bool required = false}) {
  final c = TextEditingController();
  return showDialog<String>(
    context: context,
    builder: (d) => AlertDialog(
      title: Text(title),
      content: TextField(
          controller: c,
          maxLines: 3,
          decoration: InputDecoration(labelText: required ? 'Reason *' : 'Remarks (optional)')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(d), child: const Text('Cancel')),
        TextButton(
          onPressed: () {
            if (required && c.text.trim().isEmpty) return;
            Navigator.pop(d, c.text.trim());
          },
          child: const Text('Confirm'),
        ),
      ],
    ),
  );
}

/// A request with its Approve / Reject buttons.
class _Request extends StatelessWidget {
  final String title, approve;
  final List<String> lines;
  final String? document;
  final Future<void> Function(String remarks) onApprove, onReject;
  final bool reasonToReject;
  const _Request(
      {required this.title,
      required this.lines,
      required this.onApprove,
      required this.onReject,
      this.approve = 'Approve',
      this.reasonToReject = false,
      this.document});

  Future<void> _act(BuildContext context, bool ok) async {
    final remarks = await _remark(context, ok ? '$approve?' : 'Reject?', required: !ok && reasonToReject);
    if (remarks == null) return;
    try {
      await (ok ? onApprove : onReject)(remarks);
      if (context.mounted) showSnack(context, 'Saved');
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) => SectionCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
          for (final l in lines.where((l) => l.trim().isNotEmpty))
            Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(l, style: const TextStyle(color: AppColors.muted, fontSize: 13))),
          if (document != null && document!.isNotEmpty)
            TextButton.icon(
              icon: const Icon(Icons.open_in_new, size: 16),
              label: const Text('View document'),
              onPressed: () async {
                try {
                  await openProtectedFile(document!);
                } catch (e) {
                  if (context.mounted) showSnack(context, 'Could not open the document', error: true);
                }
              },
            ),
          const SizedBox(height: 8),
          Row(mainAxisAlignment: MainAxisAlignment.end, children: [
            TextButton(
                onPressed: () => _act(context, false),
                child: const Text('Reject', style: TextStyle(color: AppColors.danger))),
            const SizedBox(width: 8),
            // the theme's buttons are as wide as they can be, which a Row cannot lay out
            FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(96, 40)), onPressed: () => _act(context, true), child: Text(approve)),
          ]),
        ]),
      );
}

class _Queue extends ConsumerWidget {
  final FutureProvider<List<Map<String, dynamic>>> provider;
  final Widget Function(WidgetRef ref, Map<String, dynamic> row) item;
  const _Queue(this.provider, this.item);

  @override
  Widget build(BuildContext context, WidgetRef ref) => AsyncBody(
        value: ref.watch(provider),
        onRefresh: () => ref.refresh(provider.future),
        builder: (rows) => rows.isEmpty
            ? const EmptyState(icon: Icons.task_alt_outlined, title: 'Nothing waiting for you')
            : ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: rows.length,
                separatorBuilder: (_, __) => const SizedBox(height: 12),
                itemBuilder: (_, i) => item(ref, rows[i]),
              ),
      );
}

Widget _tabbed(String title, List<(String, Widget)> tabs) => DefaultTabController(
      length: tabs.length,
      child: Scaffold(
        appBar: AppBar(
          title: Text(title),
          bottom: TabBar(
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            labelColor: AppColors.maroon,
            indicatorColor: AppColors.maroon,
            tabs: [for (final t in tabs) Tab(text: t.$1)],
          ),
        ),
        body: TabBarView(children: [for (final t in tabs) t.$2]),
      ),
    );

String _student(Map r) {
  final s = r['student'] as Map? ?? {};
  return '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}  ${s['studentId'] ?? s['rollNumber'] ?? ''}'.trim();
}

String _name(dynamic person) => '${(person as Map?)?['Name'] ?? 'Colleague'}';

/// Student leave waiting at one of its steps: 'mentor', 'class-incharge', then 'dept-admin' (the HOD).
/// 'cancellation' is an approved leave the student wants the HOD to cancel.
Widget studentLeaveQueue(FutureProvider<List<Map<String, dynamic>>> provider, String stage) => _Queue(provider, (ref, r) {
      Future<void> decide(String action, String remarks) async {
        await Api.instance.patch('/student-leaves/approvals/${r['id']}/$stage/$action',
            data: {if (remarks.isNotEmpty) 'remarks': remarks});
        ref.invalidate(provider);
      }

      return _Request(
        title: _student(r),
        lines: [
          '${r['leaveType']}  •  ${_day(r['startDate'])} to ${_day(r['endDate'])}  •  ${'${r['totalDays']}'.replaceFirst(RegExp(r'\.0+$'), '')} day(s)',
          'Reason: ${r['reason'] ?? ''}',
          if (stage == 'cancellation') 'Why cancel: ${r['cancel_reason'] ?? ''}',
          if (stage != 'mentor' && r['mentorApprover'] != null) 'Approved by mentor ${r['mentorApprover']['Name']}',
          if (stage == 'dept-admin' && r['classInchargeApprover'] != null) 'Approved by class incharge ${r['classInchargeApprover']['Name']}',
          if ('${r['attachment'] ?? ''}'.isEmpty) 'No document attached',
        ],
        document: '${r['attachment'] ?? ''}',
        approve: stage == 'cancellation' ? 'Cancel the leave' : 'Approve',
        reasonToReject: stage == 'cancellation',
        onApprove: (m) => decide('approved', m),
        onReject: (m) => decide('rejected', m),
      );
    });

/// Everything the student filled in, as the website shows it before approving.
List<String> portfolioDetails(Map r) {
  const labels = {
    'description': 'Description', 'issuer': 'Issued by', 'category': 'Category', 'organizer': 'Organiser',
    'eventType': 'Type', 'role': 'Role', 'level': 'Level', 'achievement': 'Achievement', 'achievements': 'Achievements',
    'techStack': 'Tech stack', 'skills': 'Skills', 'status': 'Status', 'credentialId': 'Credential ID',
    'credentialUrl': 'Credential link', 'repoUrl': 'Source code', 'demoUrl': 'Live demo', 'issueDate': 'Issued',
    'expiryDate': 'Expires', 'startDate': 'Started', 'endDate': 'Ended', 'joinedDate': 'Joined', 'eventDate': 'Date',
  };
  return [
    for (final e in labels.entries)
      if ('${r[e.key] ?? ''}'.trim().isNotEmpty && '${r[e.key]}' != '[]')
        '${e.value}: ${r[e.key] is List ? (r[e.key] as List).join(', ') : e.key.endsWith('Date') ? '${r[e.key]}'.split('T').first : r[e.key]}',
  ];
}

/// Student leave and portfolio entries waiting for the class in-charge.
class ClassInchargePage extends StatelessWidget {
  const ClassInchargePage({super.key});

  Widget _portfolio(FutureProvider<List<Map<String, dynamic>>> provider, String path, String titleKey) =>
      _Queue(provider, (ref, r) {
        Future<void> decide(String status, String remarks) async {
          await Api.instance.put('$path/${r['id']}/approval',
              data: {'approvalStatus': status, if (remarks.isNotEmpty) 'approvalRemarks': remarks});
          ref.invalidate(provider);
        }

        return _Request(
          title: '${r[titleKey] ?? 'Entry'}',
          lines: [_student(r), ...portfolioDetails(r)],
          document: '${r['documentUrl'] ?? r['certificateUrl'] ?? ''}',
          onApprove: (m) => decide('approved', m),
          onReject: (m) => decide('rejected', m),
        );
      });

  @override
  Widget build(BuildContext context) => _tabbed('Class In-charge', [
        (
          'Leave',
          studentLeaveQueue(ciLeavesProvider, 'class-incharge')
        ),
        ('Approved leave', const ApprovedByMe(studentStages: 'class-incharge', forms: false)),
        ('Projects', _portfolio(ciProjectsProvider, '/student/projects', 'title')),
        ('Certificates', _portfolio(ciCertificatesProvider, '/student/certifications', 'name')),
        ('Sports', _portfolio(ciSportsProvider, '/student/extracurricular/sports', 'name')),
        ('Events', _portfolio(ciEventsProvider, '/student/extracurricular/events', 'eventName')),
      ]);
}

/// Colleagues asking this teacher to take their classes.
class SubstitutionsPage extends StatelessWidget {
  const SubstitutionsPage({super.key});

  @override
  Widget build(BuildContext context) => _tabbed('Requests', [
        (
          'Mentees\' leave',
          studentLeaveQueue(mentorLeavesProvider, 'mentor')
        ),
        (
          'Leave forms',
          _Queue(leaveFormRequestsProvider, (ref, r) {
            const kinds = {'cl': 'Casual Leave', 'od': 'On-Duty', 'permission': 'One Hour Permission'};
            if (r['work'] != null) {
              final lines = ['Department work from ${r['name']}', '${kinds[r['kind']]}  •  ${_day(r['from'])} to ${_day(r['to'])}', '${r['description'] ?? ''}'];
              if (r['canAnswer'] != true) {
                return SectionCard(title: '${r['work']}', child: Text([...lines, if (r['answer'] == 'accepted') 'Accepted'].where((l) => l.isNotEmpty).join('\n')));
              }
              Future<void> answer(bool accept) async {
                await Api.instance.put('/staff-leave/forms/${r['formId']}/work/${r['index']}', data: {'accept': accept});
                ref.invalidate(leaveFormRequestsProvider);
              }

              return _Request(title: '${r['work']}', lines: lines, approve: 'Accept', onApprove: (_) => answer(true), onReject: (_) => answer(false));
            }
            Future<void> decide(String action) async {
              await Api.instance.patch('/hour-alterations/${r['id']}/substitute-response', data: {'action': action});
              ref.invalidate(leaveFormRequestsProvider);
            }

            return _Request(
              title: '${r['name']}',
              lines: ['${kinds[r['kind']]}  •  ${_day(r['date'])}  •  Period ${r['periodLabel']}', '${r['className']}  •  ${r['subject']}'],
              approve: 'Accept',
              onApprove: (_) => decide('accept'),
              onReject: (_) => decide('reject'),
            );
          })
        ),
        (
          'For a leave',
          _Queue(substitutionLeavesProvider, (ref, r) {
            Future<void> decide(String action, [Map<String, dynamic> body = const {}]) async {
              await Api.instance.patch('/faculty/alteration/${r['id']}/$action', data: body);
              ref.invalidate(substitutionLeavesProvider);
            }

            return _Request(
              title: _name(r['applicant']),
              lines: [
                '${r['leaveType']} leave  •  ${_day(r['startDate'])} to ${_day(r['endDate'])}',
                '${r['reason'] ?? ''}',
              ],
              approve: 'Accept',
              reasonToReject: true,
              onApprove: (_) => decide('accept'),
              onReject: (m) => decide('reject', {'rejection_reason': m}),
            );
          })
        ),
        (
          'For periods',
          _Queue(periodRequestsProvider, (ref, r) {
            Future<void> decide(String action, [Map<String, dynamic> body = const {}]) async {
              await Api.instance.patch('/faculty/alteration-plan/${r['id']}/$action', data: body);
              ref.invalidate(periodRequestsProvider);
            }

            // Already accepted ones stay in this list: they need no buttons
            if (r['status'] != 'pending') {
              return SectionCard(
                title: _name(r['absent_faculty']),
                child: Text('${_day(r['start_date'])}  •  Accepted'),
              );
            }
            return _Request(
              title: _name(r['absent_faculty']),
              lines: ['${_day(r['start_date'])} to ${_day(r['end_date'])}', '${r['reason'] ?? ''}'],
              approve: 'Accept',
              reasonToReject: true,
              onApprove: (_) => decide('accept'),
              onReject: (m) => decide('reject', {'rejection_reason': m}),
            );
          })
        ),
        ('Approved', const ApprovedByMe(studentStages: 'mentor,class-incharge')),
      ]);
}
