import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api.dart';
import '../../core/session.dart';
import '../../core/widgets.dart';

class ChangePasswordPage extends ConsumerStatefulWidget {
  /// Shown full-screen and un-skippable when the account must change its password.
  final bool forced;
  const ChangePasswordPage({super.key, this.forced = false});
  @override
  ConsumerState<ChangePasswordPage> createState() => _ChangePasswordPageState();
}

class _ChangePasswordPageState extends ConsumerState<ChangePasswordPage> {
  final _cur = TextEditingController();
  final _new = TextEditingController();
  final _confirm = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _cur.dispose();
    _new.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_cur.text.isEmpty || _new.text.isEmpty) {
      setState(() => _error = 'Fill in all the fields.');
      return;
    }
    if (_new.text.length < 4) {
      setState(() => _error = 'The new password must be at least 4 characters long.');
      return;
    }
    if (_new.text != _confirm.text) {
      setState(() => _error = 'The new passwords do not match.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final body = await Api.instance.put(
          ref.read(sessionProvider).user?.isStudent == true
              ? '/auth/update-student-password'
              : '/auth/updatepassword',
          data: {'currentPassword': _cur.text, 'newPassword': _new.text});
      // The server replaces the token; the old one stops working
      if (body is Map && body['token'] != null) {
        await ref.read(sessionProvider.notifier).passwordChanged(body['token'] as String);
      }
      if (!mounted) return;
      showSnack(context, 'Password changed');
      _cur.clear();
      _new.clear();
      _confirm.clear();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    Widget field(TextEditingController c, String label) => Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: TextField(
              controller: c,
              obscureText: true,
              enabled: !_busy,
              decoration: InputDecoration(labelText: label)),
        );
    return Scaffold(
      appBar: AppBar(
          title: Text(widget.forced ? 'Set a new password' : 'Change Password'),
          automaticallyImplyLeading: !widget.forced),
      body: ListView(padding: const EdgeInsets.all(20), children: [
        if (widget.forced)
          const Padding(
              padding: EdgeInsets.only(bottom: 16),
              child: Text('Your account is using a temporary password. Choose a new one to continue.')),
        field(_cur, 'Current password'),
        field(_new, 'New password'),
        field(_confirm, 'Confirm new password'),
        if (_error != null)
          Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(_error!, style: const TextStyle(color: Colors.red))),
        FilledButton(
            onPressed: _busy ? null : _save,
            child: _busy
                ? const SizedBox(
                    width: 22,
                    height: 22,
                    child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                : const Text('Update password')),
      ]),
    );
  }
}
