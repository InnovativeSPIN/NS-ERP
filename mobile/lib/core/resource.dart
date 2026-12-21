/// One engine for the website's table pages: list, search, filter, details, add, edit,
/// delete, row actions, CSV export and CSV bulk upload. A screen is a [Res] description.
library;

import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import 'api.dart';
import 'form_page.dart';
import 'theme.dart';
import 'widgets.dart';

typedef Json = Map<String, dynamic>;

/// A form input. Give [options] for a fixed list, or [from] to load them from the server.
class In {
  final String key, label;
  final FieldKind kind;
  final bool required, multi, number;
  final List<String> options;
  final String? from, root;
  final String show, value;

  /// For a department list: the key of a "UG / PG" input that narrows it.
  final String? pgBy;
  const In(this.key, this.label,
      {this.pgBy,
      this.kind = FieldKind.text,
      this.required = false,
      this.number = false,
      this.multi = false,
      this.options = const [],
      this.from,
      this.root,
      this.show = '{name}',
      this.value = 'id'});
}

/// A button: on a row ([path] may use {id} and other row keys) or on the whole page.
class Act {
  final String label, path, method;
  final List<In> inputs;
  final Map<String, dynamic> body;
  final bool confirm;
  final bool Function(Json row)? when;

  /// The reply is a file to save (a Word or Excel document).
  final bool file;
  const Act(this.label, this.path,
      {this.method = 'PUT', this.inputs = const [], this.body = const {}, this.confirm = true, this.when, this.file = false});
}

class Res {
  final String title;
  final String path;

  /// Dot path to the rows inside the reply.
  final String root;

  /// Templates such as "{name}" or "{code}  •  {department.short_name}".
  final String line, sub;

  /// Row keys offered as filters.
  final List<String> filters;

  /// Inputs that must be chosen before loading; sent as query parameters.
  final List<In> params;
  final Map<String, dynamic> query;

  /// A "Show" choice the server applies: (query key, label -> value). The first is the default.
  final (String, Map<String, String>)? show;

  /// Details are fetched from here (with {id}) when the list row is not the whole record.
  final String? detail;

  final List<In> add, edit;
  final String? addPath, editPath, deletePath;
  final String editMethod, idKey;
  final List<Act> actions, top;

  /// Entity name of the website's bulk CSV upload (/bulk/:entity).
  final String? bulk;

  /// The website's ready-made CSV template, for uploads the server has none for: (file name, text).
  final (String, String)? sample;

  /// A bulk upload that reads the CSV in the app; returns what to tell the user.
  final Future<String> Function(String csv)? upload;

  /// Tapping a row opens this instead of the details page.
  final Widget Function(Json row)? open;

  const Res(this.title, this.path,
      {this.root = 'data',
      this.line = '{name}',
      this.sub = '',
      this.filters = const [],
      this.params = const [],
      this.query = const {},
      this.show,
      this.detail,
      this.add = const [],
      this.edit = const [],
      this.addPath,
      this.editPath,
      this.deletePath,
      this.editMethod = 'PUT',
      this.idKey = 'id',
      this.actions = const [],
      this.top = const [],
      this.bulk,
      this.sample,
      this.upload,
      this.open});
}

// ---------- helpers ----------

dynamic dig(dynamic v, String path) {
  for (final k in path.split('.')) {
    if (k.isEmpty) continue;
    v = v is Map ? v[k] : null;
  }
  return v;
}

List<Json> asRows(dynamic v) => [
      for (final e in (v is List ? v : const [])) e is Map ? Map<String, dynamic>.from(e) : <String, dynamic>{'value': e}
    ];

String fill(String template, Json row) => template.replaceAllMapped(RegExp(r'\{([A-Za-z0-9_.]+)\}'), (m) {
      final v = dig(row, m[1]!);
      return v == null ? '' : formatValue(v);
    });

/// "{a}  •  {b}" without dangling dots when a value is missing.
String fillLine(String template, Json row) =>
    template.split('•').map((p) => fill(p, row).trim()).where((p) => p.isNotEmpty).join('  •  ');

String humanize(String key) {
  final s = key
      .replaceAllMapped(RegExp(r'([a-z0-9])([A-Z])'), (m) => '${m[1]} ${m[2]}')
      .replaceAll(RegExp(r'[_.]+'), ' ')
      .trim();
  return s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);
}

final _isoTime = RegExp(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}');

String formatValue(dynamic v) {
  if (v == null) return '-';
  if (v is bool) return v ? 'Yes' : 'No';
  if (v is String && _isoTime.hasMatch(v)) {
    final d = DateTime.tryParse(v)?.toLocal();
    if (d != null) return '${d.toString().substring(0, 10)} ${d.toString().substring(11, 16)}';
  }
  if (v is List) return v.every((e) => e is! Map && e is! List) ? v.join(', ') : '${v.length} items';
  if (v is Map) return '${v['full_name'] ?? v['name'] ?? v['Name'] ?? v['short_name'] ?? v.values.where((x) => x is! Map).join(', ')}';
  return '$v';
}

