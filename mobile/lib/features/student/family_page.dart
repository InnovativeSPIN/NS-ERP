/// Parents, guardians, siblings, references and family photo (the website's "Family Info", "Reference" and "Photos" tabs).
library;

import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/files.dart';
import '../../core/resource.dart';
import '../../core/widgets.dart';

const _fields = [
  In('name', 'Name', required: true),
  In('relation', 'Relation', required: true),
  In('phone', 'Phone'),
  In('occupation', 'Occupation'),
  In('address', 'Address'),
];

const _guardianFields = [
  In('name', 'Name', required: true),
  In('relation', 'Relation'),
  In('phone', 'Phone'),
  In('address', 'Address'),
];

const _parentFields = [
  In('name', 'Full name', required: true),
  In('occupation', 'Occupation'),
  In('phone', 'Phone'),
  In('qualification', 'Qualification'),
  In('annualIncome', 'Annual income'),
  In('email', 'Email address'),
];

const _siblingFields = [
  In('name', 'Name', required: true),
  In('age', 'Age', number: true),
  In('education', 'Education'),
  In('phone', 'Phone number'),
];

/// parentInfo (and each parent in it) arrives as a map or, on older rows, as JSON text.
Json parentInfoOf(dynamic v) {
  if (v is String && v.startsWith('{')) {
    try {
      v = jsonDecode(v);
    } catch (_) {}
  }
  final out = v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};
  // older records hold one "guardian" instead of the list
  if (out['guardians'] == null && out['guardian'] is Map) out['guardians'] = [out['guardian']];
  // rows the website saved with nothing typed in them are not people
  for (final k in ['guardians', 'siblings']) {
    if (out[k] is List) {
      out[k] = [for (final e in out[k] as List) if (e is! Map || e.values.any((v) => '${v ?? ''}'.trim().isNotEmpty)) e];
    }
  }
  return out;
}

class FamilyPage extends StatefulWidget {
  const FamilyPage({super.key});
  @override
  State<FamilyPage> createState() => _FamilyState();
}

class _FamilyState extends State<FamilyPage> {
  List<Json>? _refs;
  String? _familyPhoto, _error;
  Json _parentInfo = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final bio = dig(await Api.instance.get('/students/me/profile'), 'data.bio');
      final parents = dig(bio, 'parentInfo');
      var refs = dig(bio, 'references');
      // older rows come back as a JSON string
      if (refs is String) refs = refs.isEmpty ? [] : jsonDecode(refs);
      if (!mounted) return;
      setState(() {
        _refs = asRows(refs);
        _parentInfo = parentInfoOf(parents);
        _familyPhoto = dig(bio, 'familyPhoto') as String?;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    }
  }

