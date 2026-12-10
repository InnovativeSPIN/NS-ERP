import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/animated_logo.dart';
import '../../core/api.dart';
import '../../core/form_page.dart';
import '../../core/widgets.dart';
import '../../core/session.dart';
import '../../core/theme.dart';

/// The website's three steps: email, the 6-digit code mailed to it, then a new password.
Future<void> _forgot(BuildContext context) async {
  var email = '', code = '';
  Future<bool> step(String title, List<Field> fields, Future<void> Function(Map<String, String> v) send) =>
      FormPage.open(context, FormPage(title: title, fields: fields, onSave: (v, _) => send(v)));

  if (!await step('Forgot password', const [Field('email', 'Email of your account', required: true)], (v) async {
    email = v['email']!;
    await Api.instance.post('/auth/forgotpassword', data: {'email': email});
  })) {
    return;
  }
  if (!context.mounted) return;
  if (!await step('Code sent to $email', const [Field('code', '6-digit code (works for 10 minutes)', required: true)], (v) async {
    code = v['code']!;
    await Api.instance.post('/auth/verify-reset-code', data: {'email': email, 'code': code});
  })) {
    return;
  }
  if (!context.mounted) return;
  if (await step('New password', const [Field('password', 'New password', required: true), Field('again', 'Type it again', required: true)], (v) async {
        if (v['password'] != v['again']) throw 'The two passwords do not match';
        await Api.instance.put('/auth/resetpassword', data: {'email': email, 'code': code, 'password': v['password']});
      }) &&
      context.mounted) {
    showSnack(context, 'Password changed. Sign in with the new one.');
  }
}

class LoginPage extends ConsumerStatefulWidget {
  const LoginPage({super.key});
  @override
  ConsumerState<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends ConsumerState<LoginPage> {
  final _id = TextEditingController();
  final _pw = TextEditingController();
  bool _busy = false, _hide = true;
  String? _error;

  @override
  void dispose() {
    _id.dispose();
    _pw.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_id.text.trim().isEmpty || _pw.text.isEmpty) {
      setState(() => _error = 'Enter your ID / email and password.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(sessionProvider.notifier).login(_id.text, _pw.text);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final w = MediaQuery.sizeOf(context).width;
    return Scaffold(
      backgroundColor: AppColors.maroon,
      body: Column(children: [
        Expanded(
          flex: 5,
          child: SafeArea(
            bottom: false,
            child: Center(child: AnimatedLogo(width: (w * 0.62).clamp(200, 320))),
          ),
        ),
        Expanded(
          flex: 6,
          child: Container(
            width: double.infinity,
            decoration: const BoxDecoration(
              color: AppColors.beigeLight,
              borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
            ),
            child: SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(
                  24, 28, 24, 24 + MediaQuery.viewInsetsOf(context).bottom),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Welcome back',
                    style: TextStyle(
                        fontSize: 24,
                        fontWeight: FontWeight.w800,
                        color: AppColors.maroon)),
                const SizedBox(height: 4),
                const Text('Sign in to continue',
                    style: TextStyle(color: AppColors.muted)),
                const SizedBox(height: 22),
                TextField(
                  controller: _id,
                  enabled: !_busy,
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.next,
                  autofillHints: const [AutofillHints.username],
                  decoration: const InputDecoration(
                      labelText: 'Roll number / Email',
                      prefixIcon: Icon(Icons.person_outline)),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: _pw,
                  enabled: !_busy,
                  obscureText: _hide,
                  textInputAction: TextInputAction.done,
                  autofillHints: const [AutofillHints.password],
                  onSubmitted: (_) => _submit(),
                  decoration: InputDecoration(
                    labelText: 'Password',
                    prefixIcon: const Icon(Icons.lock_outline),
                    suffixIcon: IconButton(
                      icon: Icon(_hide ? Icons.visibility_off_outlined : Icons.visibility_outlined),
                      onPressed: () => setState(() => _hide = !_hide),
                    ),
                  ),
                ),
                // under the password field: below the button it fell off the screen on small phones
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton(onPressed: _busy ? null : () => _forgot(context), child: const Text('Forgot password?')),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Text(_error!, style: const TextStyle(color: AppColors.danger)),
                ],
                const SizedBox(height: 8),
                FilledButton(
                  onPressed: _busy ? null : _submit,
                  style: FilledButton.styleFrom(
                      backgroundColor: AppColors.maroon,
                      foregroundColor: AppColors.beigeLight),
                  child: _busy
                      ? const SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                      : const Text('Sign In'),
                ),
              ]),
            ),
          ),
        ),
      ]),
    );
  }
}