/// Internal ids and secrets are noise (or worse) on a phone screen.
bool _hidden(String k) => k == 'id' || k.endsWith('_id') || k.endsWith('Id') && k.length > 2 || k.toLowerCase().contains('password');

Future<bool> confirmDialog(BuildContext context, String title) async =>
    await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(title: Text(title), actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Yes')),
      ]),
    ) ??
    false;

/// Temporary passwords come back only once, so they have to be shown.
Future<void> showPasswords(BuildContext context, dynamic reply) async {
  final found = <String>[];
  void walk(dynamic v) {
    if (v is Map) {
      for (final e in v.entries) {
        if (e.value is String && '${e.key}'.toLowerCase().contains('password') && '${e.key}' != 'password_hash') {
          found.add('${humanize('${e.key}')}: ${e.value}');
        } else {
          walk(e.value);
        }
      }
    } else if (v is List) {
      for (final e in v) {
        if (e is Map && e['password'] is String) {
          found.add('${e['email'] ?? e['name'] ?? e['faculty_college_code'] ?? e['studentId'] ?? ''}: ${e['password']}');
        } else {
          walk(e);
        }
      }
    }
  }

  walk(reply);
  if (found.isEmpty || !context.mounted) return;
  await showDialog<void>(
    context: context,
    builder: (c) => AlertDialog(
      title: const Text('Note this down'),
      content: SingleChildScrollView(child: SelectableText(found.join('\n'))),
      actions: [
        TextButton(
            onPressed: () => openText(context, 'new-account-passwords.csv',
                withCollegeHeader(['Account,Password', for (final l in found) l.split(': ').map((c) => '"${c.replaceAll('"', '""')}"').join(',')].join('\r\n'))),
            child: const Text('Save as CSV')),
        TextButton(onPressed: () => Navigator.pop(c), child: const Text('Done')),
      ],
    ),
  );
}

Future<dynamic> send(String method, String path, [Object? data]) => switch (method) {
      'POST' => Api.instance.post(path, data: data),
      'PATCH' => Api.instance.patch(path, data: data),
      'DELETE' => Api.instance.delete(path, data: data),
      'GET' => Api.instance.get(path),
      _ => Api.instance.put(path, data: data),
    };

/// The phone's "Save to" box, so a download ends up where the user can find it again.
Future<void> saveFileAs(BuildContext context, String name, Uint8List bytes) async {
  try {
    if (await FilePicker.saveFile(fileName: name, bytes: bytes) != null && context.mounted) showSnack(context, 'Saved $name');
  } catch (e) {
    if (context.mounted) showSnack(context, 'Could not save $name', error: true);
  }
}

/// The college letterhead as text, for CSV files (a CSV cannot hold the picture). Same lines as the website.
const collegeCsvHeader = '"Theni Melapettai Hindu Nadargal Uravinmurai"\r\n'
    '"NADAR SARASWATHI COLLEGE OF ENGINEERING & TECHNOLOGY"\r\n'
    '"Approved by AICTE, New Delhi | Affiliated to Anna University, Chennai"\r\n'
    '"Accredited by NAAC with ""A"" Grade | Recognized under Section 2(f) of the UGC Act, 1956"\r\n'
    '"An ISO 9001:2015 Certified Institution"\r\n'
    '"Vadapudupatti, Annanji (PO), Theni - 625 531"\r\n\r\n';

/// A report CSV with the college header on top (the byte-order mark stays first).
String withCollegeHeader(String csv) => csv.startsWith('\uFEFF') ? '\uFEFF$collegeCsvHeader${csv.substring(1)}' : '\uFEFF$collegeCsvHeader$csv';

/// The college letterhead picture for the top of a PDF.
Future<pw.Widget> collegePdfHeader() async {
  final image = pw.MemoryImage((await rootBundle.load('assets/college-header.jpg')).buffer.asUint8List());
  return pw.Padding(padding: const pw.EdgeInsets.only(bottom: 8), child: pw.Center(child: pw.Image(image, width: 440)));
}

Future<void> openText(BuildContext context, String name, String content) =>
    saveFileAs(context, name, utf8.encode(content));

/// Everything on a report screen as one CSV: its figures first, then one table per list.
String csvOfData(dynamic data) {
  final parts = <String>[];
  void walk(dynamic v, String title) {
    if (v is List) {
      if (v.isEmpty) return;
      final table = toCsv(asRows(v)).replaceFirst('\uFEFF', '');
      parts.add(title.isEmpty ? table : '"$title"\r\n$table');
    } else if (v is Map) {
      final figures = <Json>[
        for (final e in v.entries)
          if (e.value is! Map && e.value is! List && !_hidden('${e.key}')) {'item': humanize('${e.key}'), 'value': e.value}
      ];
      if (figures.isNotEmpty) walk(figures, title);
      for (final e in v.entries) {
        if (e.value is Map || e.value is List) walk(e.value, title.isEmpty ? humanize('${e.key}') : '$title - ${humanize('${e.key}')}');
      }
    }
  }

  walk(data, '');
  return parts.isEmpty ? '' : '\uFEFF${parts.join('\r\n\r\n')}';
}

/// The website's bulk upload for one kind of record (/bulk/:entity).
Future<void> bulkUpload(BuildContext context, String entity, [Future<String> Function(String csv)? own]) async {
  final picked = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: ['csv']);
  if (picked.isEmpty) return;
  try {
    final csv = utf8.decode(await picked.first.readAsBytes(), allowMalformed: true);
    if (own != null) {
      final said = await own(csv);
      if (context.mounted) await _tell(context, said);
      return;
    }
    final r = await Api.instance.post('/bulk/$entity', data: {'csv': csv});
    if (!context.mounted) return;
    await showPasswords(context, r);
    if (!context.mounted) return;
    final errors = [for (final e in (dig(r, 'errors') as List? ?? [])) e is Map ? 'Row ${e['row']}: ${e['error'] ?? e['message']}' : '$e'];
    final skipped = (dig(r, 'skipped') as List? ?? []).length;
    await _tell(context, [
      '${dig(r, 'created') ?? 0} added',
      if ((dig(r, 'updated') ?? 0) != 0) '${dig(r, 'updated')} updated',
      if (skipped > 0) '$skipped left as they were',
      if (errors.isNotEmpty) '${errors.length} not saved:\n${errors.join('\n')}',
    ].join('\n'));
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
  } on FormatException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
  }
}

Future<void> _tell(BuildContext context, String text) => showDialog<void>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Upload result'),
        content: SingleChildScrollView(child: SelectableText(text)),
        actions: [TextButton(onPressed: () => Navigator.pop(c), child: const Text('OK'))],
      ),
    );

