import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'api.dart';

/// Firebase push. Everything here is a no-op until google-services.json is in
/// the build, so the app still runs (without push) on a fresh clone.
class PushService {
  PushService._();
  static final instance = PushService._();

  static const channelId = 'ns_erp_default';
  final _local = FlutterLocalNotificationsPlugin();
  bool _ready = false;
  Future<void>? _started;
  String? _token;

  /// Called when the user taps a notification; the app routes to [path].
  void Function(String path)? onOpen;

  Future<void> init() => _started ??= _init();

  Future<void> _init() async {
    try {
      await Firebase.initializeApp();
    } catch (e) {
      debugPrint('Push disabled (Firebase not configured): $e');
      return;
    }
    final fm = FirebaseMessaging.instance;
    await fm.requestPermission();

    const android = AndroidInitializationSettings('@mipmap/ic_launcher');
    await _local.initialize(
      settings: const InitializationSettings(android: android),
      onDidReceiveNotificationResponse: (r) {
        // payload: "<tag>\n<path>"
        final parts = (r.payload ?? '').split('\n');
        if (parts.length == 2) _open(parts[1], parts[0]);
      },
    );
    await _local
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
        ?.createNotificationChannel(const AndroidNotificationChannel(
            channelId, 'NS-ERP notifications',
            importance: Importance.high));

    // App in the foreground: Android shows nothing by itself, so draw it
    FirebaseMessaging.onMessage.listen((m) {
      final n = m.notification;
      if (n == null) return;
      _local.show(
        id: m.hashCode,
        title: n.title,
        body: n.body,
        notificationDetails: const NotificationDetails(
            android: AndroidNotificationDetails(channelId, 'NS-ERP notifications',
                importance: Importance.high, priority: Priority.high)),
        payload: "${m.data['tag'] ?? ''}\n${m.data['action_url'] ?? ''}",
      );
    });
    // Tapped while in the background / from a cold start
    FirebaseMessaging.onMessageOpenedApp.listen((m) => _open(m.data['action_url'], m.data['tag']));
    final first = await fm.getInitialMessage();
    if (first != null) _open(first.data['action_url'], first.data['tag']);

    fm.onTokenRefresh.listen((t) {
      _token = t;
      _send(t);
    });
    _ready = true;
  }

  void _open(String? path, String? tag) {
    // Opened means read, so a reminder is not sent again
    final id = RegExp(r'^push-(\d+)$').firstMatch(tag ?? '')?.group(1);
    if (id != null) Api.instance.patch('/notifications/push/$id/read').ignore();
    // circulars carry no page address, only their tag
    final page = (tag ?? '').startsWith('announcement-') ? '/announcements' : path;
    if (page != null && page.isNotEmpty) onOpen?.call(page);
  }

  /// After sign-in: give the server this phone's token.
  Future<void> register() async {
    await _started; // start-up may still be waiting on the permission question
    if (!_ready) return;
    try {
      _token = await FirebaseMessaging.instance.getToken();
      if (_token != null) await _send(_token!);
    } catch (e) {
      debugPrint('Push registration failed: $e');
    }
  }

  Future<void> _send(String token) async {
    try {
      await Api.instance.post('/notifications/push/device',
          data: {'token': token, 'platform': 'android'});
    } catch (e) {
      debugPrint('Push token upload failed: $e');
    }
  }

  /// Before sign-out: stop notifications for this account on this phone.
  Future<void> unregister() async {
    final t = _token;
    if (!_ready || t == null) return;
    try {
      await Api.instance.delete('/notifications/push/device', data: {'token': t});
    } catch (_) {}
  }
}
