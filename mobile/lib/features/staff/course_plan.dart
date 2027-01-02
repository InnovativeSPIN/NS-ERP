/// Course plans, driven by the server's template (backend/utils/coursePlanTemplates.js):
/// the same definition builds the website's form and this one.
library;

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/form_page.dart';
import '../../core/resource.dart' show confirmDialog;
import '../../core/theme.dart';
import '../../core/widgets.dart';

typedef Json = Map<String, dynamic>;
List<Json> _rows(dynamic v) => [for (final e in (v as List? ?? [])) Map<String, dynamic>.from(e as Map)];

const _own = '/faculty/academics/my-course-plans';
const _department = '/department-admin/academics/faculty-course-plans';

final _plans = FutureProvider.autoDispose.family<List<Json>, String>((_, base) async => _rows(await Api.instance.data(base)));

/// The whole course plan of one allocation, for the HOD who has to approve it.
void openDepartmentPlan(BuildContext context, Object assignmentId) => Navigator.of(context)
    .push(MaterialPageRoute<void>(builder: (_) => _PlanPage('$_department/$assignmentId', readOnly: true)));

class CoursePlansPage extends ConsumerWidget {
  /// The HOD's view of everyone's plans; they can be opened or deleted.
  final bool department;
  const CoursePlansPage({super.key, this.department = false});

  String get _base => department ? _department : _own;

  Future<void> _delete(BuildContext context, WidgetRef ref, Json p) async {
    final ask = 'Delete the course plan of ${p['subjectCode']} (${p['className']}) by ${p['facultyName']}? '
        'Its details and ${p['topics']} topics are removed for good.';
    if (!await confirmDialog(context, ask)) return;
    try {
      await Api.instance.delete('$_department/${p['assignmentId']}');
      if (context.mounted) showSnack(context, 'Course plan deleted');
      ref.invalidate(_plans(_base));
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: Text(department ? 'Faculty Course Plans' : 'My Course Plans')),
        body: AsyncBody<List<Json>>(
          value: ref.watch(_plans(_base)),
          onRefresh: () async => ref.invalidate(_plans(_base)),
          builder: (rows) => rows.isEmpty
              ? const EmptyState(icon: Icons.menu_book_outlined, title: 'No subjects allocated')
              : ListView(padding: const EdgeInsets.all(12), children: [
                  for (final p in rows)
                    Card(
                      child: ListTile(
                        title: Text('${p['subjectCode']}  ${p['subjectName']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${p['className']}  •  Sem ${p['semester']}  •  ${p['academicYear']}\n'
                            '${department ? '${p['facultyName'] ?? ''}  •  ' : ''}'
                            '${p['detailsComplete'] == true ? '${p['topicsCovered']} of ${p['topics']} topics covered' : 'Course details not filled in'}'),
                        isThreeLine: true,
                        trailing: department && (p['detailsStarted'] == true || (p['topics'] ?? 0) > 0)
                            ? IconButton(
                                tooltip: 'Delete course plan',
                                icon: const Icon(Icons.delete_outline, color: AppColors.danger),
                                onPressed: () => _delete(context, ref, p),
                              )
                            : null,
                        onTap: () async {
                          await Navigator.of(context)
                              .push(MaterialPageRoute(builder: (_) => _PlanPage('$_base/${p['assignmentId']}', readOnly: department)));
                          ref.invalidate(_plans(_base));
                        },
                      ),
                    ),
                ]),
        ),
      );
}

const _college = '/principal/course-plans';

final _report = FutureProvider.autoDispose<Json>((_) async => Map<String, dynamic>.from(await Api.instance.data(_college) as Map));

String _verifiedBy(Json plan) => [
      for (final m in _rows(plan['verified'])) m['role'] == 'principal' ? 'Principal' : 'Vice Principal'
    ].join(', ');

/// Principal and Vice Principal: who has uploaded a course plan, department-wise and faculty-wise.
class CollegeCoursePlansPage extends ConsumerStatefulWidget {
  const CollegeCoursePlansPage({super.key});
  @override
  ConsumerState<CollegeCoursePlansPage> createState() => _CollegeState();
}

class _CollegeState extends ConsumerState<CollegeCoursePlansPage> {
  bool _pendingOnly = false;