Future<void> bulkTemplate(BuildContext context, String entity) async {
  try {
    final r = await Api.instance.dio.get<String>('/bulk/$entity/template', options: Options(responseType: ResponseType.plain));
    if (context.mounted) await openText(context, '$entity-template.csv', r.data ?? '');
  } on DioException {
    if (context.mounted) showSnack(context, 'Could not download the template', error: true);
  }
}

/// The website's "Template" and "Bulk upload" buttons, for screens that are not a [ResourcePage].
class BulkButtons extends StatelessWidget {
  final String entity;
  final VoidCallback? onDone;
  const BulkButtons(this.entity, {super.key, this.onDone});

  @override
  Widget build(BuildContext context) => Wrap(spacing: 8, children: [
        OutlinedButton.icon(
            icon: const Icon(Icons.download_outlined, size: 18), label: const Text('Template'), onPressed: () => bulkTemplate(context, entity)),
        OutlinedButton.icon(
            icon: const Icon(Icons.upload_file, size: 18),
            label: const Text('Bulk upload'),
            onPressed: () async {
              await bulkUpload(context, entity);
              onDone?.call();
            }),
      ]);
}


String toCsv(List<Json> rows) {
  final keys = <String>{for (final r in rows) ...r.keys.where((k) => !_hidden(k))}.toList();
  String cell(dynamic v) {
    var s = v == null ? '' : formatValue(v);
    // spreadsheet programs run cells that start like a formula
    if (RegExp(r'^[=+@\t\r]|^-(?![\d.])').hasMatch(s)) s = "'$s";
    return '"${s.replaceAll('"', '""')}"';
  }

  return '﻿${[keys.map(humanize).map(cell).join(','), for (final r in rows) keys.map((k) => cell(r[k])).join(',')].join('\r\n')}';
}

