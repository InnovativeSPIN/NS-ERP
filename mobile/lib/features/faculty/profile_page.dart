import 'package:dio/dio.dart';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';
import '../../core/session.dart';
import '../../core/form_page.dart';
import '../../core/theme.dart';
import '../staff/signature_card.dart';
import '../../core/widgets.dart';
import 'data.dart';

/// A stored value as the edit form shows it (a date without its time).
String _day(dynamic v) {
  final s = '${v ?? ''}'.trim();
  return RegExp(r'^\d{4}-\d{2}-\d{2}T').hasMatch(s) ? s.substring(0, 10) : s;
}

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
        Field('date_of_birth', 'Date of birth', kind: FieldKind.date),
        Field('date_of_joining', 'Date of joining', kind: FieldKind.date),
        Field('blood_group', 'Blood group', kind: FieldKind.choice, options: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
        Field('aadhar_number', 'Aadhar number'),
        Field('pan_number', 'PAN number'),
        Field('orcid_id', 'ORCID iD'),
        Field('phd_status', 'Ph.D. status', kind: FieldKind.choice, options: ['Yes', 'No', 'Pursuing']),
        Field('thesis_title', 'Thesis title'),
        Field('register_no', 'Ph.D. register number'),
        Field('guide_name', 'Ph.D. guide'),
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
              // a date arrives with a time on it, the form shows the day only
              if (e.value != _day(m[e.key])) e.key: e.value,
          }),
        ),
      );
      if (saved) ref.invalidate(facultyProfileProvider);
    }

    Future<void> photo() async {
      final picked = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1000, imageQuality: 85);
      if (picked == null) return;
      try {
        final res = await Api.instance.postForm('/auth/avatar',
            FormData.fromMap({'file': await MultipartFile.fromFile(picked.path, filename: picked.name)}));
        if (res is Map && res['data'] != null) ref.read(sessionProvider.notifier).updateAvatar('${res['data']}');
        ref.invalidate(facultyProfileProvider);
      } on ApiException catch (e) {
        if (context.mounted) showSnack(context, e.message, error: true);
      }
    }

    Future<void> removePhoto() async {
      try {
        await Api.instance.delete('/auth/avatar');
        ref.read(sessionProvider.notifier).updateAvatar(null);
        ref.invalidate(facultyProfileProvider);
        if (context.mounted) showSnack(context, 'Photo removed');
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
            Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 4, children: [
              OutlinedButton.icon(onPressed: () => edit(m), icon: const Icon(Icons.edit_outlined, size: 16), label: const Text('Edit')),
              OutlinedButton.icon(onPressed: photo, icon: const Icon(Icons.photo_camera_outlined, size: 16), label: const Text('Change photo')),
              if ('${m['profile_image_url'] ?? ''}'.isNotEmpty)
                OutlinedButton.icon(onPressed: removePhoto, icon: const Icon(Icons.delete_outline, size: 16), label: const Text('Remove')),
            ]),
            const SizedBox(height: 16),
            const SignatureCard(),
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
            SectionCard(title: 'Personal', icon: Icons.person_outline, child: Column(children: [
              row('Gender', m['gender']),
              row('Date of birth', date(m['date_of_birth'])),
              row('Blood group', m['blood_group']),
              row('Aadhar number', m['aadhar_number']),
              row('PAN number', m['pan_number']),
              row('ORCID iD', m['orcid_id']),
              row('Thesis title', m['thesis_title']),
              row('Ph.D. register no.', m['register_no']),
              row('Ph.D. guide', m['guide_name']),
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
              row('Permanent address', m['perm_address']),
              row('LinkedIn', m['linkedin_url']),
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
