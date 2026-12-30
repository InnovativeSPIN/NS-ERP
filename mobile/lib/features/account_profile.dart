/// "My Profile" for the office logins. Someone with a staff record (the Principal)
/// gets the staff profile; VP, Secretary and the admin logins get the page below.
library;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../core/api.dart';
import '../core/session.dart';
import '../core/theme.dart';
import 'staff/signature_card.dart';
import '../core/widgets.dart';
import 'faculty/profile_page.dart';

final _meProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (_) async => Map<String, dynamic>.from(await Api.instance.data('/auth/me') as Map));

/// Whether this login has a staff record behind it (the Principal and the Vice Principal do).
final _isStaffProvider = FutureProvider.autoDispose<bool>((_) async {
  try {
    final d = await Api.instance.data('/faculty/me/profile');
    return d is Map && d['faculty_id'] != null;
  } on ApiException {
    return false; // office logins without one are refused
  }
});

String _roleName(String role) =>
    const {
      'superadmin': 'Super Admin',
      'executiveadmin': 'Executive Admin',
      'executive': 'Executive Admin',
      'academicadmin': 'Academic Admin',
      'academic': 'Academic Admin',
      'examcelladmin': 'Exam Cell Admin',
      'viceprincipal': 'Vice Principal',
      'secretary': 'Secretary',
      'principal': 'Principal',
      'placementcelladmin': 'Placement Cell Admin',
      'researchdevelopmentadmin': 'Research & Development Admin',
    }[role.toLowerCase().replaceAll(RegExp('[^a-z]'), '')] ??
    role;

class AccountProfilePage extends ConsumerWidget {
  const AccountProfilePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(_meProvider);
    final isStaff = ref.watch(_isStaffProvider);
    if (isStaff.isLoading) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    if (isStaff.value == true) return const FacultyProfilePage();
    final user = ref.watch(sessionProvider).user;
    if (user == null) return const SizedBox.shrink();
    final role = _roleName(user.role);

    Future<void> photo(bool remove) async {
      try {
        if (remove) {
          await Api.instance.delete('/auth/avatar');
          ref.read(sessionProvider.notifier).updateAvatar(null);
        } else {
          final picked = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1000, imageQuality: 85);
          if (picked == null) return;
          final res = await Api.instance.postForm(
              '/auth/avatar', FormData.fromMap({'file': await MultipartFile.fromFile(picked.path, filename: picked.name)}));
          if (res is Map && res['data'] != null) ref.read(sessionProvider.notifier).updateAvatar('${res['data']}');
        }
        ref.invalidate(_meProvider);
        if (context.mounted) showSnack(context, remove ? 'Photo removed' : 'Photo saved');
      } on ApiException catch (e) {
        if (context.mounted) showSnack(context, e.message, error: true);
      }
    }

    Future<void> edit(Map<String, dynamic> m) async {
      final saved = await showDialog<bool>(context: context, builder: (_) => _EditDialog(m));
      if (saved == true) ref.invalidate(_meProvider);
    }

    Widget row(IconData icon, String label, dynamic value) => ListTile(
          contentPadding: EdgeInsets.zero,
          leading: Icon(icon, color: AppColors.maroon),
          title: Text(label, style: const TextStyle(fontSize: 12, color: AppColors.muted)),
          subtitle: Text('${value ?? ''}'.isEmpty ? 'Not added' : '$value',
              style: const TextStyle(fontWeight: FontWeight.w600)),
        );

    return Scaffold(
      appBar: AppBar(title: const Text('My Profile')),
      body: AsyncBody(
        value: me,
        onRefresh: () => ref.refresh(_meProvider.future),
        builder: (m) {
          final designation = '${m['designation'] ?? ''}'.isEmpty ? role : '${m['designation']}';
          return ListView(padding: const EdgeInsets.all(16), children: [
            Center(
              child: Column(children: [
                UserAvatar(path: m['avatar']?.toString(), name: '${m['name'] ?? user.name}', size: 84),
                const SizedBox(height: 10),
                Text('${m['name'] ?? user.name}',
                    textAlign: TextAlign.center, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                Text(designation, style: const TextStyle(color: AppColors.muted)),
              ]),
            ),
            const SizedBox(height: 12),
            Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 4, children: [
              OutlinedButton.icon(onPressed: () => edit(m), icon: const Icon(Icons.edit_outlined, size: 16), label: const Text('Edit')),
              OutlinedButton.icon(
                  onPressed: () => photo(false),
                  icon: const Icon(Icons.photo_camera_outlined, size: 16),
                  label: Text('${m['avatar'] ?? ''}'.isEmpty ? 'Add photo' : 'Change photo')),
              if ('${m['avatar'] ?? ''}'.isNotEmpty)
                OutlinedButton.icon(onPressed: () => photo(true), icon: const Icon(Icons.delete_outline, size: 16), label: const Text('Remove')),
            ]),
            const SizedBox(height: 16),
            SectionCard(
                title: 'Personal Details',
                icon: Icons.person_outline,
                child: Column(children: [
                  row(Icons.mail_outline, 'Email', m['email']),
                  row(Icons.phone_outlined, 'Phone', m['phone']),
                  row(Icons.work_outline, 'Designation', designation),
                  row(Icons.verified_user_outlined, 'Role', role),
                ])),
            const SizedBox(height: 12),
            const SignatureCard(),
            FilledButton.icon(
              onPressed: () => context.push(user.isExamCell ? '/exam/change-password' : '/account/change-password'),
              icon: const Icon(Icons.lock_outline),
              label: const Text('Change Password'),
            ),
          ]);
        },
      ),
    );
  }
}

class _EditDialog extends StatefulWidget {
  final Map<String, dynamic> me;
  const _EditDialog(this.me);
  @override
  State<_EditDialog> createState() => _EditDialogState();
}

class _EditDialogState extends State<_EditDialog> {
  late final _name = TextEditingController(text: '${widget.me['name'] ?? ''}');
  late final _phone = TextEditingController(text: '${widget.me['phone'] ?? ''}');
  bool _busy = false;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final name = _name.text.trim();
    if (name.isEmpty) return showSnack(context, 'Please enter your name', error: true);
    setState(() => _busy = true);
    try {
      final phone = _phone.text.trim();
      await Api.instance.put('/auth/updatedetails', data: {'name': name, 'phone': phone.isEmpty ? null : phone});
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      showSnack(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Edit details'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: _name, maxLength: 100, decoration: const InputDecoration(labelText: 'Name')),
          TextField(controller: _phone, maxLength: 20, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Phone')),
        ]),
        actions: [
          TextButton(onPressed: _busy ? null : () => Navigator.pop(context), child: const Text('Cancel')),
          TextButton(onPressed: _busy ? null : _save, child: const Text('Save')),
        ],
      );
}