  Future<void> _save(List<Json> refs) async {
    try {
      await Api.instance.put('/students/me/profile', data: {'references': refs});
      await _load();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
  }

  Future<void> _edit([int? i]) async {
    final old = i == null ? <String, dynamic>{} : _refs![i];
    Json? typed;
    if (!await askAndSend(context, 'Reference', _fields, (b) async => typed = b, initial: old)) return;
    final entry = {'photo': old['photo'] ?? '', ...?typed};
    await _save([for (var k = 0; k < _refs!.length; k++) k == i ? entry : _refs![k], if (i == null) entry]);
  }

  Future<void> _saveParentInfo(Json changed) async {
    try {
      await Api.instance.put('/students/me/profile', data: {
        'parentInfo': {..._parentInfo, ...changed}
      });
      await _load();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
  }

  Future<void> _saveGuardians(List<Json> guardians) => _saveParentInfo({'guardians': guardians});

  Future<void> _editParent(String who, String title) async {
    final old = parentInfoOf(_parentInfo[who]);
    Json? typed;
    if (!await askAndSend(context, title, _parentFields, (b) async => typed = b, initial: old)) return;
    await _saveParentInfo({who: {...old, for (final f in _parentFields) f.key: typed?[f.key] ?? ''}});
  }

  Future<void> _editSibling([int? i]) async {
    final all = asRows(_parentInfo['siblings']);
    Json? typed;
    if (!await askAndSend(context, 'Sibling', _siblingFields, (b) async => typed = b, initial: i == null ? const {} : all[i])) return;
    await _saveParentInfo({'siblings': [for (var k = 0; k < all.length; k++) k == i ? typed! : all[k], if (i == null) typed!]});
  }

  Widget _parentTile(String who, String title) {
    final p = parentInfoOf(_parentInfo[who]);
    final has = '${p['name'] ?? ''}'.isNotEmpty;
    return ListTile(
      title: Text(has ? '$title: ${p['name']}' : '$title: not added'),
      subtitle: has ? Text(fillLine('{occupation} • {phone} • {qualification} • {annualIncome} • {email}', p)) : null,
      onTap: () => _editParent(who, title),
      trailing: !has
          ? const Icon(Icons.add)
          : IconButton(
              tooltip: 'Remove ${title.toLowerCase()}',
              icon: const Icon(Icons.delete_outline),
              onPressed: () async {
                if (await confirmDialog(context, 'Remove ${title.toLowerCase()} details?')) {
                  await _saveParentInfo({who: {for (final f in _parentFields) f.key: ''}});
                }
              },
            ),
    );
  }

  Future<void> _editGuardian([int? i]) async {
    final all = asRows(_parentInfo['guardians']);
    Json? typed;
    if (!await askAndSend(context, 'Guardian', _guardianFields, (b) async => typed = b, initial: i == null ? const {} : all[i])) return;
    await _saveGuardians([for (var k = 0; k < all.length; k++) k == i ? typed! : all[k], if (i == null) typed!]);
  }

  Future<void> _familyUpload() async {
    final picked = await FilePicker.pickFiles(type: FileType.image);
    if (picked.isEmpty) return;
    try {
      await Api.instance.dio.put('/students/me/family-photo',
          data: FormData.fromMap({'familyPhoto': await MultipartFile.fromFile(picked.first.path!, filename: picked.first.name)}));
      if (mounted) showSnack(context, 'Family photo saved');
      await _load();
    } on DioException catch (e) {
      final d = e.response?.data;
      if (mounted) showSnack(context, d is Map ? '${d['error'] ?? d['message']}' : 'Could not upload', error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final refs = _refs;
    return Scaffold(
      appBar: AppBar(title: const Text('Family & References')),
      floatingActionButton: refs == null ? null : FloatingActionButton.extended(onPressed: _edit, icon: const Icon(Icons.add), label: const Text('Reference')),
      body: _error != null
          ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!, textAlign: TextAlign.center)))
          : refs == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 88), children: [
                  Card(
                    child: Column(children: [
                      ListTile(
                        title: const Text('Family photo', style: TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text(_familyPhoto == null ? 'Not uploaded' : 'Uploaded'),
                        trailing: Wrap(children: [
                          if (_familyPhoto != null)
                            IconButton(
                              tooltip: 'View',
                              icon: const Icon(Icons.visibility_outlined),
                              onPressed: () => openProtectedFile(_familyPhoto!).catchError((Object e) {
                                if (context.mounted) showSnack(context, '$e', error: true);
                              }),
                            ),
                          IconButton(tooltip: 'Upload', icon: const Icon(Icons.upload), onPressed: _familyUpload),
                        ]),
                      ),
                    ]),
                  ),
                  Card(
                    child: Column(children: [
                      const ListTile(title: Text('Parents', style: TextStyle(fontWeight: FontWeight.w700))),
                      _parentTile('father', 'Father'),
                      _parentTile('mother', 'Mother'),
                    ]),
                  ),
                  Card(
                    child: Column(children: [
                      ListTile(
                        title: Text('Siblings (${asRows(_parentInfo['siblings']).length})', style: const TextStyle(fontWeight: FontWeight.w700)),
                        trailing: IconButton(tooltip: 'Add sibling', icon: const Icon(Icons.person_add_alt), onPressed: _editSibling),
                      ),
                      for (final (i, s) in asRows(_parentInfo['siblings']).indexed)
                        ListTile(
                          title: Text(fill('{name}', s)),
                          subtitle: Text(fillLine('Age {age} • {education} • {phone}', s)),
                          onTap: () => _editSibling(i),
                          trailing: IconButton(
                            tooltip: 'Remove sibling',
                            icon: const Icon(Icons.delete_outline),
                            onPressed: () async {
                              if (await confirmDialog(context, 'Remove this sibling?')) {
                                await _saveParentInfo({'siblings': asRows(_parentInfo['siblings'])..removeAt(i)});
                              }
                            },
                          ),
                        ),
                    ]),
                  ),
                  Card(
                    child: Column(children: [
                      ListTile(
                        title: const Text('Guardians', style: TextStyle(fontWeight: FontWeight.w700)),
                        trailing: IconButton(tooltip: 'Add guardian', icon: const Icon(Icons.person_add_alt), onPressed: _editGuardian),
                      ),
                      for (final (i, g) in asRows(_parentInfo['guardians']).indexed)
                        ListTile(
                          title: Text(fill('{name}', g)),
                          subtitle: Text(fillLine('{relation} • {phone} • {address}', g)),
                          onTap: () => _editGuardian(i),
                          trailing: IconButton(
                            tooltip: 'Remove guardian',
                            icon: const Icon(Icons.delete_outline),
                            onPressed: () async {
                              if (await confirmDialog(context, 'Remove this guardian?')) {
                                await _saveGuardians(asRows(_parentInfo['guardians'])..removeAt(i));
                              }
                            },
                          ),
                        ),
                    ]),
                  ),
                  if (refs.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Text('No references yet', textAlign: TextAlign.center)),
                  for (var i = 0; i < refs.length; i++)
                    Card(
                      child: ListTile(
                        title: Text(fill('{name}', refs[i])),
                        subtitle: Text(fillLine('{relation} • {phone} • {occupation}', refs[i])),
                        onTap: () => _edit(i),
                        trailing: IconButton(
                          tooltip: 'Remove',
                          icon: const Icon(Icons.delete_outline),
                          onPressed: () async {
                            if (await confirmDialog(context, 'Remove this reference?')) await _save([...refs]..removeAt(i));
                          },
                        ),
                      ),
                    ),
                ]),
    );
  }
}
