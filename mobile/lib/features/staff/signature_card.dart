// The digital signature of an HOD, Vice Principal or Principal; hidden for everyone else.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../../core/api.dart';
import '../../core/theme.dart';

class SignatureCard extends StatefulWidget {
  const SignatureCard({super.key});

  @override
  State<SignatureCard> createState() => _SignatureCardState();
}

class _SignatureCardState extends State<SignatureCard> {
  Map? _data;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _run(() => Api.instance.data('/staff-leave/signature'), quiet: true);
  }

  Future<void> _run(Future<dynamic> Function() call, {bool quiet = false}) async {
    setState(() => _busy = true);
    try {
      final r = await call();
      if (!mounted) return;
      // saving and removing answer without `allowed`
      if (r is Map) setState(() => _data = {...?_data, 'image': null, ...r});
    } on ApiException catch (e) {
      if (mounted && !quiet) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _upload() async {
    final picked = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 600, maxHeight: 300, imageQuality: 85);
    if (picked == null) return;
    final png = picked.name.toLowerCase().endsWith('.png');
    final image = 'data:image/${png ? 'png' : 'jpeg'};base64,${base64Encode(await picked.readAsBytes())}';
    await _run(() async => (await Api.instance.put('/staff-leave/signature', data: {'image': image}))['data']);
  }

  @override
  Widget build(BuildContext context) {
    if (_data?['allowed'] != true) return const SizedBox.shrink();
    final image = _data!['image'];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Digital Signature', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
          const SizedBox(height: 4),
          const Text('Sign on white paper, take a clear photo and upload it. It is printed on the forms you approve.',
              style: TextStyle(fontSize: 12, color: AppColors.muted)),
          const SizedBox(height: 10),
          if (image != null) Image.memory(base64Decode('$image'.split(',').last), height: 80, errorBuilder: (_, __, ___) => const Text('Signature saved')),
          Wrap(spacing: 8, children: [
            FilledButton.icon(onPressed: _busy ? null : _upload, icon: const Icon(Icons.upload, size: 16), label: Text(image == null ? 'Upload signature' : 'Change signature')),
            if (image != null)
              OutlinedButton.icon(
                  onPressed: _busy ? null : () => _run(() async => (await Api.instance.delete('/staff-leave/signature'))['data']),
                  icon: const Icon(Icons.delete_outline, size: 16),
                  label: const Text('Remove')),
          ]),
        ]),
      ),
    );
  }
}
