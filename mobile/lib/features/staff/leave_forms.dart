// Leave on the app, the same as the website: the Casual Leave, On-Duty and Permission forms, the approvals,
// and the Leave Admin's office. Everything here talks to /staff-leave.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../core/api.dart';
import '../../core/files.dart';
import '../../core/upload_bar.dart';
import '../../core/resource.dart' show collegePdfHeader, saveFileAs;
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'leave_form_pdf.dart';

typedef _Row = Map<String, dynamic>;

const _kinds = {'cl': 'Casual Leave', 'od': 'On-Duty', 'permission': 'One Hour Permission'};
const _status = {
  'substitutes': 'Waiting for substitute staff', 'pending': 'Waiting for HOD', 'hod_approved': 'Waiting for Vice Principal',
  'vp_approved': 'Waiting for Principal', 'approved': 'Approved', 'rejected': 'Rejected', 'cancelled': 'Cancelled',
  'cancel_requested': 'Cancellation waiting for Super Admin', 'reversed': 'Reversed',
};
const _dead = ['rejected', 'cancelled', 'reversed'];
const _fields = {'cl': 'CL of the month', 'overall_cl': 'Overall CL balance', 'lop': 'Loss of pay', 'od': 'On duty', 'permission': 'Permission'};

String _day(dynamic iso) => '$iso'.length < 10 ? '$iso' : '$iso'.substring(0, 10).split('-').reversed.join('-');
String _dates(_Row f) => f['from_date'] == f['to_date'] ? _day(f['from_date']) : '${_day(f['from_date'])} to ${_day(f['to_date'])}';
List<_Row> _rows(dynamic v) => [for (final e in v as List? ?? const []) Map<String, dynamic>.from(e as Map)];
const _muted = TextStyle(color: AppColors.muted, fontSize: 13);

/// A colleague of one's own department, or one who teaches that class.
bool _canCover(Map s, dynamic classId) => s['own'] == true || (s['classes'] as List).contains(classId);

final myLeaveFormsProvider = FutureProvider.autoDispose<_Row>((ref) async => Map<String, dynamic>.from(await Api.instance.data('/staff-leave/me') as Map));
final leaveFormQueueProvider = FutureProvider.autoDispose<List<_Row>>((ref) async => _rows((await Api.instance.data('/staff-leave/approvals') as Map)['waiting']));

/// What this login has approved or accepted: staff forms, then student leave at each of its [studentStages].
/// 'rejected' gives the staff forms it turned down, 'department' every student leave of the HOD's department.
final _approvedByMeProvider = FutureProvider.autoDispose.family<(List<_Row>, List<_Row>), String>((ref, studentStages) async {
  if (studentStages == 'department') return (const <_Row>[], _rows(await Api.instance.data('/student-leaves/approvals/department')));
  final forms = _rows((await Api.instance.data('/staff-leave/approvals') as Map)[studentStages == 'rejected' ? 'rejected' : 'approved']);
  if (studentStages == 'rejected') return (forms, const <_Row>[]);
  final students = <_Row>[];
  for (final stage in studentStages.split(',')) {
    if (stage.isNotEmpty) students.addAll(_rows(await Api.instance.data('/student-leaves/approvals/done/$stage')));
  }
  return (forms, students);
});

class ApprovedByMe extends ConsumerWidget {
  final String studentStages;
  /// The staff leave forms too, not only student leave.
  final bool forms;
  const ApprovedByMe({super.key, this.studentStages = '', this.forms = true});

  @override
  Widget build(BuildContext context, WidgetRef ref) => AsyncBody(
        value: ref.watch(_approvedByMeProvider(studentStages)),
        onRefresh: () => ref.refresh(_approvedByMeProvider(studentStages).future),
        builder: (data) {
          final (allForms, students) = data;
          final forms = this.forms ? allForms : const <_Row>[];
          return ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(16), children: [
            if (forms.isEmpty && students.isEmpty)
              Padding(padding: const EdgeInsets.only(top: 48), child: Center(child: Text(switch (studentStages) { 'rejected' => 'Nothing rejected by you yet.', 'department' => 'No student leave yet.', _ => 'Nothing approved by you yet.' }))),
            for (final f in forms)
              SectionCard(
                title: '${f['name']}',
                subtitle: '${_kinds[f['kind']]}  •  ${f['department']}',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  StatusChip(f['atFcse'] == true ? 'Waiting for Head / FCSE' : _status[f['status']] ?? '${f['status']}'),
                  const SizedBox(height: 6),
                  ..._formLines(f),
                  for (final h in f['hours'] as List? ?? const []) Text('${_day(h['date'])}, period ${h['periodLabel']}: ${h['substitute']}', style: _muted),
                  if (f['hasProof'] == true) TextButton.icon(icon: const Icon(Icons.attach_file, size: 18), label: const Text('Proof'), onPressed: () => _proof(context, f)),
                  if (_inForce(f)) TextButton.icon(icon: const Icon(Icons.download_outlined, size: 18), label: const Text('Download'), onPressed: () => _download(context, f)),
                ]),
              ),
            for (final s in students)
              SectionCard(
                title: '${s['student']?['firstName'] ?? ''} ${s['student']?['lastName'] ?? ''}',
                subtitle: studentStages == 'department' ? '${s['student']?['rollNumber'] ?? s['student']?['studentId'] ?? ''}  •  ${s['class']?['name'] ?? ''}' : 'Student leave  •  approved by you',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  StatusChip(s['overall_status'] != 'pending' ? '${s['overall_status']}' : 'Waiting for ${s['mentor_approval_status'] == 'pending' ? 'Mentor' : s['class_incharge_approval_status'] == 'pending' ? 'Class Incharge' : 'HOD'}'),
                  Text('${s['leaveType']}  •  ${_day(s['startDate'])}${s['endDate'] != s['startDate'] ? ' to ${_day(s['endDate'])}' : ''}', style: _muted),
                  Text('Reason: ${s['reason'] ?? ''}'),
                  if (s['cancel_reason'] != null) Text('Why cancel: ${s['cancel_reason']}', style: const TextStyle(color: AppColors.danger)),
                  StudentLeaveButtons(id: s['id'], document: s['attachment'], approved: s['overall_status'] == 'approved'),
                ]),
              ),
          ]);
        },
      );
}

/// A student's document and, once the HOD has approved, the leave form.
class StudentLeaveButtons extends StatelessWidget {
  final dynamic id, document;
  final bool approved;
  const StudentLeaveButtons({super.key, required this.id, required this.document, required this.approved});

