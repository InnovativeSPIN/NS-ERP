import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/ispin_bot.dart';
import 'core/notification_routes.dart';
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
    // A tapped notification opens the page it is about, or the history when it has none
    PushService.instance.onOpen = (path) {
      final user = ref.read(sessionProvider).user;
      final router = ref.read(routerProvider);
      final route = user == null ? null : notificationRoute(path, user);
      openRoute(router, route ?? (user?.isStudent == true ? '/student/notifications' : '/faculty/notifications'));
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
        builder: (_, child) => Stack(children: [child!, const IspinBot()]),
      );
}