/// Opens a form built from [inputs] and sends what was typed. True when saved.
Future<bool> askAndSend(BuildContext context, String title, List<In> inputs, Future<dynamic> Function(Json body) submit,
    {Json initial = const {}}) async {
  // labels shown to the person -> values the server wants
  final choices = <String, Map<String, dynamic>>{};
  final pg = <String, Set<String>>{}; // the M.E. departments among an input's choices
  try {
    for (final i in inputs) {
      if (i.from != null) {
        // "{id}" in the address comes from the record being changed
        final body = await Api.instance.get(fill(i.from!, initial));
        final rows = asRows(dig(body, i.root ?? 'data'));
        choices[i.key] = {
          for (final r in rows) fill(i.show, r): i.value.isEmpty ? r['value'] : dig(r, i.value)
        };
        if (i.pgBy != null) {
          pg[i.key] = {for (final r in rows) if (r['parent_id'] != null) fill(i.show, r)};
        }
      } else if (i.options.isNotEmpty) {
        choices[i.key] = {for (final o in i.options) o: o == 'Yes' ? true : o == 'No' ? false : o};
      }
    }
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
    return false;
  }
  if (!context.mounted) return false;
  String initialText(In i) {
    var v = dig(initial, i.key);
    if (i.multi && v is List) v = v.isEmpty ? null : v.first;
    if (v == null) return '';
    final map = choices[i.key];
    if (map == null) return '$v';
    // an M.E. record is stored under its parent department, with the M.E. one as its branch
    if (i.pgBy != null) {
      final branch = map.entries.where((e) => pg[i.key]!.contains(e.key) && '${e.value}' == '${initial['branch_department_id']}').firstOrNull;
      if (branch != null) return branch.key;
    }
    return map.entries.where((e) => '${e.value}' == '$v').map((e) => e.key).firstOrNull ?? '';
  }

  return FormPage.open(
    context,
    FormPage(
      title: title,
      initial: {for (final i in inputs) i.key: initialText(i)},
      fields: [
        for (final i in inputs)
          Field(i.key, i.label,
              kind: choices.containsKey(i.key) ? FieldKind.choice : i.kind,
              options: choices[i.key]?.keys.toList() ?? const [],
              dependsOn: i.pgBy,
              allow: (other, o) => other.isEmpty || (other == 'PG') == pg[i.key]!.contains(o),
              required: i.required)
      ],
      onSave: (v, files) async {
        final body = <String, dynamic>{};
        for (final i in inputs) {
          if (i.kind == FieldKind.file) {
            final f = files[i.key];
            if (f != null) body[i.key] = await MultipartFile.fromFile(f.path!, filename: f.name);
            continue;
          }
          final text = v[i.key] ?? '';
          if (text.isEmpty) continue;
          dynamic value = choices[i.key] != null ? choices[i.key]![text] ?? text : text;
          // convert what will be sent, not what is on screen: a department shows its name but sends its id
          if (i.number && value is String) value = num.tryParse(value) ?? value;
          // "percentages.minimum" becomes {percentages: {minimum: ...}}
          final path = i.key.split('.');
          var at = body;
          for (final k in path.take(path.length - 1)) {
            at = at.putIfAbsent(k, () => <String, dynamic>{}) as Json;
          }
          at[path.last] = i.multi ? [value] : value;
        }
        await submit(body);
      },
    ),
  );
}

// ---------- list page ----------

class ResourcePage extends StatefulWidget {
  final Res res;

  /// Rows already in hand (a list found inside another reply).
  final List<Json>? rows;
  const ResourcePage(this.res, {super.key, this.rows});
  @override
  State<ResourcePage> createState() => _ResourceState();
}

class _ResourceState extends State<ResourcePage> {
  Res get res => widget.res;
  List<Json>? _rows;
  String? _error;
  String _search = '';
  final _picked = <String, String>{};
  late String? _shown = res.show?.$2.keys.first;
  final _params = <String, dynamic>{};

  @override
  void initState() {
    super.initState();
    if (widget.rows != null) {
      _rows = widget.rows;
    } else if (res.params.isEmpty) {
      _load();
    } else {
      WidgetsBinding.instance.addPostFrameCallback((_) => _choose());
    }
  }

  Future<void> _choose() async {
    await askAndSend(context, res.title, res.params, (b) async => _params.addAll(b), initial: _params);
    if (mounted && _params.isNotEmpty) await _load();
  }