  Widget _plan(Json p) {
    final topics = p['topics'] as int, by = _verifiedBy(p);
    return ListTile(
      dense: true,
      title: Text('${p['subjectCode']}  ${p['subjectName']}'),
      subtitle: Text('${p['className']}  •  ${p['academicYear']}\n'
          '${topics == 0 ? 'Not uploaded' : 'Uploaded: $topics topics${by.isEmpty ? ', not verified' : ', verified by $by'}'}'),
      isThreeLine: true,
      leading: Icon(topics == 0 ? Icons.cancel_outlined : by.isEmpty ? Icons.check_circle_outline : Icons.verified,
          color: topics == 0 ? AppColors.danger : Colors.green),
      onTap: topics == 0
          ? null
          : () async {
              await Navigator.of(context)
                  .push(MaterialPageRoute(builder: (_) => _PlanPage('$_college/${p['assignmentId']}', readOnly: true)));
              ref.invalidate(_report);
            },
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Course Plans')),
        body: AsyncBody<Json>(
          value: ref.watch(_report),
          onRefresh: () async => ref.invalidate(_report),
          builder: (report) {
            final plans = _rows(report['plans']), idle = _rows(report['noSubject']);
            final departments = {for (final r in [...plans, ...idle]) '${r['department']}'}.toList()..sort();
            return ListView(padding: const EdgeInsets.all(12), children: [
              SwitchListTile(
                title: const Text('Show only what is not uploaded'),
                value: _pendingOnly,
                onChanged: (v) => setState(() => _pendingOnly = v),
              ),
              for (final d in departments)
                Builder(builder: (context) {
                  final mine = plans.where((p) => p['department'] == d).toList();
                  final shown = _pendingOnly ? mine.where((p) => p['topics'] == 0).toList() : mine;
                  final noSubject = _pendingOnly ? const <Json>[] : idle.where((f) => f['department'] == d).toList();
                  if (shown.isEmpty && noSubject.isEmpty) return const SizedBox.shrink();
                  final pending = {for (final p in mine) if (p['topics'] == 0) p['facultyId']}.length;
                  final faculty = <dynamic, List<Json>>{};
                  for (final p in shown) {
                    faculty.putIfAbsent(p['facultyId'], () => []).add(p);
                  }
                  return Card(
                    child: ExpansionTile(
                      title: Text(d, style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text('${mine.where((p) => p['topics'] > 0).length} of ${mine.length} course plans uploaded'
                          '  •  $pending faculty pending'),
                      children: [
                        for (final list in faculty.values)
                          ExpansionTile(
                            title: Text('${list.first['facultyName']}'),
                            subtitle: Text('${list.where((p) => p['topics'] > 0).length} of ${list.length} uploaded'),
                            children: [for (final p in list) _plan(p)],
                          ),
                        for (final f in noSubject)
                          ListTile(dense: true, title: Text('${f['facultyName']}'), subtitle: const Text('No subject allotted')),
                      ],
                    ),
                  );
                }),
            ]);
          },
        ),
      );
}

class _PlanPage extends StatefulWidget {
  final String path;
  final bool readOnly;
  const _PlanPage(this.path, {required this.readOnly});
  @override
  State<_PlanPage> createState() => _PlanState();
}

class _PlanState extends State<_PlanPage> {
  Json? _plan;
  String? _error;
  bool _changed = false, _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = Map<String, dynamic>.from(await Api.instance.data(widget.path) as Map);
      if (mounted) {
        setState(() {
          _plan = d;
          _error = null;
          _changed = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _saveDetails() async {
    setState(() => _busy = true);
    try {
      final r = (await Api.instance.put('${widget.path}/details', data: {'details': _plan!['details']}) as Map)['data'] as Map;
      if (!mounted) return;
      final missing = r['missing'] as List;
      showSnack(context, missing.isEmpty ? 'Saved. The course plan is open.' : 'Saved as draft. ${missing.length} items still needed.');
      await _load();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  /// Opens the editor for one template field; null when nothing was changed.
  Future<dynamic> _edit(Json field, dynamic value) => Navigator.of(context).push<dynamic>(MaterialPageRoute(
      builder: (_) => _FieldEditor(field, value, Map<String, dynamic>.from(_plan!['details'] as Map), widget.readOnly)));

  static String _summary(Json field, dynamic value) {
    if (value == null || (value is String && value.isEmpty)) return 'Not filled in';
    switch (field['kind']) {
      case 'list':
        return (value as List).isEmpty ? 'Not filled in' : value.join('\n');
      case 'table':
        return (value as List).isEmpty ? 'No rows' : '${value.length} row${value.length == 1 ? '' : 's'}';
      case 'matrix':
        // the server returns a blank row per outcome, so count the rows that have something in them
        final filled = (value as List).where((r) => (r as Map).values.any((v) => '$v'.isNotEmpty)).length;
        return filled == 0 ? 'Not filled in' : 'Filled for $filled of ${value.length} outcomes';
      case 'choices':
        final answered = (value as Map).values.where((v) => '$v'.isNotEmpty).length;
        return '$answered of ${(field['items'] as List).length} answered';
      case 'checklist':
        return '${(value as List).length} of ${(field['items'] as List).length} ticked';
      default:
        return '$value';
    }
  }

  Widget _fieldTile(Json field, dynamic value, void Function(dynamic) onChanged) => Card(
        child: ListTile(
          title: Text('${field['label']}${field['required'] == true ? ' *' : ''}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
          subtitle: Text(_summary(field, value), maxLines: 3, overflow: TextOverflow.ellipsis),
          trailing: const Icon(Icons.chevron_right),
          onTap: () async {
            final v = await _edit(field, value);
            if (v != null) onChanged(v);
          },
        ),
      );

  Future<void> _lesson([Json? row]) async {
    final template = _plan!['template'] as Map;
    final format = template['lessons'] as Map;
    final saved = await FormPage.open(
      context,
      FormPage(
        title: row == null ? 'Add topic' : 'Edit topic',
        initial: row ?? const {'periods_required': 1},
        fields: [
          Field('unit_number', '${format['groupLabel']} number'),
          Field('unit_label', '${format['groupLabel']}'),
          Field('topic', '${format['topicLabel']}', kind: FieldKind.multiline, required: true),
          const Field('periods_required', 'No. of periods', required: true),
          const Field('co_number', 'Course outcome'),
          if (format['showBtl'] == true) const Field('btl', 'BTL'),
          Field('delivery_mode', 'Delivery mode', kind: FieldKind.choice, options: [for (final o in format['deliveryOptions'] as List) '$o']),
          if (format['showReference'] == true) const Field('reference_book', 'Reference book'),
          const Field('tentative_date', 'Tentative date', kind: FieldKind.date),
        ],
        onSave: (v, _) => row == null
            ? Api.instance.post('${widget.path}/lessons', data: v)
            : Api.instance.put('${widget.path}/lessons/${row['id']}', data: v),
      ),
    );
    if (saved) await _load();
  }

  Future<void> _submit(int drafts) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(title: const Text('Submit to HOD?'), content: Text(drafts == 0 ? 'The course plan will be sent to the HOD without topics.' : '$drafts row(s) will be sent to the HOD for approval.'), actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Submit')),
      ]),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await Api.instance.post('${widget.path}/submit');
      if (mounted) showSnack(context, 'Sent to the HOD for approval');
      await _load();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _delete(Json row) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(title: const Text('Delete this topic?'), actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Delete')),
      ]),
    );
    if (ok != true) return;
    try {
      await Api.instance.delete('${widget.path}/lessons/${row['id']}');
      await _load();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
  }

  bool get _mine => _rows(_plan!['verified']).any((m) => m['role'] == _plan!['myRole']);

  Future<void> _verify() async {
    setState(() => _busy = true);
    try {
      if (_mine) {
        await Api.instance.delete('${widget.path}/verify');
      } else {
        await Api.instance.put('${widget.path}/verify');
      }
      await _load();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final p = _plan;
    if (p == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Course Plan')),
        body: _error == null ? const Center(child: CircularProgressIndicator()) : EmptyState(icon: Icons.error_outline, title: _error!),
      );
    }
    final info = p['info'] as Map, template = p['template'] as Map;
    final details = Map<String, dynamic>.from(p['details'] as Map);
    final progress = Map<String, dynamic>.from(p['progress'] as Map? ?? {});
    final complete = p['complete'] == true;
    final lessons = _rows(p['lessons']);
    final drafts = lessons.where((l) => [null, 'rejected', 'revision_requested'].contains(l['approval_status'])).length;
    final syllabus = _rows(template['syllabus']);
    final emptyAllowed = info['syllabusType'] == 'non-syllabus' && lessons.isEmpty;
    const locked = EmptyState(icon: Icons.lock_outline, title: 'Fill in the course details first');
    return DefaultTabController(
      length: syllabus.isEmpty ? 4 : 5,
      child: Scaffold(
        appBar: AppBar(
          title: Text('${info['subjectCode']}  ${info['className']}'),
          actions: [
            // only the Principal and Vice Principal get a role back from the server
            if (p['myRole'] != null && lessons.isNotEmpty)
              TextButton.icon(
                icon: Icon(_mine ? Icons.verified : Icons.verified_outlined, color: Colors.white),
                label: Text(_mine ? 'Verified' : 'Verify', style: const TextStyle(color: Colors.white)),
                onPressed: _busy ? null : _verify,
              ),
          ],
          bottom: TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [
            const Tab(text: 'Details'),
            if (syllabus.isNotEmpty) const Tab(text: 'Syllabus'),
            const Tab(text: 'Lessons'),
            const Tab(text: 'Course plan'),
            const Tab(text: 'Students'),
          ]),
        ),
        body: TabBarView(children: [
          ListView(padding: const EdgeInsets.all(12), children: [
            SectionCard(
              title: '${info['subjectName']}',
              subtitle: '${template['title']}  •  ${info['staffName']}',
              child: Text('${info['yearSemester']}  •  ${info['academicYear']}  •  ${info['strength']} students'),
            ),
            for (final f in _rows(template['details']))
              _fieldTile(f, details[f['key']], (v) {
                setState(() {
                  (p['details'] as Map)[f['key']] = v;
                  _changed = true;
                });
              }),
            if (!widget.readOnly)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: FilledButton(onPressed: _changed && !_busy ? _saveDetails : null, child: const Text('Save details')),
              ),
          ]),
          if (syllabus.isNotEmpty)
            ListView(padding: const EdgeInsets.all(12), children: [
              for (final f in syllabus)
                _fieldTile(f, progress[f['key']], (v) async {
                  try {
                    await Api.instance.put('${widget.path}/progress/${f['key']}', data: {'value': v});
                    await _load();
                  } on ApiException catch (e) {
                    if (context.mounted) showSnack(context, e.message, error: true);
                  }
                }),
            ]),
          !complete && !widget.readOnly
              ? locked
              : Scaffold(
                  floatingActionButton: widget.readOnly
                      ? null
                      : FloatingActionButton.extended(icon: const Icon(Icons.add), label: const Text('Topic'), onPressed: _lesson),
                  body: lessons.isEmpty && (!emptyAllowed || widget.readOnly)
                      ? const EmptyState(icon: Icons.list_alt, title: 'No topics yet')
                      : ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 88), children: [
                          if (!widget.readOnly)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: Wrap(spacing: 8, runSpacing: 8, children: [
                                // topics are stored as drafts as they are added
                                OutlinedButton.icon(
                                  icon: const Icon(Icons.save_outlined),
                                  label: const Text('Save as Draft'),
                                  onPressed: _busy ? null : () => showSnack(context, 'Saved as draft. The HOD gets it only after Final Submit.'),
                                ),
                                FilledButton.icon(
                                  icon: const Icon(Icons.send),
                                  label: Text(emptyAllowed ? 'Final Submit' : drafts == 0 ? 'Submitted to HOD' : 'Final Submit ($drafts not sent)'),
                                  onPressed: (drafts == 0 && !emptyAllowed) || _busy ? null : () => _submit(drafts),
                                ),
                              ]),
                            ),
                          for (final l in lessons)
                            Card(
                              child: ListTile(
                                title: Text('${l['sno']}. ${l['topic']}'),
                                subtitle: Text('${'${l['unit_label'] ?? ''}'.isEmpty ? '' : '${l['unit_label']}  •  '}${l['periods_taken'] ?? 0}/${l['periods_required']} periods  •  ${l['approval_status'] ?? 'draft'}'
                                    '${l['approval_remarks'] != null ? '\n${l['approval_remarks']}' : ''}'),
                                onTap: widget.readOnly ? null : () => _lesson(l),
                                trailing: widget.readOnly
                                    ? null
                                    : IconButton(tooltip: 'Delete topic', icon: const Icon(Icons.delete_outline, color: AppColors.danger), onPressed: () => _delete(l)),
                              ),
                            ),
                        ]),
                ),
          !complete && !widget.readOnly
              ? locked
              : ListView(padding: const EdgeInsets.all(12), children: [
                  for (final f in _rows(template['progress']))
                    _fieldTile(f, progress[f['key']], (v) async {
                      try {
                        await Api.instance.put('${widget.path}/progress/${f['key']}', data: {'value': v});
                        await _load();
                      } on ApiException catch (e) {
                        if (context.mounted) showSnack(context, e.message, error: true);
                      }
                    }),
                ]),
          ListView(children: [
            for (final s in _rows(p['students'])) ListTile(dense: true, title: Text('${s['name']}'), subtitle: Text('${s['registerNumber']}')),
          ]),
        ]),
      ),
    );
  }
}

