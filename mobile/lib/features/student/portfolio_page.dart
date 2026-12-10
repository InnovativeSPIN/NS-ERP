import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/files.dart';
import '../../core/form_page.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

String _d(dynamic v) {
  final d = DateTime.tryParse('$v');
  return d == null ? '' : DateFormat('d MMM yyyy').format(d.toLocal());
}

const _levels = ['college', 'district', 'state', 'national', 'international'];
const _doc = 'Certificate / document (PDF or image)';

class _Kind {
  final String tab, path, titleKey, dateKey, docKey;
  final List<String> lines, lists;
  final List<Field> fields;
  final FutureProvider<List<Map<String, dynamic>>> provider;
  const _Kind(this.tab, this.path, this.provider,
      {required this.titleKey,
      required this.lines,
      required this.dateKey,
      required this.fields,
      this.docKey = 'documentUrl',
      this.lists = const []});
}

// Field names and choices are the ones the web forms send.
final _kinds = <_Kind>[
  _Kind('Projects', '/student/projects', projectsProvider,
      titleKey: 'title',
      lines: ['description', 'techStack'],
      lists: ['techStack'],
      dateKey: 'startDate',
      fields: const [
        Field('title', 'Title', required: true),
        Field('description', 'Description', kind: FieldKind.multiline),
        Field('techStack', 'Technologies (comma separated)'),
        Field('repoUrl', 'Repository link'),
        Field('demoUrl', 'Demo link'),
        Field('status', 'Status',
            kind: FieldKind.choice, options: ['planned', 'in-progress', 'completed', 'paused'], required: true),
        Field('startDate', 'Start date', kind: FieldKind.date, required: true),
        Field('endDate', 'End date', kind: FieldKind.date),
        Field('documentUrl', _doc, kind: FieldKind.file),
      ]),
  _Kind('Certifications', '/student/certifications', certificationsProvider,
      titleKey: 'name',
      lines: ['issuer', 'credentialId'],
      lists: ['skills'],
      dateKey: 'issueDate',
      fields: const [
        Field('name', 'Certificate name', required: true),
        Field('issuer', 'Issued by', required: true),
        Field('issueDate', 'Issue date', kind: FieldKind.date, required: true),
        Field('expiryDate', 'Expiry date', kind: FieldKind.date),
        Field('credentialId', 'Credential ID'),
        Field('credentialUrl', 'Credential link'),
        Field('skills', 'Skills (comma separated)'),
        Field('documentUrl', _doc, kind: FieldKind.file),
      ]),
  _Kind('Sports', '/student/extracurricular/sports', sportsProvider,
      titleKey: 'name',
      lines: ['category', 'achievements'],
      dateKey: 'joinedDate',
      fields: const [
        Field('name', 'Sport', required: true),
        Field('category', 'Category',
            kind: FieldKind.choice,
            options: ['Team Sports', 'Individual Sports', 'Aquatics', 'Combat Sports', 'Other'],
            required: true),
        Field('joinedDate', 'Joined on', kind: FieldKind.date, required: true),
        Field('achievements', 'Achievements'),
        Field('status', 'Status', kind: FieldKind.choice, options: ['active', 'inactive'], required: true),
        Field('documentUrl', _doc, kind: FieldKind.file),
      ]),
  _Kind('Events', '/student/extracurricular/events', eventsProvider,
      titleKey: 'eventName',
      lines: ['organizer', 'achievement'],
      dateKey: 'eventDate',
      docKey: 'certificateUrl',
      fields: const [
        Field('eventName', 'Event name', required: true),
        Field('eventDate', 'Date', kind: FieldKind.date, required: true),
        Field('eventType', 'Type',
            kind: FieldKind.choice,
            options: ['cultural', 'technical', 'sports', 'social', 'workshop', 'seminar', 'other'],
            required: true),
        Field('organizer', 'Organiser'),
        Field('role', 'Your role',
            kind: FieldKind.choice,
            options: ['participant', 'organizer', 'volunteer', 'speaker', 'judge', 'other'],
            required: true),
        Field('level', 'Level', kind: FieldKind.choice, options: _levels, required: true),
        Field('achievement', 'Achievement'),
        Field('certificateUrl', _doc, kind: FieldKind.file),
      ]),
];

/// A JSON list column arrives as a list or as its JSON text.
String _joined(dynamic v) {
  if (v is String && v.startsWith('[')) {
    try {
      v = jsonDecode(v);
    } catch (_) {}
  }
  return v is List ? v.join(', ') : '${v ?? ''}';
}

