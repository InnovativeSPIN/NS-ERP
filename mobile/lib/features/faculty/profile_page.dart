import 'package:dio/dio.dart';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/form_page.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

class FacultyProfilePage extends ConsumerWidget {
  const FacultyProfilePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = ref.watch(facultyProfileProvider);
    String date(dynamic v) {
      final d = DateTime.tryParse('$v');
      return d == null ? '-' : DateFormat('d MMM yyyy').format(d);
    }

    Widget row(String k, dynamic v) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 120, child: Text(k, style: const TextStyle(color: AppColors.muted, fontSize: 13))),
            Expanded(child: Text('${v == null || '$v'.isEmpty ? '-' : v}', style: const TextStyle(fontWeight: FontWeight.w600))),
          ]),
        );
    Future<void> edit(Map<String, dynamic> m) async {
      const fields = [
        Field('email', 'Email', required: true),
        Field('phone_number', 'Phone'),
        Field('curr_address', 'Current address', kind: FieldKind.multiline),
        Field('perm_address', 'Permanent address', kind: FieldKind.multiline),
        Field('linkedin_url', 'LinkedIn'),
        Field('AICTE_ID', 'AICTE ID'),
        Field('Anna_University_ID', 'COE (Anna University) ID'),
      ];
      final saved = await FormPage.open(
        context,
        FormPage(
          title: 'Edit profile',
          fields: fields,
          initial: m,
          onSave: (values, _) => Api.instance.put('/faculty/update-profile', data: {
            // only what was changed
            for (final e in values.entries)
              if (e.value != '${m[e.key] ?? ''}') e.key: e.value,
          }),
        ),
      );
      if (saved) ref.invalidate(facultyProfileProvider);
    }

    Future<void> photo() async {
      final picked = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1000, imageQuality: 85);
      if (picked == null) return;
      try {
        await Api.instance.postForm('/auth/avatar',
            FormData.fromMap({'file': await MultipartFile.fromFile(picked.path, filename: picked.name)}));
        ref.invalidate(facultyProfileProvider);
      } on ApiException catch (e) {
        if (context.mounted) showSnack(context, e.message, error: true);
      }
    }

    return Scaffold(
      appBar: AppBar(title: const Text('My Profile')),
      body: AsyncBody(
        value: p,
        onRefresh: () => ref.reload(facultyProfileProvider),
        builder: (m) {
          final dept = m['department'] is Map ? (m['department']['full_name'] ?? m['department']['short_name']) : null;
          final roles = [
            if (m['is_class_incharge'] == true || m['is_class_incharge'] == 1) 'Class incharge',
            if (m['is_timetable_incharge'] == true || m['is_timetable_incharge'] == 1) 'Timetable incharge',
            if (m['is_placement_coordinator'] == true || m['is_placement_coordinator'] == 1) 'Placement coordinator',
          ];
          return ListView(padding: const EdgeInsets.all(16), children: [
            Center(
              child: Column(children: [
                UserAvatar(path: m['profile_image_url']?.toString(), name: '${m['Name']}', size: 84),
                const SizedBox(height: 10),
                Text('${m['Name']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                Text('${m['designation'] ?? ''}', style: const TextStyle(color: AppColors.muted)),
                if (roles.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Wrap(spacing: 6, children: [for (final r in roles) Chip(label: Text(r))]),
                  ),
              ]),
            ),
            const SizedBox(height: 12),
            Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              OutlinedButton.icon(onPressed: () => edit(m), icon: const Icon(Icons.edit_outlined, size: 16), label: const Text('Edit')),
              const SizedBox(width: 8),
              OutlinedButton.icon(onPressed: photo, icon: const Icon(Icons.photo_camera_outlined, size: 16), label: const Text('Change photo')),
            ]),
            const SizedBox(height: 16),
            SectionCard(title: 'Work', icon: Icons.badge_outlined, child: Column(children: [
              row('Staff code', m['faculty_college_code']),
              row('AICTE ID', m['AICTE_ID']),
              row('COE ID', m['Anna_University_ID']),
              row('Department', dept),
              row('Joined', date(m['date_of_joining'])),
              row('Qualification', m['educational_qualification']),
              row('Ph.D.', m['phd_status']),
            ])),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: () => _appraisal(context, m, '${dept ?? ''}'),
              icon: const Icon(Icons.description_outlined),
              label: const Text('Download self appraisal'),
            ),
            const SizedBox(height: 12),
            SectionCard(title: 'Contact', icon: Icons.contact_phone_outlined, child: Column(children: [
              row('Email', m['email']),
              row('Phone', m['phone_number']),
              row('Address', m['curr_address']),
            ])),
            const SizedBox(height: 12),
          ]);
        },
      ),
    );
  }
}

/// The website's "Download profile": the server builds the Word document.
Future<void> _appraisal(BuildContext context, Map<String, dynamic> m, String department) async {
  try {
    final education = await Api.instance.data('/faculty/education');
    final r = await Api.instance.dio.post<List<int>>('/faculty/download-profile',
        data: {
          'facultyData': {
            'name': m['Name'],
            'designation': m['designation'],
            'department': department,
            'employeeId': m['faculty_college_code'],
          },
          'educationalQualifications': education,
        },
        options: Options(responseType: ResponseType.bytes));
    final saved = await FilePicker.saveFile(
        fileName: '${'${m['Name']}'.replaceAll(RegExp(r'\s+'), '_')}_Self_Appraisal.docx', bytes: Uint8List.fromList(r.data!));
    if (saved != null && context.mounted) showSnack(context, 'Profile document saved');
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
  } on DioException {
    if (context.mounted) showSnack(context, 'Could not generate the document', error: true);
  }
}
