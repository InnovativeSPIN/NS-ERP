/// Build-time settings. Override with
/// `flutter build apk --dart-define=API_BASE=https://erp.example.edu/api/v1`.
class AppConfig {
  /// Default targets the Android emulator's view of the PC running the backend.
  static const apiBase =
      String.fromEnvironment('API_BASE', defaultValue: 'http://10.0.2.2:3030/api/v1');

  /// Set for the Google Play build: Play forbids an app updating itself.
  static const playStore = bool.fromEnvironment('PLAY_STORE');

  /// Where the website is. The backend serves it unless WEB_BASE says otherwise.
  static const _web = String.fromEnvironment('WEB_BASE');
  static String get webBase => _web.isEmpty ? fileOrigin : _web;

  /// Origin that serves `/uploads/...` files (photos, documents).
  static String get fileOrigin => apiBase.replaceFirst(RegExp(r'/api/v1/?$'), '');

  static String fileUrl(String? path) {
    if (path == null || path.isEmpty) return '';
    if (path.startsWith('http')) return path;
    return '$fileOrigin${path.startsWith('/') ? '' : '/'}$path';
  }
}
