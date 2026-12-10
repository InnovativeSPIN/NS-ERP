/// Admin actions of the website that are not a plain table: promote all, audit reports
/// and backups.
library;

import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/form_page.dart';
import '../../core/resource.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

/// Loads one reply and rebuilds with it; every button reloads afterwards.
abstract class _Loaded<T extends StatefulWidget> extends State<T> {
  String get path;
  Json? data;
  String? error;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final d = Map<String, dynamic>.from(await Api.instance.data(path) as Map);
      if (mounted) {
        setState(() {
          data = d;
          error = null;
        });
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    }
  }

  Future<void> run(Future<dynamic> Function() job, String done, {String? ask}) async {
    if (ask != null && !await confirmDialog(context, ask)) return;
    if (!mounted) return;
    setState(() => busy = true);
    try {
      await job();
      if (mounted) showSnack(context, done);
      await load();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
    if (mounted) setState(() => busy = false);
  }

  Widget page(String title, List<Widget> Function(Json d) children) => Scaffold(
        appBar: AppBar(title: Text(title)),
        body: error != null
            ? EmptyState(icon: Icons.error_outline, title: error!)
            : data == null
                ? const Center(child: CircularProgressIndicator())
                : ListView(padding: const EdgeInsets.all(12), children: [if (busy) const LinearProgressIndicator(), ...children(data!)]),
      );
}

Widget _heading(String text) => Padding(
    padding: const EdgeInsets.fromLTRB(4, 14, 4, 4), child: Text(text, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)));

// ---------------- promote all ----------------

class PromoteAllPage extends StatefulWidget {
  const PromoteAllPage({super.key});
  @override
  State<PromoteAllPage> createState() => _PromoteAllState();
}

class _PromoteAllState extends _Loaded<PromoteAllPage> {
  @override
  String get path => '/promotions/all';
  final _off = <String>{};
  String _key(Json g) => '${g['departmentId']}|${g['batch']}|${g['semester']}';

  /// The server asks again (with its warnings) before undoing work done since.
  Future<void> _undoLast() async {
    try {
      final last = await Api.instance.data('/promotions/all/last') as Map?;
      if (!mounted) return;
      if (last == null) return showSnack(context, 'There is no promotion to undo');
      if (!await confirmDialog(context, 'Undo all ${last['groups']} group(s) of the last promotion?') || !mounted) return;
      try {
        await Api.instance.post('/promotions/all/undo', data: {'confirm': false});
      } on ApiException catch (e) {
        if (e.status != 409 || !mounted || !await confirmDialog(context, '${e.message}. Undo anyway?')) rethrow;
        await Api.instance.post('/promotions/all/undo', data: {'confirm': true});
      }
      if (!mounted) return;
      await run(() async {}, 'Promotion undone');
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) => page('Promote All', (d) {
        final groups = asRows(d['groups']);
        final chosen = groups.where((g) => !_off.contains(_key(g))).toList();
        return [
          if (groups.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Text('No group is ready to be promoted')),
          for (final g in groups)
            Card(
              child: CheckboxListTile(
                value: !_off.contains(_key(g)),
                onChanged: (v) => setState(() => v! ? _off.remove(_key(g)) : _off.add(_key(g))),
                title: Text('${g['department'] ?? g['departmentId']}  •  ${g['batch']}  •  Sem ${g['semester']}'),
                subtitle: Text('${g['students']} students  •  ${g['graduating'] == true ? 'graduating' : 'to semester ${g['toSemester']}'}'
                    '${(g['unpublishedMarks'] ?? 0) > 0 ? '\n${g['unpublishedMarks']} unpublished marks' : ''}'
                    '${(g['pendingLeaves'] ?? 0) > 0 ? '\n${g['pendingLeaves']} pending leaves' : ''}'),
              ),
            ),
          OutlinedButton(onPressed: busy ? null : _undoLast, child: const Text('Undo last promotion')),
          if (chosen.isNotEmpty)
            FilledButton(
              onPressed: busy
                  ? null
                  : () => run(() => Api.instance.post('/promotions/all', data: {'groups': chosen}), 'Promoted',
                      ask: 'Promote ${chosen.length} group(s)?'),
              child: Text('Promote ${chosen.length} group(s)'),
            ),
        ];
      });
}

// ---------------- audit reports ----------------

class AuditReportsPage extends StatefulWidget {
  const AuditReportsPage({super.key});
  @override
  State<AuditReportsPage> createState() => _AuditReportsState();
}

class _AuditReportsState extends _Loaded<AuditReportsPage> {
  static const _base = '/executive/audit/reports';
  @override
  String get path => _base;

