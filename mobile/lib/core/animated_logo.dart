import 'dart:math' as math;

import 'package:flutter/material.dart';

/// NS-ERP logo: six ring segments fly in from outside the screen one by one
/// and lock into place, then the lettering wipes in. Mirrors the web landing.
class AnimatedLogo extends StatefulWidget {
  final double width;
  final VoidCallback? onDone;
  const AnimatedLogo({super.key, this.width = 280, this.onDone});

  @override
  State<AnimatedLogo> createState() => _AnimatedLogoState();
}

class _Seg {
  final double x, y, r; // start offset in screen-widths, start rotation in degrees
  const _Seg(this.x, this.y, this.r);
}

const _segs = [
  _Seg(-1.2, -1.4, -120),
  _Seg(1.1, -1.5, 110),
  _Seg(1.4, -0.1, 140),
  _Seg(1.2, 1.5, -110),
  _Seg(0.1, 1.8, 120),
  _Seg(-1.4, 0.2, -140),
];

class _AnimatedLogoState extends State<AnimatedLogo>
    with SingleTickerProviderStateMixin {
  // 6 segments land 0.45s apart, 1.2s flight each, then text. ~4.6s total.
  static const _total = 4.6;
  late final AnimationController _c = AnimationController(
      vsync: this, duration: Duration(milliseconds: (_total * 1000).round()))
    ..forward().whenComplete(() => widget.onDone?.call());

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  double _p(double t, double start, double dur) =>
      ((t - start) / dur).clamp(0.0, 1.0);

  @override
  Widget build(BuildContext context) {
    final w = widget.width;
    final h = w * 845 / 1140;
    final screen = MediaQuery.sizeOf(context);
    final ring = w * 0.737;
    return RepaintBoundary(
      child: SizedBox(
        width: w,
        height: h,
        child: AnimatedBuilder(
          animation: _c,
          builder: (context, _) {
            final t = _c.value * _total;
            return Stack(clipBehavior: Clip.none, children: [
              Positioned(
                left: w * 0.263,
                top: h * 0.002,
                width: ring,
                height: ring,
                child: Stack(clipBehavior: Clip.none, children: [
                  for (var i = 0; i < _segs.length; i++) _segment(i, t, ring, screen),
                ]),
              ),
              Positioned(
                left: -w * 0.009,
                top: h * 0.373,
                width: w * 0.79,
                child: _text(t),
              ),
            ]);
          },
        ),
      ),
    );
  }

  Widget _segment(int i, double t, double ring, Size screen) {
    final s = _segs[i];
    final start = 0.3 + i * 0.45;
    final p = Curves.easeOutCubic.transform(_p(t, start, 1.2));
    final inv = 1 - p;
    return Positioned.fill(
      child: Opacity(
        opacity: _p(t, start, 0.15),
        child: Transform.translate(
          offset: Offset(s.x * screen.width * inv, s.y * screen.height * inv),
          child: Transform.rotate(
            angle: s.r * math.pi / 180 * inv,
            child: Transform.scale(
              scale: 0.8 + 0.2 * p,
              child: Image.asset('assets/logo/seg-${i + 1}.png', fit: BoxFit.contain),
            ),
          ),
        ),
      ),
    );
  }

  Widget _text(double t) {
    final p = Curves.easeOut.transform(_p(t, 3.6, 0.9));
    return Opacity(
      opacity: p,
      child: ClipRect(
        child: Align(
          alignment: Alignment.centerLeft,
          widthFactor: p.clamp(0.001, 1.0),
          child: Image.asset('assets/logo/text.png', fit: BoxFit.fitWidth),
        ),
      ),
    );
  }
}
