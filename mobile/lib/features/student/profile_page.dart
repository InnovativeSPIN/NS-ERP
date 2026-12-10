import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/api.dart';
import '../../core/form_page.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

const _editable = [
  Field('email', 'Email'),
  Field('phone', 'Phone'),
  Field('alternatePhone', 'Alternate phone'),
  Field('linkedinUrl', 'LinkedIn link'),
  Field('dateOfBirth', 'Date of birth', kind: FieldKind.date),
  Field('bloodGroup', 'Blood group',
      kind: FieldKind.choice, options: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
  Field('motherTongue', 'Mother tongue'),
  Field('nationality', 'Nationality', kind: FieldKind.choice, options: ['Indian', 'Other']),
  Field('religion', 'Religion',
      kind: FieldKind.choice,
      options: ['Hindu', 'Christian', 'Muslim', 'Sikh', 'Buddhist', 'Jain', 'Other']),
  Field('category', 'Category', kind: FieldKind.choice, options: ['General', 'OBC', 'SC', 'ST']),
  Field('residenceType', 'Residence',
      kind: FieldKind.choice, options: ['hosteller', 'day_scholar', 'other']),
  Field('address', 'Street', kind: FieldKind.multiline),
  Field('city', 'City / district'),
  Field('state', 'State'),
  Field('pincode', 'Pincode'),
  Field('father.name', "Father's name"),
  Field('father.phone', "Father's phone"),
  Field('father.occupation', "Father's occupation"),
  Field('father.email', "Father's email"),
  Field('father.qualification', "Father's qualification"),
  Field('father.annualIncome', "Father's annual income"),
  Field('mother.name', "Mother's name"),
  Field('mother.phone', "Mother's phone"),
  Field('mother.occupation', "Mother's occupation"),
  Field('mother.email', "Mother's email"),
  Field('mother.qualification', "Mother's qualification"),
  Field('mother.annualIncome', "Mother's annual income"),
];

/// A JSON column arrives as a map or as its JSON text.
Map<String, dynamic> _json(dynamic v) {
  if (v is String && v.startsWith('{')) {
    try {
      v = jsonDecode(v);
    } catch (_) {}
  }
  return v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};
}

Future<void> _editProfile(BuildContext context, WidgetRef ref, Map<String, dynamic> d) async {
  final bio = _json(d['bio']);
  final addr = _json(bio['address']);
  final parent = _json(bio['parentInfo']);
  final initial = <String, dynamic>{
    ...bio,
    'email': d['email'],
    'phone': d['phone'],
    'address': addr['street'],
    'city': addr['city'],
    'state': addr['state'],
    'pincode': addr['pincode'],
    for (final who in ['father', 'mother'])
      for (final k in ['name', 'phone', 'occupation', 'email', 'qualification', 'annualIncome']) '$who.$k': _json(parent[who])[k],
  };
  final saved = await FormPage.open(
    context,
    FormPage(
      title: 'Edit profile',
      fields: _editable,
      initial: initial,
      onSave: (values, _) async {
        // Send only what changed, so nothing else on the record is touched
        final body = <String, dynamic>{};
        var parentChanged = false;
        for (final f in _editable) {
          final now = values[f.key] ?? '';
          var was = '${initial[f.key] ?? ''}';
          if (f.kind == FieldKind.date && was.length > 10) was = was.substring(0, 10);
          if (now == was.trim()) continue;
          if (now.isEmpty && (f.kind == FieldKind.date || f.kind == FieldKind.choice)) continue;
          final parts = f.key.split('.');
          if (parts.length == 2) {
            parent[parts[0]] = {..._json(parent[parts[0]]), parts[1]: now};
            parentChanged = true;
          } else {
            body[f.key] = now;
          }
        }
        if (parentChanged) body['parentInfo'] = parent;
        if (body.isNotEmpty) await Api.instance.put('/students/me/profile', data: body);
      },
    ),
  );
  if (!saved) return;
  ref.invalidate(profileProvider);
  if (context.mounted) showSnack(context, 'Profile saved');
}

Future<void> _changePhoto(BuildContext context, WidgetRef ref) async {
  final picked = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1000, imageQuality: 85);
  if (picked == null) return;
  try {
    await Api.instance.put('/students/me/photo',
        data: FormData.fromMap({'photo': await MultipartFile.fromFile(picked.path, filename: picked.name)}));
    ref.invalidate(profileProvider);
    final fresh = await ref.read(profileProvider.future);
    ref.read(sessionProvider.notifier).updateAvatar(fresh['photo']?.toString());
  } catch (e) {
    if (context.mounted) showSnack(context, '$e', error: true);
  }
}

