// ispin: the little robot that lives above every signed-in screen. Same moods and lines as the website.
import 'dart:async';
import 'dart:math';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'router.dart';
import 'session.dart';

const _orange = Color(0xFFFF4A0A);
const _dark = Color(0xFF333333);
const _faces = ['😡', '🙁', '😐', '🙂', '😍'];
const _size = 72.0;
const _tall = _size * 160 / 144;

enum Mood { happy, wow, sleep, angry, love, sad, cheeky, dizzy, laugh }

enum Move { idle, walk, hop, dance, spin, flip, shake, snooze }

class _Act {
  const _Act(this.mood, this.move, this.say, {this.tune, this.prop, this.walk = false, this.hide = false});
  final Mood mood;
  final Move move;
  final String say;
  final String? tune, prop;
  final bool walk, hide;
}

const _acts = [
  _Act(Mood.happy, Move.walk, 'Just patrolling… very important robot work.', walk: true),
  _Act(Mood.happy, Move.walk, 'Have you marked attendance? I am watching 👀', walk: true),
  _Act(Mood.laugh, Move.dance, 'Dance break! 🕺', tune: 'sing', prop: '🎵'),
  _Act(Mood.wow, Move.flip, 'Did you see that backflip?!', tune: 'boing'),
  _Act(Mood.cheeky, Move.shake, 'Nyah nyah! Can’t catch me 😜', tune: 'raspberry'),
  _Act(Mood.sleep, Move.snooze, 'Zzz… five more minutes… zzz', tune: 'sleep', prop: '💤'),
  _Act(Mood.wow, Move.hop, 'Aa… aaa… ACHOO!', tune: 'sneeze', prop: '💨'),
  _Act(Mood.love, Move.hop, 'You are doing great today ❤', tune: 'love', prop: '❤️'),
  _Act(Mood.cheeky, Move.idle, 'Boo! Found you!', tune: 'wow', hide: true),
  _Act(Mood.cheeky, Move.walk, 'I borrowed your pen. You never had one? Oh.', walk: true, prop: '✏️'),
  _Act(Mood.happy, Move.spin, 'Wheeeee!', tune: 'giggle'),
  _Act(Mood.sad, Move.idle, 'Nobody tapped me for ages… 🥺', tune: 'sad', prop: '💧'),
  _Act(Mood.laugh, Move.hop, 'Knock knock. Who’s there? Assignment. …Run!', tune: 'giggle'),
  _Act(Mood.happy, Move.dance, 'Lalala… programming for next era ♪', tune: 'sing', prop: '🎶'),
  _Act(Mood.wow, Move.hop, 'Paper plane away!', tune: 'wow', prop: '✈️'),
  _Act(Mood.cheeky, Move.shake, 'I did NOT eat your lunch. Burp.', tune: 'raspberry', prop: '🍱'),
];
const _pokes = [
  _Act(Mood.happy, Move.hop, 'Hi! I am ispin 👋', tune: 'hi'),
  _Act(Mood.laugh, Move.shake, 'Hehehe, that tickles!', tune: 'giggle'),
  _Act(Mood.love, Move.spin, 'Aww, you like me!', tune: 'love', prop: '❤️'),
  _Act(Mood.cheeky, Move.flip, 'Poke me again, I dare you 😏', tune: 'boing'),
  _Act(Mood.angry, Move.shake, 'HEY! Stop poking me! 😤', tune: 'angry', prop: '💢'),
];

// [note in Hz, seconds, slide to (0 = none)]
const _tunes = <String, List<List<double>>>{
  'hi': [[660, .08, 0], [880, .08, 0], [1320, .12, 0]],
  'giggle': [[900, .06, 1200], [800, .06, 1100], [950, .06, 1300], [850, .09, 1150]],
  'wow': [[400, .25, 1200]],
  'sleep': [[300, .35, 180], [260, .45, 150]],
  'angry': [[220, .12, 160], [200, .18, 120]],
  'love': [[523, .1, 0], [659, .1, 0], [784, .1, 0], [1047, .22, 0]],
  'sad': [[500, .2, 380], [380, .35, 250]],
  'raspberry': [[140, .05, 0], [120, .05, 0], [140, .05, 0], [110, .05, 0], [130, .12, 90]],
  'dizzy': [[800, .12, 400], [400, .12, 800], [800, .12, 400], [400, .18, 200]],
  'boing': [[200, .18, 700], [700, .1, 400]],
  'sneeze': [[500, .18, 900], [150, .15, 80]],
  'sing': [[523, .16, 0], [587, .16, 0], [659, .16, 0], [784, .16, 0], [659, .16, 0], [523, .28, 0]],
};

