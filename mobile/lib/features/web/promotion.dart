/// Student promotion: pick a group, tick the students, promote; and undo from history.
library;

import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/resource.dart';
import '../../core/widgets.dart';

Widget promotionGroups({required bool superAdmin}) => ResourcePage(Res(
      'Promotion',
      '/promotions/groups',
      line: '{department}  •  {batch}',
      sub: 'Semester {semester}  •  {students} students',
      filters: const ['department', 'batch', 'semester'],
      top: [if (superAdmin) const Act('Undo the last "promote all"', '/promotions/all/undo', method: 'POST', body: {'confirm': true})],
      open: (g) => _PromotePage(g),
    ));

Widget promotionHistory() => const ResourcePage(Res(
      'Promotion history',
      '/promotions',
      line: '{department.short_name}  •  {batch}',
      sub: 'Sem {fromSemester} to {toSemester}  •  {status}  •  {createdAt}',
      filters: ['status', 'batch'],
      actions: [
        Act('Show students', '/promotions/{id}/students', method: 'GET', confirm: false),
        Act('Undo promotion', '/promotions/{id}/undo', method: 'POST', body: {'confirm': true}),
      ],
    ));

class _PromotePage extends StatefulWidget {
  final Json group;
  const _PromotePage(this.group);
  @override
  State<_PromotePage> createState() => _PromoteState();
}

class _PromoteState extends State<_PromotePage> {
  List<Json>? _students;
  final _chosen = <dynamic>{};
  String? _error;
  bool _busy = false;

  Json get _key => {for (final k in const ['departmentId', 'batch', 'semester']) k: widget.group[k]};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = (await Api.instance.get('/promotions/preview', query: _key) as Map)['data'];
      final rows = asRows(data is List ? data : (data as Map)['students']);
      if (!mounted) return;
      setState(() {
        _students = rows;
        _chosen
          ..clear()
          ..addAll(rows.map((s) => s['id'] ?? s['studentId']));
        _error = null;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _promote() async {
    if (!await confirmDialog(context, 'Promote ${_chosen.length} students?')) return;
    setState(() => _busy = true);
    try {
      await Api.instance.post('/promotions', data: {..._key, 'promoteIds': _chosen.toList()});
      if (!mounted) return;
      showSnack(context, 'Promoted');
      Navigator.pop(context);
    } on ApiException catch (e) {
      if (!mounted) return;
      showSnack(context, e.message, error: true);
      setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final students = _students;
    return Scaffold(
      appBar: AppBar(title: Text('${widget.group['batch']}  Sem ${widget.group['semester']}')),
      body: _error != null
          ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)))
          : students == null
              ? const Center(child: CircularProgressIndicator())
              : ListView.builder(
                  itemCount: students.length,
                  itemBuilder: (_, i) {
                    final s = students[i];
                    final id = s['id'] ?? s['studentId'];
                    return CheckboxListTile(
                      value: _chosen.contains(id),
                      onChanged: (v) => setState(() => v! ? _chosen.add(id) : _chosen.remove(id)),
                      title: Text(fill('{name}{firstName} {lastName}', s)),
                      subtitle: Text(fillLine('{rollNumber}{regNo} • Attendance {attendance} • Arrears {arrears}', s)),
                    );
                  },
                ),
      bottomNavigationBar: students == null || students.isEmpty
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: FilledButton(onPressed: _busy || _chosen.isEmpty ? null : _promote, child: Text('Promote ${_chosen.length}')),
              ),
            ),
    );
  }
}