/// Edits one template field of any kind and returns the new value.
class _FieldEditor extends StatefulWidget {
  final Json field;
  final dynamic value;
  final Json details;
  final bool readOnly;
  const _FieldEditor(this.field, this.value, this.details, this.readOnly);
  @override
  State<_FieldEditor> createState() => _FieldState();
}

class _FieldState extends State<_FieldEditor> {
  late final String kind = '${widget.field['kind']}';
  late dynamic _value;

  @override
  void initState() {
    super.initState();
    final copy = widget.value == null ? null : jsonDecode(jsonEncode(widget.value));
    switch (kind) {
      // each line sits in its own box so a text field stays with its line when others are removed
      case 'list':
        _value = [for (final v in (copy as List? ?? [''])) <dynamic>[v]];
      case 'table':
        _value = _rows(copy ?? widget.field['defaults']);
      case 'matrix':
        final outcomes = (widget.details['${widget.field['rowsFrom']}'] as List? ?? []).length;
        final old = _rows(copy);
        _value = [for (var i = 0; i < outcomes; i++) i < old.length ? old[i] : <String, dynamic>{}];
      case 'choices':
        _value = Map<String, dynamic>.from(copy as Map? ?? {});
      case 'checklist':
        _value = <dynamic>{...(copy as List? ?? [])};
      default:
        _value = '${copy ?? widget.field['default'] ?? ''}';
    }
  }