const _speaker = MethodChannel('ispin/sound');

/// The tune as 16-bit mono sound, played by a few lines of Android code (MainActivity).
Future<void> _play(String name) async {
  const rate = 22050;
  final samples = <int>[];
  for (final [from, secs, to] in _tunes[name] ?? const <List<double>>[]) {
    final n = (secs * rate).round();
    var phase = 0.0;
    for (var i = 0; i < n; i++) {
      final f = to == 0 ? from : from * pow(to / from, i / n);
      phase += 2 * pi * f / rate;
      samples.add((sin(phase) * 7000 * pow(.02, i / n)).round());
    }
  }
  try {
    await _speaker.invokeMethod('play', Int16List.fromList(samples).buffer.asUint8List());
  } catch (_) {
    // no speaker channel (tests, other platforms): stay silent
  }
}

class IspinBot extends ConsumerStatefulWidget {
  const IspinBot({super.key});
  @override
  ConsumerState<IspinBot> createState() => _IspinBotState();
}

class _IspinBotState extends ConsumerState<IspinBot> with SingleTickerProviderStateMixin {
  late final _tick = AnimationController(vsync: this, duration: const Duration(milliseconds: 2400))..repeat();
  final _random = Random();
  Mood _mood = Mood.happy;
  Move _move = Move.idle;
  String _say = '';
  String? _prop;
  ui.Image? _sheet, _worn;
  Map? _dress; // today's festival
  bool _right = true; // the way it walks
  double _x = 1; // 0 = left edge, 1 = right edge
  Offset? _carried;
  bool _hidden = false, _nap = false, _quiet = false, _open = false, _greeted = false;
  int _poked = 0;
  DateTime _lastPoke = DateTime(2000);
  Timer? _restTimer, _seek;
  late final Timer _every;

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((p) {
      if (mounted) setState(() => _quiet = p.getBool('ispinQuiet') ?? false);
    });
    // the same 3D frames as the website (frontend/tools/render-ispin.mjs)
    _picture('ispin').then((image) {
      if (mounted) setState(() => _sheet = image);
    });
    _every = Timer.periodic(const Duration(seconds: 14), (_) {
      final lifecycle = WidgetsBinding.instance.lifecycleState;
      if (!_nap && !_open && _carried == null && (lifecycle == null || lifecycle == AppLifecycleState.resumed)) {
        _something();
      }
    });
  }

  @override
  void dispose() {
    _every.cancel();
    _restTimer?.cancel();
    _seek?.cancel();
    _tick.dispose();
    _sheet?.dispose();
    super.dispose();
  }

  Future<ui.Image> _picture(String name) async {
    final data = await rootBundle.load('assets/$name.webp');
    return (await (await ui.instantiateImageCodec(data.buffer.asUint8List())).getNextFrame()).image;
  }

  /// On festival days the server says what to wear; nobody chooses. Opens with a greeting.
  Future<void> _dressForToday() async {
    try {
      final festival = (await Api.instance.get('/ispin/festival') as Map)['data'] as Map?;
      ui.Image? image;
      if (festival != null) image = await _picture('ispin_${festival['outfit']}');
      if (!mounted) return;
      setState(() {
        _worn = image;
        _dress = festival;
      });
      if (festival != null) _act(_Act(Mood.laugh, Move.hop, '${festival['greeting']}', tune: 'sing', prop: '${(festival['fall'] as List).first}'), 5000);
    } catch (_) {
      // just its everyday self
    }
  }

  void _something() {
    final f = _dress;
    if (f == null || _random.nextDouble() > .4) return _act(_acts[_random.nextInt(_acts.length)]);
    final lines = [f['greeting'], ...f['lines'] as List];
    _act(_Act(Mood.laugh, Move.dance, '${lines[_random.nextInt(lines.length)]}', tune: 'sing', prop: '${(f['fall'] as List).first}'));
  }

  void _rest() {
    if (!mounted) return;
    setState(() {
      _mood = Mood.happy;
      _move = Move.idle;
      _say = '';
      _prop = null;
      _hidden = false;
    });
  }

  void _act(_Act a, [int ms = 3800]) {
    if (!mounted || ref.read(sessionProvider).user == null) return;
    _restTimer?.cancel();
    _seek?.cancel();
    void speak() {
      if (!mounted) return;
      setState(() {
        _hidden = false;
        _say = a.say;
      });
      if (a.tune != null && !_quiet) _play(a.tune!);
    }

    setState(() {
      _mood = a.mood;
      _move = a.move;
      _prop = a.prop;
      if (a.walk) {
        final to = _random.nextDouble();
        _right = to > _x;
        _x = to;
      }
      if (a.hide) {
        _hidden = true;
        _say = '';
      }
    });
    a.hide ? _seek = Timer(const Duration(milliseconds: 1500), speak) : speak();
    _restTimer = Timer(Duration(milliseconds: ms), _rest);
  }

  Future<void> _tap() async {
    final now = DateTime.now();
    _poked = now.difference(_lastPoke).inMilliseconds < 2500 ? _poked + 1 : 0;
    _lastPoke = now;
    _act(_pokes[min(_poked, _pokes.length - 1)], 2800);
    final context = rootNavKey.currentContext;
    if (context == null || _open) return;
    setState(() => _open = true);
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _TellIspin(
        quiet: _quiet,
        onQuiet: (q) {
          _quiet = q;
          SharedPreferences.getInstance().then((p) => p.setBool('ispinQuiet', q));
        },
        onTrick: () => _act(_acts[_random.nextInt(_acts.length)], 3000),
        onNap: () => setState(() => _nap = true),
        onFace: (n) => _act(_Act(
            const [Mood.sad, Mood.sad, Mood.happy, Mood.laugh, Mood.love][n - 1],
            n > 3 ? Move.hop : Move.idle,
            const ['Oh no…', 'Hmm, sorry.', 'Okay-ish?', 'Yay!', 'I love you too!'][n - 1],
            tune: n > 3 ? 'love' : n < 3 ? 'sad' : 'hi')),
        onSent: () => _act(
            const _Act(Mood.love, Move.dance, 'Sent! I ran all the way to the Super Admin 🏃', tune: 'sing', prop: '💌'), 4500),
      ),
    );
    if (mounted) setState(() => _open = false);
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(sessionProvider).user;
    final media = MediaQuery.of(context);
    // not for the Super Admin, who receives the feedback, and never over the keyboard
    if (user == null || user.isSuperAdmin || user.mustChangePassword) {
      _greeted = false;
      return const SizedBox.shrink();
    }
    if (media.viewInsets.bottom > 0 && !_open) return const SizedBox.shrink();
    if (!_greeted) {
      _greeted = true;
      _restTimer = Timer(const Duration(milliseconds: 1500), () => _act(_pokes.first));
      _dressForToday();
    }

    final floor = media.padding.bottom + 84; // above the bottom tabs
    final width = media.size.width - _size - 12;
    final left = _carried?.dx ?? 6 + _x * width;
    // while its sheet is open it climbs to the top, where its reactions can still be seen
    final bottom = _open ? media.size.height - media.padding.top - _size * 2 : _carried?.dy ?? (_hidden ? -_size * 1.6 : floor);

    if (_nap) {
      return Positioned(
        right: 0,
        bottom: floor,
        child: Material(
          elevation: 3,
          color: Colors.white,
          borderRadius: const BorderRadius.horizontal(left: Radius.circular(20)),
          child: InkWell(
            onTap: () => setState(() => _nap = false),
            child: const Padding(padding: EdgeInsets.all(8), child: Text('🤖💤', semanticsLabel: 'Wake ispin')),
          ),
        ),
      );
    }

    final onRight = left > media.size.width / 2;
    return AnimatedPositioned(
      duration: _carried != null ? Duration.zero : Duration(milliseconds: _move == Move.walk ? 3000 : 450),
      curve: _move == Move.walk ? Curves.linear : Curves.easeOutBack,
      left: left,
      bottom: bottom,
      width: _size,
      height: _tall,
      child: Material(
        type: MaterialType.transparency,
        child: Stack(clipBehavior: Clip.none, children: [
          if (_say.isNotEmpty)
            Positioned(
              bottom: _tall,
              left: onRight ? null : 0,
              right: onRight ? 0 : null,
              width: 170,
              child: IgnorePointer(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(color: Colors.white, border: Border.all(color: _orange, width: 2), borderRadius: BorderRadius.circular(14)),
                  child: Text(_say, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: _dark)),
                ),
              ),
            ),
          Semantics(
            button: true,
            label: 'ispin the robot. Tap to play or give feedback',
            child: GestureDetector(
              onTap: _tap,
              onPanStart: (_) {
                _carried = Offset(left, bottom);
                _act(const _Act(Mood.wow, Move.shake, 'Put me down! Put me down!', tune: 'wow'), 60000);
              },
              onPanUpdate: (d) => setState(() => _carried = Offset(
                    (_carried!.dx + d.delta.dx).clamp(0, media.size.width - _size),
                    (_carried!.dy - d.delta.dy).clamp(0, media.size.height - _size * 2),
                  )),
              onPanEnd: (_) {
                _x = ((_carried!.dx - 6) / width).clamp(0, 1);
                _carried = null;
                _act(const _Act(Mood.dizzy, Move.snooze, 'Ouch… the room is spinning 💫', tune: 'dizzy', prop: '💫'), 3500);
              },
              child: AnimatedBuilder(
                animation: _tick,
                builder: (_, __) => _Robot(sheet: _sheet, worn: _worn, right: _right, mood: _mood, move: media.disableAnimations ? Move.idle : _move, t: media.disableAnimations ? 0 : _tick.value),
              ),
            ),
          ),
          if (_dress != null && !_hidden && !media.disableAnimations)
            Positioned(
              left: -14,
              right: -14,
              top: -34,
              bottom: 0,
              child: IgnorePointer(child: ExcludeSemantics(child: _Falling((_dress!['fall'] as List).cast<String>()))),
            ),
          if (_prop != null)
            Positioned(right: -6, top: -10, child: IgnorePointer(child: Text(_prop!, style: const TextStyle(fontSize: 20)))),
        ]),
      ),
    );
  }
}

