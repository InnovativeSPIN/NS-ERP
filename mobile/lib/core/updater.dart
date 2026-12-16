import 'package:device_info_plus/device_info_plus.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:path_provider/path_provider.dart';

import 'api.dart';
import 'config.dart';
import 'theme.dart';

/// Over-the-air updates for an app that is not on the Play Store: ask the
/// server for the latest release, and if it is newer download the APK and hand
/// it to Android's installer.
///
/// Server contract (`GET /api/v1/app/version`):
/// `{versionCode, versionName, minSupportedCode, notes, apks: {abi: url}, apkUrl}`
class Updater {
  Updater._();
  static bool _checking = false;

  static Future<void> check(GlobalKey<NavigatorState> navKey) async {
    if (_checking || AppConfig.playStore) return;
    _checking = true;
    try {
      final res = await Dio(BaseOptions(
              baseUrl: AppConfig.apiBase,
              connectTimeout: const Duration(seconds: 8),
              receiveTimeout: const Duration(seconds: 8)))
          .get('/app/version');
      final v = Map<String, dynamic>.from(res.data as Map);
      final latest = int.tryParse('${v['versionCode']}') ?? 0;
      final minimum = int.tryParse('${v['minSupportedCode']}') ?? 0;
      // per-CPU APKs carry 1000 x CPU type on top of the build number
      final current = (int.tryParse((await PackageInfo.fromPlatform()).buildNumber) ?? 0) % 1000;
      if (latest <= current) return;

      final url = await _pickApk(v);
      // The navigator's own context cannot show a dialog; its overlay's can
      final ctx = navKey.currentState?.overlay?.context;
      if (url == null || ctx == null || !ctx.mounted) return;
      await showDialog<void>(
        context: ctx,
        barrierDismissible: false,
        builder: (_) => _UpdateDialog(
            version: '${v['versionName']}',
            notes: '${v['notes'] ?? ''}',
            url: AppConfig.fileUrl(url),
            force: current < minimum),
      );
    } catch (e) {
      // Offline or no release published: carry on silently
      debugPrint('Update check skipped: $e');
    } finally {
      _checking = false;
    }
  }

  /// One APK per CPU type keeps the download small; pick the phone's own.
  static Future<String?> _pickApk(Map<String, dynamic> v) async {
    final apks = v['apks'];
    if (apks is Map && apks.isNotEmpty) {
      final abis = (await DeviceInfoPlugin().androidInfo).supportedAbis;
      for (final a in abis) {
        if (apks[a] != null) return '${apks[a]}';
      }
    }
    return v['apkUrl']?.toString();
  }
}

class _UpdateDialog extends StatefulWidget {
  final String version, notes, url;
  final bool force;
  const _UpdateDialog(
      {required this.version, required this.notes, required this.url, required this.force});
  @override
  State<_UpdateDialog> createState() => _UpdateDialogState();
}

class _UpdateDialogState extends State<_UpdateDialog> {
  double? _progress;
  String? _error;

  Future<void> _install() async {
    setState(() {
      _progress = 0;
      _error = null;
    });
    try {
      final dir = await getTemporaryDirectory();
      final file = '${dir.path}/ns-erp-update.apk';
      await Dio().download(widget.url, file,
          onReceiveProgress: (r, t) {
        if (t > 0 && mounted) setState(() => _progress = r / t);
      });
      // Android asks once for "install unknown apps", then shows its installer
      final r = await OpenFilex.open(file, type: 'application/vnd.android.package-archive');
      if (r.type != ResultType.done) throw ApiException(r.message);
      if (mounted && !widget.force) Navigator.pop(context);
    } catch (e) {
      if (mounted) {
        setState(() {
          _progress = null;
          _error = 'Could not install the update. Check your connection and try again.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final busy = _progress != null;
    return PopScope(
      canPop: !widget.force,
      child: AlertDialog(
        title: Text(widget.force ? 'Update required' : 'Update available'),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('NS-ERP ${widget.version} is ready.'),
          if (widget.notes.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(widget.notes, style: const TextStyle(color: AppColors.muted)),
          ],
          if (busy) ...[
            const SizedBox(height: 16),
            LinearProgressIndicator(value: _progress, color: AppColors.maroon),
            const SizedBox(height: 6),
            Text('${((_progress ?? 0) * 100).round()}%'),
          ],
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, style: const TextStyle(color: AppColors.danger)),
          ],
        ]),
        actions: [
          if (!widget.force && !busy)
            TextButton(onPressed: () => Navigator.pop(context), child: const Text('Later')),
          FilledButton(
            onPressed: busy ? null : _install,
            style: FilledButton.styleFrom(minimumSize: const Size(100, 44)),
            child: const Text('Update'),
          ),
        ],
      ),
    );
  }
}