  @override
  Widget build(BuildContext context) => Wrap(spacing: 4, children: [
        if ('${document ?? ''}'.isNotEmpty)
          TextButton.icon(
            icon: const Icon(Icons.attach_file, size: 18),
            label: const Text('View document'),
            onPressed: () async {
              try {
                await openProtectedFile('$document');
              } catch (_) {
                if (context.mounted) showSnack(context, 'Could not open the document', error: true);
              }
            },
          ),
        if (approved)
          TextButton.icon(icon: const Icon(Icons.download_outlined, size: 18), label: const Text('Download form'), onPressed: () => downloadStudentLeaves(context, [id])),
      ]);
}

/// The approved student leave forms in one PDF, each on its own page.
Future<void> downloadStudentLeaves(BuildContext context, List<dynamic> ids) => _send(context, () async {
      final leaves = [for (final id in ids) await Api.instance.data('/student-leaves/approvals/$id') as Map];
      final bytes = await studentLeavePdf(leaves);
      if (context.mounted) await saveFileAs(context, ids.length == 1 ? 'student-leave-form-${ids.first}.pdf' : 'approved-student-leave-forms.pdf', bytes);
    });

/// Runs one change and reports what the server said. True when it worked.
Future<bool> _send(BuildContext context, Future<void> Function() change, [String? done]) async {
  try {
    await change();
    if (context.mounted && done != null) showSnack(context, done);
    return true;
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
    return false;
  }
}

/// Null when the person backs out. With [label], the typed text; [required] refuses an empty one.
Future<String?> _ask(BuildContext context, String title, {String? label, bool required = false}) {
  var text = '';
  return showDialog<String>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(title),
      content: label == null ? null : TextField(autofocus: true, maxLines: 2, maxLength: 500, decoration: InputDecoration(labelText: label), onChanged: (v) => text = v),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c), child: const Text('No')),
        TextButton(onPressed: () => required && text.trim().isEmpty ? null : Navigator.pop(c, text.trim()), child: const Text('Yes')),
      ],
    ),
  );
}

Widget _tiles(_Row s) => Wrap(spacing: 8, runSpacing: 8, children: [
      for (final (label, key) in const [('Available CL', 'clThisMonth'), ('Overall CL of 12', 'overallCl'), ('Loss of pay taken', 'lopYear'), ('On duty taken', 'odYear'), ('Available permission', 'permissionThisMonth')])
        Chip(label: Text('$label: ${s[key]}')),
      // leave is mostly asked for ahead, so the coming month is shown too
      if (s['next'] case final Map n)
        Text('Next month (${n['month']}): available CL ${n['clThisMonth']}, LOP taken ${n['lopThisMonth']}, OD taken ${n['odThisMonth']}',
            style: const TextStyle(fontSize: 12, color: AppColors.muted)),
    ]);

String _splitText(dynamic split) => [
      for (final (key, name) in const [('cl', 'Casual Leave'), ('lop', 'Loss of Pay')])
        if ((split[key]['days'] as num) > 0) '$name: ${split[key]['days']} day(s) (${(split[key]['dates'] as List).map(_day).join(', ')})',
    ].join(' · ');

/// The college form as the website prints it, saved where the person chooses.
/// The server joins each proof after its form, the same file the website gives.
Future<Uint8List> _joined(String path, Uint8List bytes) async {
  try {
    final res = await Api.instance.dio.post<List<int>>('/staff-leave/forms/$path',
        data: Stream.value(bytes),
        options: Options(contentType: 'application/pdf', headers: {Headers.contentLengthHeader: bytes.length}, responseType: ResponseType.bytes));
    return Uint8List.fromList(res.data!);
  } on DioException {
    throw ApiException('The proof could not be added to the form');
  }
}

Future<void> _download(BuildContext context, _Row f) => _send(context, () async {
      final data = await Api.instance.data('/staff-leave/forms/${f['id']}') as Map;
      var bytes = await staffFormPdf(data);
      if (data['hasProof'] == true) bytes = await _joined('${f['id']}/pdf', bytes);
      if (context.mounted) await saveFileAs(context, '${f['kind']}-form-${f['from_date']}.pdf', bytes);
    });

Future<void> _proof(BuildContext context, _Row f) => _send(context, () async {
      final p = await Api.instance.data('/staff-leave/forms/${f['id']}/proof') as Map;
      if (context.mounted) await saveFileAs(context, '${p['name']}', base64Decode('${p['data']}'));
    });

bool _inForce(_Row f) => f['status'] == 'approved' || f['status'] == 'cancel_requested';

const _returnWords = {'requested': 'waiting for approval', 'approved': 'cancelled', 'refused': 'refused'};
Map? _asked(_Row f) => (f['details'] as Map?)?['earlyReturn'] as Map?;
bool _returnWaiting(_Row f) => _asked(f)?['status'] == 'requested';
/// The first day that can still be given back (not before today, never the first day of the leave), or null.
DateTime? _returnFrom(_Row f, String today) {
  if (f['status'] != 'approved' || f['kind'] == 'permission' || (f['details'] as Map?)?['olderLeaveId'] != null || _returnWaiting(f)) return null;
  final next = DateTime.parse('${f['from_date']}').add(const Duration(days: 1));
  final now = DateTime.parse(today);
  final first = next.isAfter(now) ? next : now;
  return first.isAfter(DateTime.parse('${f['to_date']}')) ? null : first;
}

List<Widget> _formLines(_Row f) {
  final details = f['details'] as Map? ?? const {};
  return [
    Text('${_dates(f)}${details['half'] != null ? ' (half day, ${details['half']})' : ''}', style: _muted),
    if ('${details['purpose'] ?? ''}'.isNotEmpty) Text('${details['purpose']}'),
    if (details['earlyReturn'] case final Map r)
      Text('Days from ${_day(r['from'])} to ${_day(r['originalTo'])}: ${_returnWords[r['status']]}. ${r['reason']}${r['remarks'] == null ? '' : ' • ${r['remarks']}'}',
          style: const TextStyle(color: AppColors.danger, fontSize: 13)),
    if (f['split'] != null && (f['split']['lop']['days'] as num) > 0) Text(_splitText(f['split']), style: _muted),
    if ('${f['remarks'] ?? ''}' != '' && f['remarks'] != null) Text('Remarks: ${f['remarks']}', style: _muted),
    for (final w in details['departmentWork'] as List? ?? const [])
      Text('Department work: ${w['name']} → ${w['faculty']}${w['status'] == null ? '' : ' (${w['status']})'}', style: _muted),
  ];
}

/// My leave forms: balances, what I asked for, and cancelling it.
class LeaveFormsPage extends ConsumerWidget {
  const LeaveFormsPage({super.key});