  Future<void> _load() async {
    if (widget.rows != null || !mounted) return;
    setState(() => _error = null);
    try {
      final asked = _shown;
      final body = await Api.instance.get(res.path,
          query: {...res.query, ..._params, if (res.show != null) res.show!.$1: res.show!.$2[asked]});
      if (asked != _shown) return; // the choice changed while this was loading
      final found = dig(body, res.root);
      if (mounted) setState(() => _rows = asRows(found is Map ? found.values.toList() : found));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  void _say(String m, {bool error = false}) {
    if (mounted) showSnack(context, m, error: error);
  }

  Future<void> _run(Act a, Json row) async {
    final path = fill(a.path, row);
    dynamic reply;
    Future<void> go(Json body) async => reply = a.inputs.any((i) => i.kind == FieldKind.file)
        ? await Api.instance.dio.request<dynamic>(path, data: FormData.fromMap({...a.body, ...body}), options: Options(method: a.method)).then((r) => r.data)
        : await send(a.method, path, {...a.body, ...body});
    try {
      if (a.file) {
        final r = await Api.instance.dio.get<List<int>>(path, options: Options(responseType: ResponseType.bytes));
        final name = RegExp(r'filename="?([^";]+)').firstMatch(r.headers.value('content-disposition') ?? '')?[1];
        if (mounted) await saveFileAs(context, name ?? '${row['label'] ?? 'download'}.doc', Uint8List.fromList(r.data!));
        return;
      }
      if (a.inputs.isNotEmpty) {
        if (!await askAndSend(context, a.label, a.inputs, go, initial: row)) return;
      } else {
        if (a.confirm && !await confirmDialog(context, '${a.label}?')) return;
        await go({});
      }
      if (!mounted) return;
      if (a.method == 'GET' && reply is String) {
        await openText(context, '${a.label.replaceAll(' ', '-').toLowerCase()}.csv', reply); // a file, such as a template
        return;
      }
      if (a.method == 'GET') {
        await Navigator.of(context).push(MaterialPageRoute(builder: (_) => DataPage.value(a.label, dig(reply, 'data') ?? reply)));
        return;
      }
      await showPasswords(context, reply);
      _say('Done');
      await _load();
    } on ApiException catch (e) {
      _say(e.message, error: true);
    } on DioException catch (e) {
      var d = e.response?.data;
      // a file download gets its error as bytes
      if (d is List<int>) {
        try {
          d = jsonDecode(utf8.decode(d));
        } catch (_) {}
      }
      _say(d is Map ? '${d['error'] ?? d['message']}' : a.file ? 'Could not download the file' : 'Could not upload', error: true);
    }
  }

  Future<void> _add() async {
    dynamic reply;
    if (!await askAndSend(context, 'Add', res.add, (b) async => reply = await Api.instance.post(res.addPath ?? res.path, data: b))) return;
    if (mounted) await showPasswords(context, reply);
    await _load();
  }

  Future<void> _edit(Json row) async {
    final path = res.editPath != null ? fill(res.editPath!, row) : '${res.path}/${row[res.idKey]}';
    if (await askAndSend(context, 'Edit', res.edit, (b) => send(res.editMethod, path, b), initial: row)) await _load();
  }

  Future<void> _delete(Json row) async {
    if (!await confirmDialog(context, 'Delete ${fill(res.line, row)}?')) return;
    try {
      await Api.instance.delete(fill(res.deletePath!, row));
      _say('Deleted');
      await _load();
    } on ApiException catch (e) {
      _say(e.message, error: true);
    }
  }

  static bool _isFileAct(Act a) => RegExp('upload|template|download', caseSensitive: false).hasMatch(a.label);

  Widget _fileButton(IconData icon, String label, VoidCallback onPressed) =>
      OutlinedButton.icon(icon: Icon(icon, size: 18), label: Text(label), onPressed: onPressed);

  /// Upload and template buttons, as on the website's page.
  List<Widget> _fileButtons() => [
        for (final a in res.top.where(_isFileAct))
          _fileButton(a.label.toLowerCase().contains('upload') ? Icons.upload_file : Icons.download_outlined, a.label, () => _run(a, const {})),
        if (res.bulk != null) ...[
          _fileButton(Icons.download_outlined, 'Template', () => bulkTemplate(context, res.bulk!)),
          _fileButton(Icons.upload_file, 'Bulk upload', () async {
            await bulkUpload(context, res.bulk!);
            await _load();
          }),
        ],
        if (res.sample != null) _fileButton(Icons.download_outlined, 'Template', () => openText(context, res.sample!.$1, res.sample!.$2)),
        if (res.upload != null)
          _fileButton(Icons.upload_file, 'Bulk upload', () async {
            await bulkUpload(context, '', res.upload);
            await _load();
          }),
      ];


  void _openRow(Json row) {
    final page = res.open != null
        ? res.open!(row)
        : _RecordPage(
            title: fill(res.line, row),
            row: row,
            detail: res.detail == null ? null : fill(res.detail!, row),
            actions: [
              if (res.edit.isNotEmpty) ('Edit', () => _edit(row)),
              for (final a in res.actions)
                if (a.when?.call(row) ?? true) (a.label, () => _run(a, row)),
              if (res.deletePath != null) ('Delete', () => _delete(row)),
            ],
          );
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => page)).then((_) => _load());
  }