  Future<void> _download(String name) async {
    try {
      final csv = await Api.instance.get('$_base/files/$name');
      if (mounted) await openText(context, name, '$csv');
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
  }

  Future<void> _preview(Json t) async {
    try {
      final d = await Api.instance.data('$_base/preview/${t['key']}') as Map;
      if (mounted) await openText(context, '${t['key']}.csv', toCsv(asRows(d['rows'])));
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
  }

  Future<void> _schedule(Json t) async {
    final saved = await FormPage.open(
      context,
      FormPage(
        title: 'Schedule ${t['name']}',
        initial: const {'frequency': 'weekly'},
        fields: const [
          Field('frequency', 'How often', kind: FieldKind.choice, options: ['daily', 'weekly', 'monthly'], required: true),
          Field('firstRun', 'First run on', kind: FieldKind.date, required: true),
        ],
        onSave: (v, _) => Api.instance.post('$_base/schedules', data: {'report': t['key'], ...v}),
      ),
    );
    if (saved) await load();
  }

  @override
  Widget build(BuildContext context) => page('Audit Reports', (d) => [
        _heading('Reports'),
        for (final t in asRows(d['templates']))
          Card(
            child: ListTile(
              title: Text('${t['name']}'),
              subtitle: Text('${t['about'] ?? ''}'),
              trailing: PopupMenuButton<String>(
                onSelected: (v) => switch (v) {
                  'view' => _preview(t),
                  'make' => run(() => Api.instance.post('$_base/generate', data: {'report': t['key']}), 'Report generated'),
                  _ => _schedule(t),
                },
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'view', child: Text('Preview')),
                  PopupMenuItem(value: 'make', child: Text('Generate')),
                  PopupMenuItem(value: 'when', child: Text('Schedule')),
                ],
              ),
            ),
          ),
        _heading('Scheduled'),
        for (final s in asRows(d['schedules']))
          Card(
            child: ListTile(
              title: Text('${s['name']}'),
              subtitle: Text('${s['frequency']}  •  next ${formatValue(s['nextRun'] ?? s['firstRun'])}'),
              trailing: Wrap(children: [
                IconButton(
                    tooltip: 'Run now',
                    icon: const Icon(Icons.play_arrow),
                    onPressed: () => run(() => Api.instance.post('$_base/schedules/${s['id']}/run'), 'Report generated')),
                IconButton(
                    tooltip: 'Delete schedule',
                    icon: const Icon(Icons.delete_outline, color: AppColors.danger),
                    onPressed: () => run(() => Api.instance.delete('$_base/schedules/${s['id']}'), 'Schedule deleted', ask: 'Delete this schedule?')),
              ]),
            ),
          ),
        _heading('Generated files'),
        for (final f in (d['files'] as List? ?? []))
          Card(
            child: ListTile(
              title: Text('${f is Map ? f['name'] : f}'),
              trailing: const Icon(Icons.download),
              onTap: () => _download('${f is Map ? f['name'] : f}'),
            ),
          ),
      ]);
}

// ---------------- backups ----------------

class BackupsPage extends StatefulWidget {
  const BackupsPage({super.key});
  @override
  State<BackupsPage> createState() => _BackupsState();
}

class _BackupsState extends _Loaded<BackupsPage> {
  static const _base = '/executive/backup-security';
  @override
  String get path => '$_base/status';

  /// Restoring replaces live data, so the word RESTORE has to be typed, as on the website.
  Future<void> _restore(Json b) async {
    final saved = await FormPage.open(
      context,
      FormPage(
        title: 'Restore ${b['name']}',
        fields: const [Field('confirm', 'This replaces live data. Type RESTORE to confirm', required: true)],
        onSave: (v, _) => Api.instance.post('$_base/restore/${b['id']}', data: v),
      ),
    );
    if (saved) {
      if (mounted) showSnack(context, 'Restored');
      await load();
    }
  }

  Future<void> _downloadBackup(Json b) async {
    try {
      final r = await Api.instance.dio
          .get<List<int>>('$_base/download/${b['id']}', options: Options(responseType: ResponseType.bytes));
      final saved = await FilePicker.saveFile(fileName: '${b['name']}', bytes: Uint8List.fromList(r.data!));
      if (saved != null && mounted) showSnack(context, 'Backup downloaded');
    } on DioException {
      if (mounted) showSnack(context, 'That backup could not be downloaded', error: true);
    }
  }