  dynamic get _result => switch (kind) {
        'list' => [for (final b in _value as List) if ('${b[0]}'.trim().isNotEmpty) b[0]],
        'checklist' => (_value as Set).toList(),
        _ => _value,
      };

  Widget _text(String initial, void Function(String) onChanged, {String? label, int lines = 1, bool number = false}) => TextFormField(
        initialValue: initial,
        readOnly: widget.readOnly,
        minLines: 1,
        maxLines: lines,
        keyboardType: number ? TextInputType.number : null,
        decoration: InputDecoration(labelText: label),
        onChanged: onChanged,
      );

  Widget _cell(Json row, Json col) {
    final key = '${col['key']}', label = '${col['label']}';
    if (col['type'] == 'date') {
      return OutlinedButton.icon(
        icon: const Icon(Icons.calendar_today, size: 16),
        label: Text('$label: ${row[key] ?? ''}'),
        onPressed: widget.readOnly
            ? null
            : () async {
                final d = await showDatePicker(
                    context: context,
                    initialDate: DateTime.tryParse('${row[key]}') ?? DateTime.now(),
                    firstDate: DateTime(2000),
                    lastDate: DateTime(2100));
                if (d != null) setState(() => row[key] = DateFormat('yyyy-MM-dd').format(d));
              },
      );
    }
    return _text('${row[key] ?? ''}', (v) => row[key] = v,
        label: label, lines: col['type'] == 'textarea' ? 5 : 1, number: col['type'] == 'number');
  }