  @override
  Widget build(BuildContext context) {
    final rows = _rows;
    var shown = rows ?? <Json>[];
    for (final e in _picked.entries) {
      shown = shown.where((r) => formatValue(dig(r, e.key)) == e.value).toList();
    }
    if (_search.isNotEmpty) {
      final q = _search.toLowerCase();
      shown = shown.where((r) => jsonEncode(r).toLowerCase().contains(q)).toList();
    }
    return Scaffold(
      appBar: AppBar(title: Text(res.title), actions: [
        if (res.params.isNotEmpty) IconButton(tooltip: 'Change selection', icon: const Icon(Icons.tune), onPressed: _choose),
        PopupMenuButton<String>(
          onSelected: (v) {
            if (v == 'export') openText(context, '${res.title.replaceAll(' ', '-').toLowerCase()}.csv', withCollegeHeader(toCsv(shown)));
            if (v == 'pdf') openPdf(context, res.title, shown);
            final i = int.tryParse(v);
            if (i != null) _run(res.top[i], const {});
          },
          itemBuilder: (_) => [
            for (var i = 0; i < res.top.length; i++)
              if (!_isFileAct(res.top[i])) PopupMenuItem(value: '$i', child: Text(res.top[i].label)),
            if (shown.isNotEmpty) const PopupMenuItem(value: 'export', child: Text('Export CSV')),
            if (shown.isNotEmpty) const PopupMenuItem(value: 'pdf', child: Text('Download PDF')),
          ],
        ),
      ]),
      floatingActionButton: res.add.isEmpty ? null : FloatingActionButton.extended(icon: const Icon(Icons.add), label: const Text('Add'), onPressed: _add),
      body: _error != null
          ? Center(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)),
                OutlinedButton(onPressed: _load, child: const Text('Try again')),
              ]),
            )
          : rows == null
              ? res.params.isNotEmpty && _params.isEmpty
                  ? Center(child: FilledButton(onPressed: _choose, child: const Text('Choose what to show')))
                  : const Center(child: CircularProgressIndicator())
              : Column(children: [
                  if (_fileButtons().isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                      child: Wrap(spacing: 8, children: _fileButtons()),
                    ),
                  if (res.show != null)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                      child: Align(
                        alignment: Alignment.centerLeft,
                        child: PopupMenuButton<String>(
                          onSelected: (v) {
                            setState(() {
                              _shown = v;
                              _rows = null;
                              _picked.clear();
                              _search = '';
                            });
                            _load();
                          },
                          itemBuilder: (_) => [for (final k in res.show!.$2.keys) PopupMenuItem(value: k, child: Text(k))],
                          child: Chip(label: Text('Show: $_shown'), avatar: const Icon(Icons.arrow_drop_down, size: 18)),
                        ),
                      ),
                    ),
                  if (rows.length > 6)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                      child: TextField(
                        decoration: const InputDecoration(hintText: 'Search', prefixIcon: Icon(Icons.search), isDense: true),
                        onChanged: (v) => setState(() => _search = v),
                      ),
                    ),
                  if (res.filters.isNotEmpty && rows.isNotEmpty)
                    SizedBox(
                      height: 48,
                      child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
                        for (final f in res.filters)
                          Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: PopupMenuButton<String>(
                              onSelected: (v) => setState(() => v.isEmpty ? _picked.remove(f) : _picked[f] = v),
                              itemBuilder: (_) => [
                                const PopupMenuItem(value: '', child: Text('All')),
                                for (final v in ({for (final r in rows) formatValue(dig(r, f))}..remove('-')).toList()..sort())
                                  PopupMenuItem(value: v, child: Text(v)),
                              ],
                              child: Chip(label: Text(_picked[f] ?? humanize(f == 'subject.programme' ? 'programme' : f.split('.').first)), avatar: const Icon(Icons.arrow_drop_down, size: 18)),
                            ),
                          ),
                      ]),
                    ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                    child: Align(alignment: Alignment.centerLeft, child: Text(shown.length == 1 ? '1 record' : '${shown.length} records', style: const TextStyle(color: AppColors.muted, fontSize: 12))),
                  ),
                  Expanded(
                    child: RefreshIndicator(
                      onRefresh: _load,
                      child: shown.isEmpty
                          ? ListView(children: const [SizedBox(height: 320, child: EmptyState(icon: Icons.inbox_outlined, title: 'Nothing here'))])
                          : ListView.builder(
                              padding: const EdgeInsets.fromLTRB(12, 0, 12, 88),
                              itemCount: shown.length,
                              itemBuilder: (_, i) {
                                final row = shown[i];
                                final sub = res.sub.isEmpty ? '' : fillLine(res.sub, row);
                                return Card(
                                  child: ListTile(
                                    title: Text(fillLine(res.line, row), style: const TextStyle(fontWeight: FontWeight.w700)),
                                    subtitle: sub.isEmpty ? null : Text(sub),
                                    trailing: const Icon(Icons.chevron_right, color: AppColors.muted),
                                    onTap: () => _openRow(row),
                                  ),
                                );
                              },
                            ),
                    ),
                  ),
                ]),
    );
  }
}

/// One record with its buttons.
class _RecordPage extends StatelessWidget {
  final String title;
  final Json row;
  final String? detail;
  final List<(String, Future<void> Function())> actions;
  const _RecordPage({required this.title, required this.row, required this.detail, required this.actions});

  Widget _buttons(BuildContext context) => Wrap(spacing: 8, runSpacing: 8, children: [
        for (final a in actions)
          OutlinedButton(
            onPressed: () async {
              await a.$2();
              if (context.mounted) Navigator.of(context).maybePop();
            },
            child: Text(a.$1),
          ),
      ]);

  @override
  Widget build(BuildContext context) => detail != null
      ? DataPage(title, detail!, footer: _buttons(context))
      : DataPage.value(title, row, footer: _buttons(context));
}

// ---------- any reply, readable ----------

/// Shows a server reply of any shape: numbers and text as rows, objects as cards,
/// lists as searchable pages. Used for details, reports and dashboards.
class DataPage extends StatefulWidget {
  final String title;
  final String? path;
  final String root;
  final dynamic value;
  final List<In> params;
  final Widget? footer;
  final List<Act> top;
  const DataPage(this.title, String this.path, {super.key, this.root = 'data', this.params = const [], this.footer, this.top = const []}) : value = null;
  const DataPage.value(this.title, this.value, {super.key, this.footer})
      : path = null,
        root = '',
        params = const [],
        top = const [];
  @override
  State<DataPage> createState() => _DataState();
}

class _DataState extends State<DataPage> {
  dynamic _data;
  String? _error;
  bool _loading = false;
  final _params = <String, dynamic>{};

  @override
  void initState() {
    super.initState();
    _data = widget.value;
    if (widget.path != null && widget.params.isEmpty) _load();
    if (widget.params.isNotEmpty) WidgetsBinding.instance.addPostFrameCallback((_) => _choose());
  }

