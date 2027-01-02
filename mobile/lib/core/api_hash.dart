import 'dart:convert';

const _key = 0x5e1f2b37, _m = 0xFFFFFFFF;

/// Hides API addresses: /api/v1/students is called as /api/h/(code). Explained in
/// backend/utils/apiHash.js, which reads them.
String hashApi(String path) {
  final bytes = utf8.encode(path);
  var h = 2166136261;
  for (final b in bytes) {
    h = ((h ^ b) * 16777619) & _m;
  }
  var x = (h ^ _key) & _m;
  if (x == 0) x = 1;
  final out = [h >> 24, (h >> 16) & 255, (h >> 8) & 255, h & 255];
  for (final b in bytes) {
    x = (x ^ (x << 13)) & _m;
    x ^= x >> 17;
    x = (x ^ (x << 5)) & _m;
    out.add(b ^ (x & 255));
  }
  return '/api/h/${path.startsWith('/api/v1/auth/') ? 'a/' : ''}${base64Url.encode(out).replaceAll('=', '')}';
}