  List<Widget> _body() {
    const gap = SizedBox(height: 10);
    switch (kind) {
      case 'list':
        final list = _value as List;
        return [
          for (var i = 0; i < list.length; i++)
            Padding(
              key: ObjectKey(list[i]),
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(children: [
                Expanded(child: _text('${list[i][0]}', (v) => list[i][0] = v, label: '${i + 1}', lines: 4)),
                if (!widget.readOnly) IconButton(tooltip: 'Remove line', icon: const Icon(Icons.close), onPressed: () => setState(() => list.removeAt(i))),
              ]),
            ),
          if (!widget.readOnly)
            TextButton.icon(onPressed: () => setState(() => list.add(<dynamic>[''])), icon: const Icon(Icons.add), label: const Text('Add line')),
        ];
      case 'table':
        final rows = _value as List<Json>;
        return [
          for (var i = 0; i < rows.length; i++)
            Card(
              key: ObjectKey(rows[i]),
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Row(children: [
                    Expanded(child: Text('Row ${i + 1}', style: const TextStyle(fontWeight: FontWeight.w700))),
                    if (!widget.readOnly)
                      IconButton(tooltip: 'Remove row', icon: const Icon(Icons.delete_outline), onPressed: () => setState(() => rows.removeAt(i))),
                  ]),
                  for (final c in _rows(widget.field['columns'])) ...[_cell(rows[i], c), gap],
                ]),
              ),
            ),
          if (!widget.readOnly)
            TextButton.icon(onPressed: () => setState(() => rows.add(<String, dynamic>{})), icon: const Icon(Icons.add), label: const Text('Add row')),
        ];
      case 'matrix':
        final rows = _value as List<Json>;
        final outcomes = _rows(widget.details['${widget.field['rowsFrom']}']);
        if (rows.isEmpty) return [const Text('Enter the course outcomes first.')];
        return [
          Text('${widget.field['help'] ?? ''}', style: const TextStyle(color: AppColors.muted, fontSize: 12)),
          for (var i = 0; i < rows.length; i++)
            SectionCard(
              title: '${outcomes[i]['code'] ?? 'CO ${i + 1}'}',
              child: Wrap(spacing: 8, runSpacing: 8, children: [
                for (final c in widget.field['columns'] as List)
                  SizedBox(
                    width: 74,
                    child: DropdownButtonFormField<String>(
                      initialValue: '${rows[i]['$c'] ?? ''}',
                      isExpanded: true,
                      decoration: InputDecoration(labelText: '$c', contentPadding: const EdgeInsets.symmetric(horizontal: 8)),
                      items: [for (final v in ['', '1', '2', '3', '-']) DropdownMenuItem(value: v, child: Text(v))],
                      onChanged: widget.readOnly ? null : (v) => rows[i]['$c'] = v ?? '',
                    ),
                  ),
              ]),
            ),
        ];
      case 'choices':
        final map = _value as Json;
        return [
          for (final item in widget.field['items'] as List)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('$item'),
                Wrap(spacing: 8, children: [
                  for (final o in widget.field['options'] as List)
                    ChoiceChip(label: Text('$o'), selected: map['$item'] == o, onSelected: widget.readOnly ? null : (_) => setState(() => map['$item'] = o)),
                ]),
              ]),
            ),
        ];
      case 'checklist':
        final ticked = _value as Set;
        return [
          for (final item in widget.field['items'] as List)
            CheckboxListTile(
              title: Text('$item', style: const TextStyle(fontSize: 14)),
              value: ticked.contains(item),
              onChanged: widget.readOnly ? null : (v) => setState(() => v! ? ticked.add(item) : ticked.remove(item)),
            ),
        ];
      default:
        return [_text('$_value', (v) => _value = v, lines: kind == 'textarea' ? 10 : 2, number: widget.field['type'] == 'number')];
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text('${widget.field['label']}', maxLines: 2, style: const TextStyle(fontSize: 15)),
          actions: [if (!widget.readOnly) TextButton(onPressed: () => Navigator.pop(context, _result), child: const Text('Done'))],
        ),
        body: SingleChildScrollView(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: _body())),
      );
}
