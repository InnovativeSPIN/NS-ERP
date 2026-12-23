import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

final _myQueriesProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (ref) async => Map<String, dynamic>.from(await Api.instance.data('/insights/my-queries') as Map));

/// Ask the HOD, mentor, class in-charge or a teacher a question, and read the reply.
class StudentQueriesPage extends ConsumerWidget {
  const StudentQueriesPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: const Text('My Queries')),
        floatingActionButton: FloatingActionButton.extended(
          backgroundColor: AppColors.maroon,
          foregroundColor: Colors.white,
          icon: const Icon(Icons.add),
          label: const Text('Ask'),
          onPressed: () async {
            final staff = [for (final s in (ref.read(_myQueriesProvider).value?['staff'] as List? ?? const [])) Map<String, dynamic>.from(s as Map)];
            final done = await showModalBottomSheet<bool>(
              context: context,
              isScrollControlled: true,
              backgroundColor: AppColors.background,
              shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
              builder: (_) => _AskSheet(staff),
            );
            if (done == true) ref.invalidate(_myQueriesProvider);
          },
        ),
        body: AsyncBody(
          value: ref.watch(_myQueriesProvider),
          onRefresh: () => ref.refresh(_myQueriesProvider.future),
          builder: (data) {
            final rows = [for (final q in (data['queries'] as List? ?? const [])) Map<String, dynamic>.from(q as Map)];
            if (rows.isEmpty) {
              return const EmptyState(icon: Icons.question_answer_outlined, title: 'You have not asked anything yet', subtitle: 'Tap Ask to send a question to your staff.');
            }
            return ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 90),
              itemCount: rows.length,
              separatorBuilder: (_, __) => const SizedBox(height: 12),
              itemBuilder: (_, i) {
                final q = rows[i];
                return SectionCard(
                  title: '${q['subject']}',
                  subtitle: 'To ${(q['to'] ?? '').toString().isEmpty ? 'staff' : q['to']} (${q['toSubject'] ?? 'Nil'})  •  ${q['date']}',
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    StatusChip('${q['status']}'),
                    const SizedBox(height: 8),
                    Text('${q['message']}'),
                    if (q['reply'] != null) ...[
                      const SizedBox(height: 10),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(color: AppColors.beigeLight, borderRadius: BorderRadius.circular(10)),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          const Text('Reply', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                          const SizedBox(height: 4),
                          Text('${q['reply']}'),
                        ]),
                      ),
                    ],
                  ]),
                );
              },
            );
          },
        ),
      );
}

class _AskSheet extends StatefulWidget {
  final List<Map<String, dynamic>> staff;
  const _AskSheet(this.staff);
  @override
  State<_AskSheet> createState() => _AskState();
}

class _AskState extends State<_AskSheet> {
  dynamic _to;
  final _subject = TextEditingController(), _message = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _subject.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_to == null || _subject.text.trim().isEmpty || _message.text.trim().isEmpty) {
      showSnack(context, 'Choose who to ask, and fill the subject and question', error: true);
      return;
    }
    setState(() => _busy = true);
    try {
      await Api.instance.post('/insights/my-queries', data: {'facultyId': _to, 'subject': _subject.text.trim(), 'message': _message.text.trim()});
      if (mounted) {
        showSnack(context, 'Query sent');
        Navigator.pop(context, true);
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showSnack(context, e.message, error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.viewInsetsOf(context).bottom + 20),
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Ask a query', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            DropdownButtonFormField<dynamic>(
              isExpanded: true,
              initialValue: _to,
              decoration: const InputDecoration(labelText: 'Send to'),
              items: [for (final s in widget.staff) DropdownMenuItem(value: s['id'], child: Text('${s['name']} (${s['role']})', overflow: TextOverflow.ellipsis))],
              onChanged: (v) => setState(() {
                _to = v;
                // the chosen staff member's subject goes into the Subject box
                _subject.text = '${widget.staff.firstWhere((s) => s['id'] == v, orElse: () => const {})['subject'] ?? ''}';
              }),
            ),
            const SizedBox(height: 12),
            TextField(controller: _subject, readOnly: true, decoration: const InputDecoration(labelText: 'Subject', hintText: 'Choose who to send to first')),
            TextField(controller: _message, maxLength: 2000, minLines: 4, maxLines: 8, decoration: const InputDecoration(labelText: 'Your question')),
            const SizedBox(height: 8),
            SizedBox(width: double.infinity, child: FilledButton(onPressed: _busy ? null : _send, child: Text(_busy ? 'Sending...' : 'Send query'))),
          ]),
        ),
      );
}