/// The photo the website keeps for attendance verification (Reference Information page).
Future<void> _referencePhoto(BuildContext context) async {
  final picked = await ImagePicker().pickImage(source: ImageSource.camera, preferredCameraDevice: CameraDevice.front, maxWidth: 1000, imageQuality: 85);
  if (picked == null) return;
  try {
    await Api.instance.postForm('/students/me/reference-photo',
        FormData.fromMap({'referencePhoto': await MultipartFile.fromFile(picked.path, filename: picked.name)}));
    if (context.mounted) showSnack(context, 'Reference photo saved');
  } catch (e) {
    if (context.mounted) showSnack(context, '$e', error: true);
  }
}

class ProfilePage extends ConsumerWidget {
  const ProfilePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = ref.watch(profileProvider);
    final user = ref.watch(sessionProvider).user!;
    return Scaffold(
      appBar: AppBar(title: const Text('My Profile'), actions: [
        IconButton(
          tooltip: 'Edit profile',
          icon: const Icon(Icons.edit_outlined),
          onPressed: p.value == null ? null : () => _editProfile(context, ref, p.value!),
        ),
      ]),
      body: AsyncBody(
        value: p,
        onRefresh: () => ref.reload(profileProvider),
        builder: (d) {
          final bio = d['bio'] is Map ? d['bio'] as Map : const {};
          final dept = d['department'] is Map ? d['department'] as Map : const {};
          final cls = d['class'] is Map ? d['class'] as Map : const {};
          final addr = bio['address'] is Map ? bio['address'] as Map : const {};
          final parent = bio['parentInfo'] is Map ? bio['parentInfo'] as Map : const {};
          final father = parent['father'] is Map ? parent['father'] as Map : const {};
          final mother = parent['mother'] is Map ? parent['mother'] as Map : const {};

          return ListView(padding: const EdgeInsets.all(16), children: [
            Center(child: UserAvatar(path: d['photo']?.toString() ?? user.avatar, name: user.name, size: 92)),
            Center(
                child: TextButton.icon(
                    onPressed: () => _changePhoto(context, ref),
                    icon: const Icon(Icons.photo_camera_outlined, size: 16),
                    label: const Text('Change photo'))),
            Center(
                child: TextButton.icon(
                    onPressed: () => _referencePhoto(context),
                    icon: const Icon(Icons.face_outlined, size: 16),
                    label: const Text('Take reference photo'))),
            Center(
                child: Text('${d['firstName'] ?? ''} ${d['lastName'] ?? ''}'.trim(),
                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800))),
            Center(
                child: Text('${d['rollNumber'] ?? ''}',
                    style: const TextStyle(color: AppColors.muted))),
            const SizedBox(height: 16),
            SectionCard(title: 'Academic', icon: Icons.school_outlined, child: _rows({
              'Department': dept['full_name'] ?? dept['short_name'],
              'Class': cls['name'],
              'Year / Semester': '${d['year'] ?? '-'} / ${d['semester'] ?? '-'}',
              'Admission No': d['admissionNo'],
              'EMIS No': d['emisNo'],
              'Admission Type': d['admissionType'],
              'Batch': d['batch'],
            })),
            const SizedBox(height: 12),
            SectionCard(title: 'Personal', icon: Icons.person_outline, child: _rows({
              'Email': d['email'],
              'Phone': d['phone'],
              'Gender': d['gender'],
              'Date of birth': bio['dateOfBirth'],
              'Blood group': bio['bloodGroup'],
              'Nationality': bio['nationality'],
              'Religion': bio['religion'],
              'Category': bio['category'],
              'Mother tongue': bio['motherTongue'],
              'Residence': bio['residenceType'],
            })),
            const SizedBox(height: 12),
            SectionCard(title: 'Address', icon: Icons.home_outlined, child: _rows({
              'Street': addr['street'],
              'City': addr['city'],
              'State': addr['state'],
              'Pincode': addr['pincode'],
            })),
            const SizedBox(height: 12),
            SectionCard(title: 'Parents', icon: Icons.family_restroom_outlined, child: _rows({
              'Father': father['name'],
              'Father phone': father['phone'],
              'Mother': mother['name'],
              'Mother phone': mother['phone'],
            })),
          ]);
        },
      ),
    );
  }

  Widget _rows(Map<String, dynamic> m) {
    final shown = m.entries.where((e) => '${e.value ?? ''}'.trim().isNotEmpty).toList();
    if (shown.isEmpty) {
      return const Text('Not provided', style: TextStyle(color: AppColors.muted));
    }
    return Column(children: [
      for (final e in shown)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(
                width: 120,
                child: Text(e.key, style: const TextStyle(color: AppColors.muted, fontSize: 13))),
            Expanded(
                child: Text('${e.value}',
                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14))),
          ]),
        ),
    ]);
  }
}