  Future<void> _cancel(BuildContext context, WidgetRef ref, _Row f) async {
    final approved = f['status'] == 'approved';
    final reason = await _ask(context, approved ? 'Ask the Super Admin to cancel this approved leave?' : 'Cancel this request?', label: approved ? 'Reason' : null, required: approved);
    if (reason == null || !context.mounted) return;
    await _send(context, () => Api.instance.put('/staff-leave/forms/${f['id']}/cancel', data: {'reason': reason}), approved ? 'Sent to the Super Admin' : 'Cancelled');
    ref.invalidate(myLeaveFormsProvider);
  }

  /// Back early: cancel the days of an approved leave that are not needed.
  Future<void> _return(BuildContext context, WidgetRef ref, _Row f, DateTime first) async {
    final back = await showDatePicker(context: context, helpText: 'I am back from', initialDate: first, firstDate: first, lastDate: DateTime.parse('${f['to_date']}'));
    if (back == null || !context.mounted) return;
    final reason = await _ask(context, 'Cancel the leave from ${DateFormat('d MMM yyyy').format(back)}?', label: 'Reason', required: true);
    if (reason == null || !context.mounted) return;
    await _send(context, () => Api.instance.put('/staff-leave/forms/${f['id']}/return', data: {'from': DateFormat('yyyy-MM-dd').format(back), 'reason': reason}), 'Sent for approval');
    ref.invalidate(myLeaveFormsProvider);
  }

  Future<void> _reassign(BuildContext context, WidgetRef ref, _Row f, Map hour) async {
    final staff = <_Row>[];
    if (!await _send(context, () async => staff.addAll(_rows((await Api.instance.data('/staff-leave/periods', query: {'kind': f['kind'], 'from': hour['date'], 'to': hour['date']}) as Map)['staff'])))) return;
    if (!context.mounted) return;
    final key = '${hour['date']}|${hour['periodSlotId']}|${hour['masterId']}';
    final id = await showDialog<dynamic>(
      context: context,
      builder: (c) => SimpleDialog(title: const Text('Give this class to'), children: [
        for (final s in staff)
          if (s['id'] != hour['substituteId'] && _canCover(s, hour['classId']))
            (s['busy'] as List).contains(key)
                ? SimpleDialogOption(child: Text('${s['name']} (not free)', style: _muted))
                : SimpleDialogOption(onPressed: () => Navigator.pop(c, s['id']), child: Text('${s['name']}')),
      ]),
    );
    if (id == null || !context.mounted) return;
    await _send(context, () => Api.instance.put('/staff-leave/hours/${hour['id']}', data: {'facultyId': id}), 'Sent to the new staff member');
    ref.invalidate(myLeaveFormsProvider);
  }

  Future<void> _reassignWork(BuildContext context, WidgetRef ref, _Row f, int index, Map work) async {
    final staff = <_Row>[];
    if (!await _send(context, () async => staff.addAll(_rows((await Api.instance.data('/staff-leave/periods', query: {'kind': f['kind'], 'from': f['from_date'], 'to': f['from_date']}) as Map)['staff'])))) return;
    if (!context.mounted) return;
    final id = await showDialog<dynamic>(
      context: context,
      builder: (c) => SimpleDialog(title: const Text('Give this work to'), children: [
        for (final s in staff)
          if (s['own'] == true && s['id'] != work['facultyId']) SimpleDialogOption(onPressed: () => Navigator.pop(c, s['id']), child: Text('${s['name']}')),
      ]),
    );
    if (id == null || !context.mounted) return;
    await _send(context, () => Api.instance.put('/staff-leave/forms/${f['id']}/work/$index', data: {'facultyId': id}), 'Sent to the new staff member');
    ref.invalidate(myLeaveFormsProvider);
  }

  Future<void> _cancelOlder(BuildContext context, WidgetRef ref, _Row o) async {
    final approved = o['status'] == 'approved';
    final reason = await _ask(context, approved ? 'Ask the Super Admin to cancel this approved leave?' : 'Cancel this request?', label: approved ? 'Reason' : null, required: approved);
    if (reason == null || !context.mounted) return;
    await _send(context, () => Api.instance.put('/staff-leave/older/${o['id']}/cancel', data: {'reason': reason}), approved ? 'Sent to the Super Admin' : 'Cancelled');
    ref.invalidate(myLeaveFormsProvider);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: const Text('Leave')),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: () async {
            await Navigator.of(context).push(MaterialPageRoute(builder: (_) => const _ApplyPage()));
            ref.invalidate(myLeaveFormsProvider);
          },
          icon: const Icon(Icons.add),
          label: const Text('Apply'),
        ),
        body: AsyncBody(
          value: ref.watch(myLeaveFormsProvider),
          onRefresh: () => ref.refresh(myLeaveFormsProvider.future),
          builder: (mine) {
            final forms = _rows(mine['forms']);
            return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 96), children: [
              _tiles(Map<String, dynamic>.from(mine['summary'] as Map)),
              const SizedBox(height: 8),
              if (forms.isEmpty) const Padding(padding: EdgeInsets.only(top: 48), child: Center(child: Text('You have not applied for anything yet.'))),
              for (final f in forms)
                SectionCard(
                  title: _kinds[f['kind']],
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    StatusChip(f['atFcse'] == true ? 'Waiting for Head / FCSE' : _status[f['status']] ?? '${f['status']}'),
                    const SizedBox(height: 6),
                    ..._formLines(f),
                    for (final h in f['hours'] as List? ?? const []) ...[
                      Text('${_day(h['date'])}, period ${h['periodLabel']}, ${h['className']}: ${h['substitute']} (${h['status']})', style: _muted),
                      if (h['status'] == 'rejected' && !_dead.contains(f['status']))
                        TextButton(onPressed: () => _reassign(context, ref, f, h as Map), child: const Text('Give it to someone else')),
                    ],
                    for (final (i, w) in ((f['details'] as Map)['departmentWork'] as List? ?? const []).indexed)
                      if (w['status'] == 'rejected' && !_dead.contains(f['status']))
                        TextButton(onPressed: () => _reassignWork(context, ref, f, i, w as Map), child: Text('Give "${w['name']}" to someone else')),
                    Wrap(spacing: 4, children: [
                      if (f['hasProof'] == true) TextButton.icon(icon: const Icon(Icons.attach_file, size: 18), label: const Text('Proof'), onPressed: () => _proof(context, f)),
                      if (_inForce(f)) TextButton.icon(icon: const Icon(Icons.download_outlined, size: 18), label: const Text('Download'), onPressed: () => _download(context, f)),
                      if (_returnFrom(f, '${mine['today']}') case final DateTime first)
                        TextButton(onPressed: () => _return(context, ref, f, first), child: const Text('Cancel remaining days')),
                      if (!_dead.contains(f['status']) && f['status'] != 'cancel_requested' && !_returnWaiting(f))
                        TextButton(onPressed: () => _cancel(context, ref, f), child: Text(f['status'] == 'approved' ? 'Request cancellation' : 'Cancel')),
                    ]),
                  ]),
                ),
              for (final o in _rows(mine['older']))
                SectionCard(
                  title: '${o['leaveType']} leave (older screen)',
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    StatusChip(_status[o['status']] ?? '${o['status']}'),
                    const SizedBox(height: 6),
                    Text('${_day(o['from'])}${o['to'] != o['from'] ? ' to ${_day(o['to'])}' : ''}', style: _muted),
                    Text('${o['reason'] ?? ''}'),
                    TextButton(onPressed: () => _cancelOlder(context, ref, o), child: Text(o['status'] == 'approved' ? 'Request cancellation' : 'Cancel')),
                  ]),
                ),
            ]);
          },
        ),
      );
}

