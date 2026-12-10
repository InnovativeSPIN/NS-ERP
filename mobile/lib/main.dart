import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/push.dart';
import 'core/router.dart';
import 'core/session.dart';
import 'core/theme.dart';
import 'core/updater.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.dark,
  ));
  // Never let a push problem stop the app from opening
  await PushService.instance.init().timeout(const Duration(seconds: 5), onTimeout: () {});
  runApp(ProviderScope(retry: (_, __) => null, child: const NsErpApp()));
}

class NsErpApp extends ConsumerStatefulWidget {
  const NsErpApp({super.key});
  @override
  ConsumerState<NsErpApp> createState() => _NsErpAppState();
}

class _NsErpAppState extends ConsumerState<NsErpApp> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // A tapped notification opens the notifications list (the in-app list has the detail)
    PushService.instance.onOpen = (_) {
      final faculty = ref.read(sessionProvider).user?.isStudent != true; // faculty and HOD
      ref.read(routerProvider).go(faculty ? '/faculty/notifications' : '/student/notifications');
    };
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      await Future<void>.delayed(const Duration(seconds: 2));
      Updater.check(rootNavKey);
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) Updater.check(rootNavKey);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp.router(
        title: 'NS-ERP',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(),
        routerConfig: ref.watch(routerProvider),
      );
}