/// Snow, petals or confetti falling on ispin alone; taps go through it.
class _Falling extends StatefulWidget {
  const _Falling(this.what);
  final List<String> what;
  @override
  State<_Falling> createState() => _FallingState();
}

class _FallingState extends State<_Falling> with SingleTickerProviderStateMixin {
  late final _time = AnimationController(vsync: this, duration: const Duration(seconds: 12))..repeat();

  @override
  void dispose() {
    _time.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (_, box) => AnimatedBuilder(
          animation: _time,
          builder: (_, __) => Stack(children: [
            for (var i = 0; i < 9; i++)
              () {
                final t = (_time.value * (4 + i % 2) + i * .29) % 1;
                return Positioned(
                  left: (i * 37 + 4) % 90 / 100 * box.maxWidth + sin(t * 2 * pi + i) * 4,
                  top: t * (box.maxHeight - 12),
                  child: Opacity(
                    opacity: (sin(t * pi) * 2).clamp(0, 1),
                    child: Transform.rotate(
                      angle: t * 3,
                      child: Text(widget.what[i % widget.what.length], style: TextStyle(fontSize: 8.0 + i * 5 % 6, color: const Color(0xFF9CC7E8))),
                    ),
                  ),
                );
              }(),
          ]),
        ),
      );
}