class _ApplyPage extends StatefulWidget {
  const _ApplyPage();
  @override
  State<_ApplyPage> createState() => _ApplyState();
}

class _ApplyState extends State<_ApplyPage> {
  String _kind = 'cl', _leaveType = 'CL', _half = '', _slot = 'morning';
  DateTime? _from, _to;
  final _purpose = TextEditingController(), _place = TextEditingController(), _address = TextEditingController();
  List<_Row> _periods = [], _staff = [];
  Map<String, String>? _proofFile;
  double? _sent;
  final Map<String, dynamic> _chosen = {};
  final List<_Row> _works = [];
  String? _clUsed, _usedNow, _error;
  List<String> _passed = const [];
  dynamic _split;
  bool _loaded = false, _busy = false;
  int _asked = 0;

  @override
  void initState() {
    super.initState();
    // whether this month's casual leave is gone, before a date is chosen
    Api.instance.data('/staff-leave/me').then((d) {
      if (mounted) setState(() => _usedNow = (d as Map)['clUsed'] as String?);
    }).catchError((_) {});
  }

  @override
  void dispose() {
    _purpose.dispose();
    _place.dispose();
    _address.dispose();
    super.dispose();
  }

  String _iso(DateTime d) => DateFormat('yyyy-MM-dd').format(d);
  bool get _oneDay => _from != null && (_to == null || _to == _from);
  Map<String, dynamic> get _window => {
        'kind': _kind,
        'from': _iso(_from!),
        'to': _iso(_kind == 'permission' ? _from! : _to ?? _from!),
        'half': _kind == 'cl' && _oneDay ? _half : '',
        'slot': _slot,
      };

  /// The class hours of the chosen time, and whether the month's casual leave is already used.
  Future<void> _load() async {
    setState(() {
      _loaded = false;
      _periods = [];
      _chosen.clear();
      _error = null;
      _clUsed = null;
      _split = null;
    });
    if (_from == null) return;
    final mine = ++_asked;
    try {
      final d = await Api.instance.data('/staff-leave/periods', query: _window) as Map;
      if (!mounted || mine != _asked) return;
      setState(() {
        _periods = _rows(d['periods']);
        _staff = _rows(d['staff']);
        _clUsed = d['clUsed'] as String?;
        _passed = [for (final s in d['slotsPassed'] as List? ?? const []) '$s'];
        // a time that is over today cannot be chosen
        if (_passed.contains(_slot)) _slot = _passed.contains('evening') ? 'morning' : 'evening';
        _split = d['split'];
        _loaded = true;
      });
    } on ApiException catch (e) {
      if (mounted && mine == _asked) setState(() => _error = e.message);
    }
  }

  Future<void> _date(bool from) async {
    final d = await showDatePicker(
        context: context,
        initialDate: (from ? _from : _to ?? _from) ?? DateTime.now(),
        firstDate: from ? DateTime.now() : _from ?? DateTime.now(),
        lastDate: DateTime.now().add(const Duration(days: 365)));
    if (d == null) return;
    setState(() {
      if (from) {
        _from = d;
        if (_to != null && _to!.isBefore(d)) _to = null;
      } else {
        _to = d;
      }
    });
    _load();
  }

  Future<void> _pickProof() async {
    final r = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg']);
    if (r.isEmpty || !mounted) return;
    final file = r.first;
    final bytes = await file.readAsBytes();
    if (!mounted) return;
    if (bytes.length > 5 * 1024 * 1024) return showSnack(context, 'The proof file must be 5 MB or less', error: true);
    final ext = file.name.split('.').last.toLowerCase();
    final mime = ext == 'pdf' ? 'application/pdf' : ext == 'png' ? 'image/png' : 'image/jpeg';
    setState(() => _proofFile = {'name': file.name, 'data': 'data:$mime;base64,${base64Encode(bytes)}'});
  }

  Future<void> _submit() async {
    setState(() => _busy = true);
    final ok = await _send(context, () => Api.instance.post('/staff-leave/forms', data: {
          ..._window,
          'leaveType': _leaveType,
          'purpose': _purpose.text.trim(),
          'place': _place.text.trim(),
          'address': _address.text.trim(),
          'substitutes': _chosen,
          'departmentWork': _works,
          if (_proofFile != null) 'proof': _proofFile,
        }, onSend: (sent, total) {
          if (mounted && _proofFile != null && total > 0) setState(() => _sent = sent / total);
        }), _periods.isEmpty ? 'Form submitted for approval' : 'Sent to the staff you chose');
    if (!mounted) return;
    ok
        ? Navigator.pop(context)
        : setState(() {
            _busy = false;
            _sent = null;
          });
  }