Future<void> _edit(BuildContext context, WidgetRef ref, _Kind k, [Map<String, dynamic>? row]) async {
  final saved = await FormPage.open(
    context,
    FormPage(
      title: row == null ? 'Add to ${k.tab}' : 'Edit',
      fields: k.fields,
      initial: {...?row, for (final l in k.lists) l: _joined(row?[l])},
      onSave: (values, files) async {
        final form = FormData.fromMap({
          for (final e in values.entries)
            if (e.value.isNotEmpty)
              e.key: k.lists.contains(e.key)
                  ? jsonEncode(e.value.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toList())
                  : e.value,
          for (final f in files.entries)
            f.key: await MultipartFile.fromFile(f.value.path!, filename: f.value.name),
        });
        row == null
            ? await Api.instance.postForm(k.path, form)
            : await Api.instance.put('${k.path}/${row['id']}', data: form);
      },
    ),
  );
  if (!saved) return;
  ref.invalidate(k.provider);
  if (context.mounted) showSnack(context, 'Sent for class incharge approval');
}

Future<void> _delete(BuildContext context, WidgetRef ref, _Kind k, Map<String, dynamic> row) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text('Delete "${row[k.titleKey] ?? 'this entry'}"?'),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Delete')),
      ],
    ),
  );
  if (ok != true) return;
  try {
    await Api.instance.delete('${k.path}/${row['id']}');
    ref.invalidate(k.provider);
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
  }
}

/// Projects, certifications, sports and events.
class PortfolioPage extends StatelessWidget {
  const PortfolioPage({super.key});

  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: _kinds.length,
        child: Scaffold(
          appBar: AppBar(
            title: const Text('Portfolio'),
            bottom: TabBar(
              isScrollable: true,
              tabAlignment: TabAlignment.start,
              labelColor: AppColors.maroon,
              indicatorColor: AppColors.maroon,
              tabs: [for (final k in _kinds) Tab(text: k.tab)],
            ),
          ),
          floatingActionButton: Builder(
            builder: (context) => Consumer(
              builder: (context, ref, _) => FloatingActionButton.extended(
                onPressed: () => _edit(context, ref, _kinds[DefaultTabController.of(context).index]),
                icon: const Icon(Icons.add),
                label: const Text('Add'),
              ),
            ),
          ),
          body: TabBarView(children: [for (final k in _kinds) _ItemList(k)]),
        ),
      );
}

class _ItemList extends ConsumerWidget {
  final _Kind kind;
  const _ItemList(this.kind);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = kind.provider;
    return AsyncBody(
      value: ref.watch(provider),
      onRefresh: () => ref.reload(provider),
      builder: (rows) {
        if (rows.isEmpty) {
          return const EmptyState(icon: Icons.folder_open_outlined, title: 'Nothing here yet');
        }
        return ListView.separated(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
          itemCount: rows.length,
          separatorBuilder: (_, __) => const SizedBox(height: 12),
          itemBuilder: (_, i) {
            final r = rows[i];
            final doc = r[kind.docKey]?.toString();
            return SectionCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(
                      child: Text('${r[kind.titleKey] ?? 'Untitled'}',
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15))),
                  StatusChip('${r['approvalStatus'] ?? 'pending'}'),
                ]),
                for (final k in kind.lines)
                  if (_joined(r[k]).isNotEmpty)
                    Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text(_joined(r[k]),
                            style: const TextStyle(color: AppColors.muted, fontSize: 13))),
                if (_d(r[kind.dateKey]).isNotEmpty)
                  Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(_d(r[kind.dateKey]),
                          style: const TextStyle(color: AppColors.muted, fontSize: 12))),
                if ('${r['approvalRemarks'] ?? ''}'.isNotEmpty)
                  Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text('Remark: ${r['approvalRemarks']}',
                          style: const TextStyle(fontSize: 12))),
                if (doc != null && doc.isNotEmpty)
                  TextButton.icon(
                    onPressed: () async {
                      try {
                        await openProtectedFile(doc);
                      } on ApiException catch (e) {
                        if (context.mounted) showSnack(context, e.message, error: true);
                      } catch (_) {
                        if (context.mounted) showSnack(context, 'Could not open the document', error: true);
                      }
                    },
                    icon: const Icon(Icons.open_in_new, size: 16),
                    label: const Text('View document'),
                  ),
                Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                  TextButton(onPressed: () => _edit(context, ref, kind, r), child: const Text('Edit')),
                  TextButton(onPressed: () => _delete(context, ref, kind, r), child: const Text('Delete')),
                ]),
              ]),
            );
          },
        );
      },
    );
  }
}