class _Robot extends StatelessWidget {
  const _Robot({required this.sheet, required this.worn, required this.right, required this.mood, required this.move, required this.t});
  final ui.Image? sheet, worn;
  final bool right;
  final Mood mood;
  final Move move;
  final double t; // 0 to 1 over 2.4 seconds

  @override
  Widget build(BuildContext context) {
    final wave = sin(t * 2 * pi), fast = sin(t * 8 * pi), half = t * 2 % 1;
    final m = Matrix4.identity();
    switch (move) {
      case Move.idle || Move.spin:
        break; // the frames do it all
      case Move.walk:
        m.translateByDouble(0, -fast.abs() * 4, 0, 1);
      case Move.hop:
        m.translateByDouble(0, -fast.abs() * 22, 0, 1);
      case Move.dance:
        m
          ..translateByDouble(wave * 5, -fast.abs() * 5, 0, 1)
          ..rotateZ(wave * .15);
      case Move.flip:
        m
          ..translateByDouble(0, -sin(half * pi) * 44, 0, 1)
          ..rotateZ(-half * 2 * pi);
      case Move.shake:
        m
          ..translateByDouble(sin(t * 32 * pi) * 3, 0, 0, 1)
          ..rotateZ(sin(t * 32 * pi) * .08);
      case Move.snooze:
        m.rotateZ((wave + 1) * .08);
    }
    return Stack(children: [
      const Positioned(
        left: 12, right: 12, bottom: 0, height: 7,
        child: DecoratedBox(decoration: BoxDecoration(shape: BoxShape.rectangle, borderRadius: BorderRadius.all(Radius.circular(4)), boxShadow: [BoxShadow(color: Color(0x33000000), blurRadius: 5)])),
      ),
      Transform(
        alignment: Alignment.center,
        transform: m,
        child: CustomPaint(size: const Size(_size, _tall), painter: _RobotPainter(sheet, worn, mood, move, right, t)),
      ),
    ]);
  }
}