  Widget _pick<T>(String label, T value, Map<T, String> options, void Function(T) changed, {bool reload = true}) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: DropdownButtonFormField<T>(
          initialValue: value,
          isExpanded: true,
          decoration: InputDecoration(labelText: label),
          items: [for (final o in options.entries) DropdownMenuItem(value: o.key, child: Text(o.value, overflow: TextOverflow.ellipsis))],
          onChanged: (v) {
            setState(() => changed(v as T));
            if (reload) _load();
          },
        ),
      );

  Widget _text(TextEditingController c, String label, [int lines = 1]) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(controller: c, maxLines: lines, decoration: InputDecoration(labelText: label), onChanged: (_) => setState(() {})),
      );

  Widget _dateButton(String label, DateTime? v, bool from) => Expanded(
        child: OutlinedButton.icon(
          onPressed: () => _date(from),
          icon: const Icon(Icons.event, size: 18),
          label: Text(v == null ? label : DateFormat('d MMM yyyy').format(v)),
        ),
      );

  @override
  Widget build(BuildContext context) {
    // the chosen date's month decides; before a date is chosen, this month
    final clTaken = _kind == 'cl' ? (_from == null ? _usedNow : _clUsed) : null;
    final leaveType = clTaken != null && _leaveType == 'CL' ? null : _leaveType;
    final ready = _loaded &&
        (_kind != 'cl' || leaveType != null) &&
        _purpose.text.trim().isNotEmpty &&
        (_kind != 'od' || _place.text.trim().isNotEmpty) &&
        _periods.every((p) => _chosen[p['key']] != null) &&
        _works.every((w) => '${w['name'] ?? ''}'.trim().isNotEmpty && w['facultyId'] != null);
    return Scaffold(
      appBar: AppBar(title: const Text('Apply')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        _pick<String>('Form', _kind, _kinds, (v) => _kind = v),
        if (_kind == 'cl')
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: DropdownButtonFormField<String>(
              key: ValueKey(leaveType),
              initialValue: leaveType,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Type of leave', hintText: 'Choose the type of leave'),
              items: [
                DropdownMenuItem(value: 'CL', enabled: clTaken == null, child: Text(clTaken == null ? 'Casual Leave (CL)' : 'Casual Leave (CL), already used', style: clTaken == null ? null : _muted)),
                for (final (v, t) in const [('ML', 'Medical Leave (ML)'), ('Special', 'Special / Vacation Leave'), ('LOP', 'Loss Of Pay (LOP)')]) DropdownMenuItem(value: v, child: Text(t)),
              ],
              onChanged: (v) => setState(() => _leaveType = v!),
            ),
          ),
        Row(children: [
          _dateButton(_kind == 'permission' ? 'Date' : 'From', _from, true),
          if (_kind != 'permission') ...[const SizedBox(width: 10), _dateButton('To (optional)', _to, false)],
        ]),
        const SizedBox(height: 12),
        if (_kind == 'cl' && _oneDay) _pick<String>('Full day or half day', _half, const {'': 'Full day', 'morning': 'Half day, morning', 'afternoon': 'Half day, evening'}, (v) => _half = v),
        if (_kind == 'permission') _pick<String>('Time', _slot, {if (!_passed.contains('morning')) 'morning': 'Morning, 9.30 to 10.30 AM', if (!_passed.contains('evening')) 'evening': 'Evening, 3.45 to 4.45 PM'}, (v) => _slot = v),
        if (_kind == 'od') _text(_place, 'Place'),
        _text(_purpose, _kind == 'cl' ? 'Reason for leave' : 'Purpose', 2),
        if (_kind == 'cl') _text(_address, 'Address with phone no. while on leave', 2),
        OutlinedButton.icon(
          icon: const Icon(Icons.attach_file),
          label: Text(_proofFile?['name'] ?? 'Attach proof (optional)', overflow: TextOverflow.ellipsis),
          onPressed: _busy ? null : _pickProof,
        ),
        if (_proofFile != null) UploadBar(name: _proofFile!['name']!, sent: _sent),
        const Text('PDF, PNG or JPG, up to 5 MB', style: _muted),
        const SizedBox(height: 12),
        const Text('Your classes and who takes them', style: TextStyle(fontWeight: FontWeight.w800)),
        if (_from == null) const Text('Choose the date to see your class hours.', style: _muted),
        if (_loaded && _periods.isEmpty) const Text('You have no class hours then. You can submit the form.', style: _muted),
        const SizedBox(height: 8),
        for (final p in _periods)
          _pick<dynamic>('${_day(p['date'])}, period ${p['periodLabel']}, ${p['className']}', _chosen[p['key']], {
            for (final s in _staff)
              if (!(s['busy'] as List).contains(p['key']) && _canCover(s, p['classId'])) s['id']: '${s['name']}',
          }, (v) => _chosen['${p['key']}'] = v, reload: false),
        if (_loaded) ...[
          const Text('Department work alteration (optional)', style: TextStyle(fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          for (var i = 0; i < _works.length; i++)
            Card(
              key: ObjectKey(_works[i]),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(children: [
                  TextFormField(initialValue: _works[i]['name'] as String?, decoration: const InputDecoration(labelText: 'Work name'), onChanged: (v) => setState(() => _works[i]['name'] = v)),
                  const SizedBox(height: 8),
                  TextFormField(initialValue: _works[i]['description'] as String?, decoration: const InputDecoration(labelText: 'Work description'), onChanged: (v) => _works[i]['description'] = v),
                  const SizedBox(height: 8),
                  _pick<dynamic>('Allocated staff', _works[i]['facultyId'], {for (final s in _staff) if (s['own'] == true) s['id']: '${s['name']}'}, (v) => _works[i]['facultyId'] = v, reload: false),
                  TextButton(onPressed: () => setState(() => _works.removeAt(i)), child: const Text('Remove')),
                ]),
              ),
            ),
          OutlinedButton.icon(onPressed: () => setState(() => _works.add({})), icon: const Icon(Icons.add), label: const Text('Add work')),
        ],
        if (leaveType == 'CL' && _kind == 'cl' && _split != null && (_split['lop']['days'] as num) > 0) Text(_splitText(_split), style: const TextStyle(fontWeight: FontWeight.w700)),
        if (clTaken != null) Text('You have already used your casual leave for $clTaken. Choose another type of leave.', style: const TextStyle(color: AppColors.danger)),
        if (_error != null) Text(_error!, style: const TextStyle(color: AppColors.danger)),
        const SizedBox(height: 12),
        FilledButton(onPressed: ready && !_busy ? _submit : null, child: const Text('Submit form')),
      ]),
    );
  }
}

/// One form waiting for the signed-in HOD, Vice Principal or Principal.
class LeaveFormDecision extends ConsumerWidget {
  final _Row form;
  // the server lists only forms this login may decide, the Vice Principal's included
  const LeaveFormDecision(this.form, {super.key});

  Future<void> _decideReturn(BuildContext context, WidgetRef ref, bool approve) async {
    final remarks = await _ask(context, approve ? 'Cancel the remaining days of ${form['name']}?' : 'Why are you refusing this request?', label: approve ? null : 'Reason', required: !approve);
    if (remarks == null || !context.mounted) return;
    await _send(context, () => Api.instance.put('/staff-leave/forms/${form['id']}/return/decision', data: {'approve': approve, 'remarks': remarks}), approve ? 'Days cancelled' : 'Refused');
    ref.invalidate(leaveFormQueueProvider);
  }