  Future<void> _choose() async {
    await askAndSend(context, widget.title, widget.params, (b) async => _params.addAll(b), initial: _params);
    if (mounted && _params.isNotEmpty) await _load();
  }

  Future<void> _load() async {
    if (widget.path == null || !mounted) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final body = await Api.instance.get(widget.path!, query: _params.isEmpty ? null : _params);
      if (mounted) setState(() => _data = dig(body, widget.root) ?? body);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _run(Act a) async {
    Future<dynamic> go(Json b) => send(a.method, a.path, {...a.body, ...b});
    try {
      if (a.inputs.isNotEmpty) {
        final now = _data is Map ? Map<String, dynamic>.from(_data as Map) : <String, dynamic>{};
        if (!await askAndSend(context, a.label, a.inputs, go, initial: now)) return;
      } else {
        if (a.confirm && !await confirmDialog(context, '${a.label}?')) return;
        await go({});
      }
      if (mounted) showSnack(context, 'Done');
      await _load();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
  }

  void _push(String title, dynamic value) {
    final list = value is List ? asRows(value) : null;
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => list == null ? DataPage.value(title, value) : ResourcePage(_listOf(title, list), rows: list),
    ));
  }

  /// Picks the fields that name a row, since the shape is not known in advance.
  static Res _listOf(String title, List<Json> rows) {
    final keys = rows.isEmpty ? <String>[] : rows.first.keys.where((k) => !_hidden(k) && rows.first[k] is! List).toList();
    const names = ['name', 'Name', 'title', 'subjectName', 'subject_name', 'className', 'department', 'student', 'user_name', 'label', 'date', 'action'];
    final main = names.firstWhere(keys.contains, orElse: () => keys.isEmpty ? 'value' : keys.first);
    final rest = keys.where((k) => k != main).take(3).map((k) => '{$k}').join(' • ');
    return Res(title, '', line: '{$main}', sub: rest);
  }

  List<Widget> _entries(Json map, int depth) {
    final scalars = <Widget>[], blocks = <Widget>[];
    for (final e in map.entries) {
      if (_hidden(e.key)) continue;
      final v = e.value, label = humanize(e.key);
      if (v is List && v.any((x) => x is Map)) {
        blocks.add(Card(
          child: ListTile(
            title: Text(label, style: const TextStyle(fontWeight: FontWeight.w700)),
            trailing: Text('${v.length}  ›'),
            onTap: () => _push(label, v),
          ),
        ));
      } else if (v is Map) {
        final m = Map<String, dynamic>.from(v);
        if (depth < 1 && m.length <= 24) {
          blocks.add(SectionCard(title: label, child: Column(children: _entries(m, depth + 1))));
        } else {
          blocks.add(Card(child: ListTile(title: Text(label), trailing: const Icon(Icons.chevron_right), onTap: () => _push(label, m))));
        }
      } else {
        final text = formatValue(v);
        if (text == '-' || text.isEmpty) continue;
        scalars.add(Padding(
          padding: const EdgeInsets.symmetric(vertical: 5),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(flex: 2, child: Text(label, style: const TextStyle(color: AppColors.muted))),
            const SizedBox(width: 10),
            Expanded(flex: 3, child: SelectableText(text, style: const TextStyle(fontWeight: FontWeight.w600))),
          ]),
        ));
      }
    }
    return [
      if (scalars.isNotEmpty && depth == 0) Card(child: Padding(padding: const EdgeInsets.all(14), child: Column(children: scalars))) else ...scalars,
      ...blocks,
    ];
  }

  @override
  Widget build(BuildContext context) {
    final d = _data;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title), actions: [
        if (widget.params.isNotEmpty) IconButton(tooltip: 'Change selection', icon: const Icon(Icons.tune), onPressed: _choose),
        if (d is Map || (d is List && d.isNotEmpty))
          IconButton(tooltip: 'Download PDF', icon: const Icon(Icons.picture_as_pdf_outlined), onPressed: () => openPdf(context, widget.title, d)),
        if (d is Map || (d is List && d.isNotEmpty))
          IconButton(
              tooltip: 'Download CSV',
              icon: const Icon(Icons.table_view_outlined),
              onPressed: () => openText(context, '${widget.title.replaceAll(RegExp(r'[^A-Za-z0-9]+'), '-').toLowerCase()}.csv', withCollegeHeader(csvOfData(d)))),
        if (widget.top.isNotEmpty)
          PopupMenuButton<int>(
            onSelected: (i) => _run(widget.top[i]),
            itemBuilder: (_) => [for (var i = 0; i < widget.top.length; i++) PopupMenuItem(value: i, child: Text(widget.top[i].label))],
          ),
      ]),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)),
                    OutlinedButton(onPressed: _load, child: const Text('Try again')),
                  ]),
                )
              : d == null
                  ? Center(child: widget.params.isEmpty ? const Text('Nothing here') : FilledButton(onPressed: _choose, child: const Text('Choose what to show')))
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView(padding: const EdgeInsets.all(12), children: [
                        if (d is Map) ..._entries(Map<String, dynamic>.from(d), 0),
                        if (d is List) Card(child: ListTile(title: Text(widget.title), trailing: Text('${d.length}  ›'), onTap: () => _push(widget.title, d))),
                        if (widget.footer != null) Padding(padding: const EdgeInsets.only(top: 12), child: widget.footer),
                      ]),
                    ),
    );
  }
}