/// Shows one frame of the picture: 16 wide, a row per mood standing still, then the rows for the moves.
class _RobotPainter extends CustomPainter {
  _RobotPainter(this.sheet, this.worn, this.mood, this.move, this.right, this.t);
  final ui.Image? sheet, worn; // the outfit lies over ispin, frame by frame
  final Mood mood;
  final Move move;
  final bool right;
  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    final image = sheet;
    if (image == null) return;
    final (row, first, count, loops) = switch (move) {
      Move.walk => (mood == Mood.cheeky ? 10 : 9, right ? 0 : 8, 8, 4),
      Move.hop || Move.dance => (mood == Mood.wow || mood == Mood.love ? 12 : 11, mood == Mood.laugh || mood == Mood.love ? 8 : 0, 8, 4),
      Move.spin => (mood == Mood.love ? 14 : 13, 0, 16, 2),
      _ => (mood.index, 0, 16, 1),
    };
    final frame = first + (t * loops % 1 * count).floor();
    for (final layer in [image, ?worn]) {
      canvas.drawImageRect(layer, Rect.fromLTWH(frame * 144.0, row * 160.0, 144, 160), Offset.zero & size, Paint()..filterQuality = FilterQuality.medium);
    }
  }

  @override
  bool shouldRepaint(_RobotPainter old) => true;
}

/// The sheet opened by tapping ispin: a face, a few words, and some play buttons.
class _TellIspin extends StatefulWidget {
  const _TellIspin({required this.quiet, required this.onQuiet, required this.onTrick, required this.onNap, required this.onFace, required this.onSent});
  final bool quiet;
  final void Function(bool) onQuiet;
  final VoidCallback onTrick, onNap, onSent;
  final void Function(int) onFace;

  @override
  State<_TellIspin> createState() => _TellIspinState();
}

class _TellIspinState extends State<_TellIspin> {
  final _text = TextEditingController();
  int _rating = 0;
  bool _sending = false;
  late bool _quiet = widget.quiet;
  String? _error;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await Api.instance.post('/ispin/feedback', data: {'rating': _rating, 'message': _text.text, 'platform': 'app'});
      if (!mounted) return;
      Navigator.pop(context);
      widget.onSent();
    } catch (e) {
      if (mounted) {
        setState(() {
          _sending = false;
          _error = '$e';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.viewInsetsOf(context).bottom + MediaQuery.paddingOf(context).bottom),
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Text('{i}spin wants to know', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: _orange)),
            const Text('How is the ERP treating you? This goes to the Super Admin with your name.', style: TextStyle(fontSize: 12)),
            const SizedBox(height: 8),
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              for (var i = 0; i < _faces.length; i++)
                IconButton(
                  tooltip: '${i + 1} out of 5',
                  isSelected: _rating == i + 1,
                  style: IconButton.styleFrom(backgroundColor: _rating == i + 1 ? const Color(0x33FF4A0A) : null),
                  onPressed: () {
                    setState(() => _rating = i + 1);
                    widget.onFace(i + 1);
                  },
                  icon: Text(_faces[i], style: const TextStyle(fontSize: 26)),
                ),
            ]),
            const SizedBox(height: 8),
            TextField(controller: _text, maxLength: 1000, minLines: 2, maxLines: 4, decoration: const InputDecoration(hintText: 'Tell me anything…', border: OutlineInputBorder())),
            if (_error != null) Text(_error!, style: const TextStyle(color: Colors.red, fontSize: 12)),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: _dark),
              onPressed: _rating == 0 || _sending ? null : _send,
              child: Text(_sending ? 'Sending…' : _rating == 0 ? 'Pick a face to send' : 'Send'),
            ),
            Wrap(alignment: WrapAlignment.spaceBetween, children: [
              TextButton(
                onPressed: () {
                  Navigator.pop(context);
                  widget.onTrick();
                },
                child: const Text('🎪 Do a trick'),
              ),
              TextButton(
                onPressed: () {
                  setState(() => _quiet = !_quiet);
                  widget.onQuiet(_quiet);
                },
                child: Text(_quiet ? '🔇 Sound off' : '🔊 Sound on'),
              ),
              TextButton(
                onPressed: () {
                  Navigator.pop(context);
                  widget.onNap();
                },
                child: const Text('😴 Nap'),
              ),
            ]),
          ]),
        ),
      );
}