  Future<void> _decide(BuildContext context, WidgetRef ref, bool approve) async {
    final remarks = await _ask(context, '${approve ? 'Approve' : 'Reject'} the ${_kinds[form['kind']]} form of ${form['name']}?', label: approve ? null : 'Reason', required: !approve);
    if (remarks == null || !context.mounted) return;
    await _send(context, () => Api.instance.put('/staff-leave/forms/${form['id']}/decision', data: {'approve': approve, 'remarks': remarks}), approve ? 'Approved' : 'Rejected');
    ref.invalidate(leaveFormQueueProvider);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => SectionCard(
        title: '${form['name']}',
        subtitle: '${_kinds[form['kind']]}  •  ${form['department']}',
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          ..._formLines(form),
          for (final h in form['hours'] as List? ?? const []) Text('${_day(h['date'])}, period ${h['periodLabel']}: ${h['substitute']}', style: _muted),
          Row(mainAxisAlignment: MainAxisAlignment.end, children: [
              if (form['hasProof'] == true) TextButton.icon(icon: const Icon(Icons.attach_file, size: 18), label: const Text('Proof'), onPressed: () => _proof(context, form)),
              if (_returnWaiting(form)) ...[
                TextButton(onPressed: () => _decideReturn(context, ref, false), child: const Text('Refuse', style: TextStyle(color: AppColors.danger))),
                TextButton(onPressed: () => _decideReturn(context, ref, true), child: const Text('Cancel those days')),
              ] else ...[
                TextButton(onPressed: () => _decide(context, ref, false), child: const Text('Reject', style: TextStyle(color: AppColors.danger))),
                TextButton(onPressed: () => _decide(context, ref, true), child: const Text('Approve')),
              ],
            ]),
        ]),
      );
}

// ---------------- Leave Admin ----------------

/// Leave Admin: waiting forms, records and reports. Super Admin: cancellation requests and leave accounts.
class LeaveOfficePage extends StatelessWidget {
  final VoidCallback? onLogout;
  final bool superAdmin;
  final int tab;
  const LeaveOfficePage({super.key, this.onLogout, this.superAdmin = false, this.tab = 0});

  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: superAdmin ? 2 : 4,
        initialIndex: tab,
        child: _Office(onLogout, superAdmin),
      );
}

class _Office extends StatefulWidget {
  final VoidCallback? onLogout;
  final bool superAdmin;
  const _Office(this.onLogout, this.superAdmin);
  @override
  State<_Office> createState() => _OfficeState();
}

class _OfficeState extends State<_Office> {
  List<_Row> _records = [], _staff = [], _students = [];
  bool _loading = true;
  String _search = '', _type = 'register', _department = '';
  DateTime _from = DateTime.now(), _to = DateTime.now();
  dynamic _faculty;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    await _send(context, () async {
      final records = _rows(await Api.instance.data('/staff-leave/records'));
      final staff = _rows(await Api.instance.data('/staff-leave/overview'));
      if (!widget.superAdmin) _students = _rows(await Api.instance.data('/staff-leave/student-records'));
      _records = records;
      _staff = staff;
    });
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _answer(_Row r, bool approve) async {
    final remarks = await _ask(context, approve ? 'Reverse this leave? The timetable changes are removed and the balance restored.' : 'Refuse the cancellation?',
        label: approve ? null : 'Reason', required: !approve);
    if (remarks == null || !mounted) return;
    await _send(context, () => Api.instance.put('/staff-leave/forms/${r['formId']}/reversal', data: {'approve': approve, 'remarks': remarks}), approve ? 'Reversed' : 'Refused');
    await _load();
  }

  /// The Leave Admin answers for an HOD, the Vice Principal or the Principal.
  Future<void> _decideForm(_Row r, bool approve) async {
    final remarks = await _ask(context, approve ? 'Approve this step for ${r['name']}? It then goes to the next approver, or is fully approved if this was the last.' : 'Why are you rejecting this form?',
        label: approve ? null : 'Reason', required: !approve);
    if (remarks == null || !mounted) return;
    await _send(context, () => Api.instance.put('/staff-leave/forms/${r['formId']}/decision', data: {'approve': approve, 'remarks': remarks}), approve ? 'Approved' : 'Rejected');
    await _load();
  }