  Future<void> _settings(Json now) async {
    const flags = {
      'encryptionEnabled': 'Encryption',
      'offsiteStorageEnabled': 'Offsite storage',
      'twoFactorEnabled': 'Two factor',
      'firewallEnabled': 'Firewall',
      'malwareEnabled': 'Malware protection',
      'intrusionPreventionEnabled': 'Intrusion prevention',
    };
    final saved = await FormPage.open(
      context,
      FormPage(
        title: 'Backup settings',
        initial: {
          'retentionDays': '${now['retentionDays'] ?? 30}',
          for (final k in flags.keys) k: now[k] == false ? 'No' : 'Yes',
        },
        fields: [
          const Field('retentionDays', 'Backup retention (days)', required: true),
          for (final f in flags.entries) Field(f.key, f.value, kind: FieldKind.choice, options: const ['Yes', 'No'], required: true),
        ],
        onSave: (v, _) => Api.instance.put('$_base/settings', data: {
          'retentionDays': int.tryParse(v['retentionDays']!) ?? 30,
          for (final k in flags.keys) k: v[k] == 'Yes',
        }),
      ),
    );
    if (saved) await load();
  }

  @override
  Widget build(BuildContext context) => page('Backups', (d) => [
        FilledButton.icon(
          icon: const Icon(Icons.backup_outlined),
          label: const Text('Back up now'),
          onPressed: busy ? null : () => run(() => Api.instance.post('$_base/backup-now'), 'Backup made'),
        ),
        Wrap(spacing: 8, children: [
          for (final type in const ['Incremental', 'Log Backup'])
            OutlinedButton(
                onPressed: busy ? null : () => run(() => Api.instance.post('$_base/backup-now', data: {'type': type}), 'Backup made'),
                child: Text(type)),
          OutlinedButton.icon(
              icon: const Icon(Icons.settings_outlined, size: 18),
              label: const Text('Settings'),
              onPressed: () => _settings(Map<String, dynamic>.from(d['settings'] as Map? ?? {}))),
        ]),
        _heading('History'),
        for (final b in asRows(d['backupHistory']))
          Card(
            child: ListTile(
              title: Text('${b['name']}'),
              subtitle: Text('${b['type']}  •  ${b['size']}  •  ${b['status']}  •  ${formatValue(b['createdAt'])}'),
              trailing: Wrap(children: [
                IconButton(tooltip: 'Download', icon: const Icon(Icons.download_outlined), onPressed: () => _downloadBackup(b)),
                IconButton(tooltip: 'Restore', icon: const Icon(Icons.restore), onPressed: () => _restore(b)),
              ]),
            ),
          ),
      ]);
}

// ---------------- hour time limits ----------------

/// College Settings: when each hour starts, must be marked by, and HOD permission ends.
class HourLimitsPage extends StatefulWidget {
  const HourLimitsPage({super.key});
  @override
  State<HourLimitsPage> createState() => _HourLimitsState();
}

class _HourLimitsState extends _Loaded<HourLimitsPage> {
  @override
  String get path => '/college-settings';

  Future<void> _pick(Json row, String key) async {
    final parts = '${row[key]}'.split(':');
    final t = await showTimePicker(
        context: context,
        initialTime: TimeOfDay(hour: int.tryParse(parts.first) ?? 9, minute: int.tryParse(parts.last) ?? 0));
    if (t != null) {
      setState(() => row[key] = '${'${t.hour}'.padLeft(2, '0')}:${'${t.minute}'.padLeft(2, '0')}');
    }
  }

  @override
  Widget build(BuildContext context) => page('Time Limits', (d) {
        final timings = d['timings'] as Map;
        Widget cell(Json row, String key, String label) => Expanded(
              child: Column(children: [
                Text(label, style: const TextStyle(fontSize: 11, color: AppColors.muted)),
                TextButton(onPressed: () => _pick(row, key), child: Text('${row[key]}')),
              ]),
            );
        return [
          for (final g in const [('junior', 'First and second years'), ('senior', 'Third and fourth years')]) ...[
            _heading(g.$2),
            for (var i = 0; i < (timings[g.$1] as List).length; i++)
              Card(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                  child: Row(children: [
                    Text('Hour ${i + 1}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    cell((timings[g.$1] as List)[i] as Json, 'start', 'Starts'),
                    cell((timings[g.$1] as List)[i] as Json, 'deadline', 'Mark by'),
                    cell((timings[g.$1] as List)[i] as Json, 'cutoff', 'HOD until'),
                  ]),
                ),
              ),
          ],
          const SizedBox(height: 12),
          FilledButton(
            onPressed: busy ? null : () => run(() => Api.instance.put(path, data: {'timings': timings}), 'Saved'),
            child: const Text('Save time limits'),
          ),
        ];
      });
}
