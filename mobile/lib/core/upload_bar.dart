import 'package:flutter/material.dart';

import 'theme.dart';

/// The attached document: a bar that fills when it is picked, and again as it is uploaded ([sent], 0 to 1).
class UploadBar extends StatelessWidget {
  final String name;
  final double? sent;
  const UploadBar({super.key, required this.name, this.sent});

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
        key: ValueKey('$name ${sent != null}'),
        tween: Tween(begin: 0, end: sent ?? 1),
        duration: const Duration(milliseconds: 700),
        builder: (_, value, __) {
          final ready = sent == null && value == 1;
          final text = ready ? 'Attached' : sent == null ? 'Loading...' : value >= 1 ? 'Uploaded, saving...' : 'Uploading ${(value * 100).round()}%';
          return Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(value: value, minHeight: 6, color: ready ? Colors.green : AppColors.maroon, backgroundColor: Colors.black12),
              ),
              const SizedBox(height: 4),
              Row(children: [
                if (ready) const Padding(padding: EdgeInsets.only(right: 4), child: Icon(Icons.check_circle, size: 16, color: Colors.green)),
                Text(text, style: const TextStyle(color: AppColors.muted, fontSize: 13)),
              ]),
            ]),
          );
        },
      );
}