  Widget _approvals() {
    final rows = _records.where((r) => r['formId'] != null && const ['pending', 'hod_approved', 'vp_approved'].contains(r['status'])).toList();
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(padding: const EdgeInsets.all(16), children: [
        const Text('A form appears here once every substitute staff member has accepted.', style: _muted),
        if (rows.isEmpty) const Text('No form is waiting.'),
        for (final r in rows)
          SectionCard(
            title: '${r['name']}',
            subtitle: '${r['department']}  •  ${r['type']}  •  ${_day(r['from'])} to ${_day(r['to'])}',
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${r['statusText']}. ${r['reason']}. ${r['approval']}'),
              Wrap(spacing: 4, children: [
                TextButton(onPressed: () => _decideForm(r, true), child: const Text('Approve')),
                TextButton(onPressed: () => _decideForm(r, false), child: const Text('Reject', style: TextStyle(color: AppColors.danger))),
              ]),
            ]),
          ),
      ]),
    );
  }

  /// Every approved form in the list in one PDF, each on its own page and followed by its proof.
  Future<void> _printAll(List<_Row> rows) => _send(context, () async {
        final forms = [for (final r in rows) await Api.instance.data('/staff-leave/forms/${r['formId']}') as Map];
        final pages = <int>[];
        var bytes = await staffFormsPdf(forms, pages);
        if (forms.any((f) => f['hasProof'] == true)) {
          bytes = await _joined('pdf?forms=${[for (var i = 0; i < rows.length; i++) '${rows[i]['formId']}:${pages[i]}'].join(',')}', bytes);
        }
        if (mounted) await saveFileAs(context, 'approved-leave-forms.pdf', bytes);
      });

  bool _has(_Row r) => '${r['name']} ${r['code']} ${r['department']} ${r['type'] ?? ''} ${r['statusText'] ?? ''}'.toLowerCase().contains(_search.toLowerCase());

  Widget _searchBox() => TextField(decoration: const InputDecoration(labelText: 'Search', prefixIcon: Icon(Icons.search)), onChanged: (v) => setState(() => _search = v));

  Future<void> _report(bool excel) async {
    final query = {
      'type': _type, 'faculty': _faculty, 'format': excel ? 'xlsx' : 'pdf',
      if (_type == 'register') ...{'from': DateFormat('yyyy-MM-dd').format(_from), 'to': DateFormat('yyyy-MM-dd').format(_to), 'departmentName': _department},
    };
    await _send(context, () async {
      if (excel) {
        try {
          final res = await Api.instance.dio.get<List<int>>('/staff-leave/reports', queryParameters: query, options: Options(responseType: ResponseType.bytes));
          if (mounted) await saveFileAs(context, '$_type-leave-report.xlsx', Uint8List.fromList(res.data!));
        } on DioException {
          throw ApiException('Could not make the file');
        }
        return;
      }
      final d = await Api.instance.data('/staff-leave/reports', query: query) as Map;
      final doc = pw.Document();
      final header = await collegePdfHeader();
      doc.addPage(pw.MultiPage(
        pageFormat: PdfPageFormat.a4.landscape,
        maxPages: 500,
        build: (_) => [
          header,
          pw.Text('${d['title']}', style: const pw.TextStyle(fontSize: 12)),
          for (final t in d['tables'] as List) ...[
            pw.SizedBox(height: 10),
            pw.Text('${t['heading']}', style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
            pw.TableHelper.fromTextArray(
              headers: [for (final h in t['head'] as List) '$h'],
              data: [for (final r in t['rows'] as List) [for (final c in r as List) '${c ?? ''}']],
              cellStyle: const pw.TextStyle(fontSize: 7),
              headerStyle: pw.TextStyle(fontSize: 7, fontWeight: pw.FontWeight.bold),
            ),
          ],
          // room to sign before it goes to the office
          if (_type == 'register') ...[
            pw.SizedBox(height: 40),
            pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceAround, children: [
              for (final s in const ['Leave Admin', 'Principal', 'Joint Secretary', 'Secretary']) pw.Text(s, style: const pw.TextStyle(fontSize: 10)),
            ]),
          ],
        ],
      ));
      final bytes = await doc.save();
      if (mounted) await saveFileAs(context, '$_type-leave-report.pdf', bytes);
    });
  }

  Future<void> _pickDay(bool from) async {
    final d = await showDatePicker(context: context, initialDate: from ? _from : _to, firstDate: DateTime(2024), lastDate: DateTime.now().add(const Duration(days: 365)));
    if (d == null) return;
    setState(() {
      if (from) {
        _from = d;
        if (_to.isBefore(d)) _to = d;
      } else {
        _to = d;
        if (_from.isAfter(d)) _from = d;
      }
    });
  }

  Widget _studentList() {
    final rows = _students.where((r) => '${r['name']} ${r['code']} ${r['department']} ${r['className']} ${r['type']} ${r['status']}'.toLowerCase().contains(_search.toLowerCase())).take(300).toList();
    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: rows.length + 1,
      itemBuilder: (_, i) {
        if (i == 0) {
          final ready = [for (final r in rows) if (r['status'] == 'approved') r['id']];
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            _searchBox(),
            FilledButton.icon(
              onPressed: ready.isEmpty ? null : () => downloadStudentLeaves(context, ready),
              icon: const Icon(Icons.print_outlined),
              label: Text('Download all approved (${ready.length})'),
            ),
          ]);
        }
        final r = rows[i - 1];
        return SectionCard(
          title: '${r['name']} (${r['code'] ?? '-'})',
          subtitle: '${r['department']} ${r['className']}  •  ${r['type']}',
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            StatusChip('${r['status']}'),
            Text('${_day(r['from'])} to ${_day(r['to'])}  •  ${r['days']} day(s)', style: _muted),
            Text('Reason: ${r['reason'] ?? ''}'),
            if (r['cancelStatus'] == 'requested') Text('Student asked the HOD to cancel: ${r['cancelReason']}', style: const TextStyle(color: AppColors.danger)),
            StudentLeaveButtons(id: r['id'], document: r['attachment'], approved: r['status'] == 'approved'),
          ]),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final waiting = _records.where((r) => r['status'] == 'cancel_requested').toList();
    final records = _records.where(_has).take(300).toList();
    final approved = _records.where(_has).where((r) => r['formId'] != null && const ['approved', 'cancel_requested'].contains(r['status'])).toList();
    final staff = _staff.where(_has).toList();
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.superAdmin ? 'Leave Management' : 'Leave Admin'),
        actions: [if (widget.onLogout != null) IconButton(tooltip: 'Log out', icon: const Icon(Icons.logout), onPressed: widget.onLogout)],
        bottom: TabBar(labelPadding: EdgeInsets.zero, isScrollable: true, tabs: [
          for (final t in widget.superAdmin ? [waiting.isEmpty ? 'Cancellations' : 'Cancellations (${waiting.length})', 'Accounts'] : ['Approvals', 'Records', 'Students', 'Reports'])
            Tab(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Text(t))),
        ]),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : TabBarView(children: [
              if (!widget.superAdmin) _approvals(),
              if (widget.superAdmin) RefreshIndicator(
                onRefresh: _load,
                child: ListView(padding: const EdgeInsets.all(16), children: [
                  if (waiting.isEmpty) const Text('No cancellation is waiting for you.'),
                  for (final r in waiting)
                    SectionCard(
                      title: '${r['name']}',
                      subtitle: '${r['type']}  •  ${_day(r['from'])} to ${_day(r['to'])}',
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${r['reason']}. ${r['approval']}'),
                        Wrap(spacing: 4, children: [
                          TextButton(onPressed: () => _answer(r, true), child: const Text('Approve and reverse')),
                          TextButton(onPressed: () => _answer(r, false), child: const Text('Refuse', style: TextStyle(color: AppColors.danger))),
                        ]),
                      ]),
                    ),
                ]),
              ),
              if (!widget.superAdmin) ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: records.length + 1,
                itemBuilder: (_, i) => i > 0
                    ? _RecordCard(records[i - 1])
                    : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        _searchBox(),
                        FilledButton.icon(
                            onPressed: approved.isEmpty ? null : () => _printAll(approved),
                            icon: const Icon(Icons.print_outlined),
                            label: Text('Download all approved (${approved.length})'),
                          ),
                      ]),
              ),
              if (!widget.superAdmin) _studentList(),
              if (widget.superAdmin) ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: staff.length + 1,
                itemBuilder: (_, i) {
                  if (i == 0) return _searchBox();
                  final s = staff[i - 1];
                  return ListTile(
                    title: Text('${s['name']}'),
                    subtitle: Text('${s['department']}  •  CL ${s['clThisMonth']}  •  Overall ${s['overallCl']}  •  LOP ${s['lopYear']}'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () async {
                      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => _AccountPage(s['id'], '${s['name']}')));
                      await _load();
                    },
                  );
                },
              ),
              if (!widget.superAdmin) ListView(padding: const EdgeInsets.all(16), children: [
                DropdownButtonFormField<String>(
                  initialValue: _type,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Report'),
                  items: const [
                    DropdownMenuItem(value: 'register', child: Text('Daily / date range report')),
                    DropdownMenuItem(value: 'institution', child: Text('Institution leave report')),
                    DropdownMenuItem(value: 'statement', child: Text('Individual leave statement')),
                    DropdownMenuItem(value: 'departments', child: Text('Department-wise summary')),
                    DropdownMenuItem(value: 'balances', child: Text('Leave balance details')),
                    DropdownMenuItem(value: 'transactions', child: Text('Transaction history')),
                    DropdownMenuItem(value: 'cancellations', child: Text('Cancellations and reversals')),
                  ],
                  onChanged: (v) => setState(() => _type = v!),
                ),
                if (_type == 'register') ...[
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: _department,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Department'),
                    items: [
                      const DropdownMenuItem(value: '', child: Text('All departments')),
                      for (final d in {for (final s in _staff) '${s['department']}'}) DropdownMenuItem(value: d, child: Text(d)),
                    ],
                    onChanged: (v) => setState(() => _department = v!),
                  ),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(child: OutlinedButton(onPressed: () => _pickDay(true), child: Text('From ${DateFormat('d MMM yyyy').format(_from)}'))),
                    const SizedBox(width: 10),
                    Expanded(child: OutlinedButton(onPressed: () => _pickDay(false), child: Text('To ${DateFormat('d MMM yyyy').format(_to)}'))),
                  ]),
                ],
                if (_type == 'statement') ...[
                  const SizedBox(height: 12),
                  DropdownButtonFormField<dynamic>(
                    initialValue: _faculty,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Staff member'),
                    items: [for (final s in _staff) DropdownMenuItem(value: s['id'], child: Text('${s['name']} (${s['department']})', overflow: TextOverflow.ellipsis))],
                    onChanged: (v) => setState(() => _faculty = v),
                  ),
                ],
                const SizedBox(height: 16),
                for (final (label, excel) in const [('Download PDF', false), ('Download Excel', true)])
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: FilledButton(onPressed: _type == 'statement' && _faculty == null ? null : () => _report(excel), child: Text(label)),
                  ),
              ]),
            ]),
    );
  }
}