// ---------- menus ----------

typedef Entry = (IconData, String, Widget Function());

/// A grouped menu of screens: one per website sidebar.
class MenuList extends StatelessWidget {
  final List<(String, List<Entry>)> groups;
  const MenuList(this.groups, {super.key});

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final g in groups) ...[
          if (g.$1.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(4, 12, 4, 6), child: Text(g.$1, style: const TextStyle(fontWeight: FontWeight.w800))),
          BoxGrid([
            for (final e in g.$2)
              (e.$1, e.$2, 0, () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => e.$3()))),
          ]),
        ],
      ]);
}

/// Menu entries as tappable boxes, three to a row: icon, label, unread count, action.
class BoxGrid extends StatelessWidget {
  final List<(IconData, String, int, VoidCallback)> items;
  const BoxGrid(this.items, {super.key});

  @override
  Widget build(BuildContext context) => GridView(
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        padding: EdgeInsets.zero,
        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: 3,
          crossAxisSpacing: 8,
          mainAxisSpacing: 8,
          // room for an icon and three lines, growing with the phone's text size
          mainAxisExtent: 56 + MediaQuery.textScalerOf(context).scale(52),
        ),
        children: [
          for (final (icon, label, badge, onTap) in items)
            Card(
              margin: EdgeInsets.zero,
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: onTap,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Badge(isLabelVisible: badge > 0, label: Text('$badge'), child: Icon(icon, size: 28, color: AppColors.maroon)),
                    const SizedBox(height: 8),
                    Flexible(
                      child: Text(label,
                          textAlign: TextAlign.center,
                          maxLines: 3,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12.5, height: 1.2, fontWeight: FontWeight.w600)),
                    ),
                  ]),
                ),
              ),
            ),
        ],
      );
}

/// Any reply as printable sections: single values as an item/value table, each list as its own table.
List<(String, List<String>, List<List<String>>)> pdfSections(dynamic data, [String title = '']) {
  if (data is List) {
    final rows = asRows(data);
    if (rows.isEmpty) return [];
    final keys = <String>{for (final r in rows) ...r.keys.where((k) => !_hidden(k))}.toList();
    return [(title, keys.map(humanize).toList(), [for (final r in rows) [for (final k in keys) formatValue(r[k])]])];
  }
  if (data is! Map) return [];
  final values = <List<String>>[];
  final more = <(String, List<String>, List<List<String>>)>[];
  for (final e in data.entries) {
    final k = '${e.key}';
    if (_hidden(k)) continue;
    final v = e.value;
    if (v is Map || (v is List && v.any((x) => x is Map))) {
      more.addAll(pdfSections(v, humanize(k)));
    } else {
      values.add([humanize(k), formatValue(v)]);
    }
  }
  return [if (values.isNotEmpty) (title, const ['Item', 'Value'], values), ...more];
}

/// The built-in PDF font only has Latin-1 letters.
String _latin(String s) => s.replaceAll('•', '-').replaceAll(RegExp(r'[–—]'), '-').replaceAll(RegExp(r'[^\x00-\xFF]'), '?');

Future<Uint8List> buildPdf(String title, dynamic data) async {
  final sections = pdfSections(data);
  final header = await collegePdfHeader();
  final doc = pw.Document();
  doc.addPage(pw.MultiPage(
    // wide tables need the page turned sideways
    pageFormat: sections.any((s) => s.$2.length > 5) ? PdfPageFormat.a4.landscape : PdfPageFormat.a4,
    maxPages: 200,
    build: (_) => [
      header,
      pw.Header(level: 0, text: _latin(title)),
      for (final s in sections) ...[
        if (s.$1.isNotEmpty) pw.Header(level: 1, text: _latin(s.$1)),
        pw.TableHelper.fromTextArray(
          headers: s.$2.map(_latin).toList(),
          data: [for (final r in s.$3) r.map(_latin).toList()],
          cellStyle: const pw.TextStyle(fontSize: 8),
          headerStyle: pw.TextStyle(fontSize: 8, fontWeight: pw.FontWeight.bold),
        ),
        pw.SizedBox(height: 12),
      ],
    ],
  ));
  return doc.save();
}

/// The website's PDF downloads: make the file and open it.
Future<void> openPdf(BuildContext context, String title, dynamic data) async {
  try {
    final name = '${title.replaceAll(RegExp(r'[^A-Za-z0-9]+'), '-').toLowerCase()}.pdf';
    final bytes = await buildPdf(title, data);
    if (context.mounted) await saveFileAs(context, name, bytes);
  } catch (e) {
    if (context.mounted) showSnack(context, 'Could not make the PDF', error: true);
  }
}