class _RecordCard extends StatelessWidget {
  final _Row r;
  const _RecordCard(this.r);
  @override
  Widget build(BuildContext context) => SectionCard(
        title: '${r['name']}',
        subtitle: '${r['department']}  •  ${r['type']}',
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          StatusChip('${r['statusText']}'),
          Text('${_day(r['from'])} to ${_day(r['to'])}${r['days'] != null ? '  •  ${r['days']} day(s)' : ''}', style: _muted),
          if ('${r['reason']}'.isNotEmpty) Text('${r['reason']}'),
          if ('${r['approval']}'.isNotEmpty) Text('${r['approval']}', style: _muted),
          if (r['formId'] != null)
            Wrap(spacing: 4, children: [
              if (r['hasProof'] == true)
                TextButton.icon(icon: const Icon(Icons.attach_file, size: 18), label: const Text('Proof'), onPressed: () => _proof(context, {'id': r['formId']})),
              if (_inForce(r))
                TextButton.icon(
                    icon: const Icon(Icons.download_outlined, size: 18),
                    label: const Text('Download form'),
                    onPressed: () => _download(context, {'id': r['formId'], 'kind': 'leave', 'from_date': r['from']})),
            ]),
        ]),
      );
}

class _AccountPage extends StatefulWidget {
  final dynamic id;
  final String name;
  const _AccountPage(this.id, this.name);
  @override
  State<_AccountPage> createState() => _AccountState();
}

class _AccountState extends State<_AccountPage> {
  _Row? _data;
  String _field = 'cl';
  final _days = TextEditingController(), _note = TextEditingController();
  final _month = TextEditingController(text: DateFormat('yyyy-MM').format(DateTime.now()));

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _days.dispose();
    _note.dispose();
    _month.dispose();
    super.dispose();
  }

  Future<void> _load() => _send(context, () async {
        final data = Map<String, dynamic>.from(await Api.instance.data('/staff-leave/accounts/${widget.id}') as Map);
        if (mounted) setState(() => _data = data);
      });

  Future<void> _save() async {
    if (await _ask(context, "Change ${widget.name}'s account? This is recorded and cannot be removed.") == null || !mounted) return;
    final ok = await _send(context, () => Api.instance.post('/staff-leave/accounts/${widget.id}/adjustments',
        data: {'field': _field, 'days': num.tryParse(_days.text.trim()), 'month': _month.text.trim(), 'note': _note.text.trim()}), 'Saved');
    if (!ok) return;
    _days.clear();
    _note.clear();
    await _load();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.name)),
        body: _data == null
            ? const Center(child: CircularProgressIndicator())
            : ListView(padding: const EdgeInsets.all(16), children: [
                _tiles(Map<String, dynamic>.from(_data!['account'] as Map)),
                SectionCard(
                  title: 'Add a credit or deduction',
                  child: Column(children: [
                    DropdownButtonFormField<String>(
                      initialValue: _field,
                      decoration: const InputDecoration(labelText: 'What to change'),
                      items: [for (final f in _fields.entries) DropdownMenuItem(value: f.key, child: Text(f.value))],
                      onChanged: (v) => _field = v!,
                    ),
                    const SizedBox(height: 8),
                    TextField(controller: _days, keyboardType: const TextInputType.numberWithOptions(signed: true, decimal: true), decoration: const InputDecoration(labelText: 'Days (+ credit, - deduct)')),
                    const SizedBox(height: 8),
                    TextField(controller: _month, decoration: const InputDecoration(labelText: 'Month (YYYY-MM)')),
                    const SizedBox(height: 8),
                    TextField(controller: _note, decoration: const InputDecoration(labelText: 'Why')),
                    const SizedBox(height: 8),
                    FilledButton(onPressed: _save, child: const Text('Save change')),
                  ]),
                ),
                for (final a in _rows(_data!['adjustments']))
                  ListTile(
                    title: Text('${_fields[a['field']]}: ${a['days']} (${a['month']})'),
                    subtitle: Text('${a['note']}  •  ${a['by']}  •  ${_day(a['createdAt'])}'),
                  ),
                const Text('Leave history', style: TextStyle(fontWeight: FontWeight.w800)),
                for (final r in _rows(_data!['records'])) _RecordCard(r),
              ]),
      );
}
