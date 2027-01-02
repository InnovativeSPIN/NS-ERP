import 'dart:typed_data';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:dio/io.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'api_hash.dart';
import 'config.dart';

const _tokenKey = 'auth_token';
const _userKey = 'auth_user';

/// Token + cached user, kept in the Android keystore-backed secure storage.
class TokenStore {
  static const _s = FlutterSecureStorage();
  /// In-memory copy so widgets (image loaders) can read the token synchronously.
  static String? cached;
  // the keystore is slow on many phones and this runs before every request, so it is read once
  static Future<String?> token() async => cached ??= await _s.read(key: _tokenKey);
  static Future<String?> userJson() => _s.read(key: _userKey);
  static Future<void> save(String token, String userJson) async {
    cached = token;
    await _s.write(key: _tokenKey, value: token);
    await _s.write(key: _userKey, value: userJson);
  }

  static Future<void> setToken(String token) {
    cached = token;
    return _s.write(key: _tokenKey, value: token);
  }
  // the office sign-in kept aside while the Principal / Vice Principal is in "My Teaching"
  static const _officeKey = 'office_session';
  static Future<String?> office() => _s.read(key: _officeKey);
  static Future<void> setOffice(String? value) =>
      value == null ? _s.delete(key: _officeKey) : _s.write(key: _officeKey, value: value);

  static Future<void> clear() async {
    cached = null;
    await _s.delete(key: _officeKey);
    await _s.delete(key: _tokenKey);
    await _s.delete(key: _userKey);
  }
}

class ApiException implements Exception {
  final String message;
  final int? status;
  ApiException(this.message, [this.status]);
  @override
  String toString() => message;
}

/// Called when the server ends the session (signed in elsewhere / expired).
typedef SessionEndedCallback = void Function();

/// Only the code of an address goes over the network; the rest of the app works with the readable one.
class _HashedAddresses extends IOHttpClientAdapter {
  _HashedAddresses({super.createHttpClient});

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? requestStream, Future<void>? cancelFuture) {
    final u = options.uri;
    if (!u.path.startsWith('/api/v1/')) return super.fetch(options, requestStream, cancelFuture);
    final code = hashApi(u.hasQuery ? '${u.path}?${u.query}' : u.path);
    return super.fetch(options.copyWith(path: '${u.origin}$code', queryParameters: {}), requestStream, cancelFuture);
  }
}

class Api {
  Api._() {
    dio = Dio(BaseOptions(
      baseUrl: AppConfig.apiBase,
      connectTimeout: const Duration(seconds: 15),
      receiveTimeout: const Duration(seconds: 30),
      headers: {'Accept': 'application/json'},
    ));
    // dio drops an idle connection after 3 s, so almost every tap paid for a new TLS handshake
    // (the server keeps connections open for 75 s)
    dio.httpClientAdapter = _HashedAddresses(createHttpClient: () => HttpClient()..idleTimeout = const Duration(seconds: 50));
    dio.interceptors.add(InterceptorsWrapper(
      onRequest: (o, h) async {
        final t = await TokenStore.token();
        if (t != null && !o.headers.containsKey('Authorization')) {
          o.headers['Authorization'] = 'Bearer $t';
        }
        h.next(o);
      },
      onError: (e, h) async {
        final r = e.response;
        if (r?.statusCode == 401 && r?.headers.value('x-session-ended') != null) {
          await TokenStore.clear();
          onSessionEnded?.call();
        }
        h.next(e);
      },
    ));
  }

  static final Api instance = Api._();
  late final Dio dio;
  SessionEndedCallback? onSessionEnded;

  /// Returns the decoded JSON body, throwing [ApiException] with the server's
  /// own message on failure.
  Future<dynamic> _run(Future<Response> Function() call) async {
    try {
      final r = await call();
      return r.data;
    } on DioException catch (e) {
      final d = e.response?.data;
      String msg = 'Something went wrong. Please try again.';
      if (d is Map && (d['error'] ?? d['message']) != null) {
        msg = (d['error'] ?? d['message']).toString();
      } else if (e.type == DioExceptionType.connectionError ||
          e.type == DioExceptionType.connectionTimeout) {
        msg = 'Cannot reach the server. Check your internet connection.';
      }
      throw ApiException(msg, e.response?.statusCode);
    }
  }

  Future<dynamic> get(String path, {Map<String, dynamic>? query}) =>
      _run(() => dio.get(path, queryParameters: query));
  Future<dynamic> post(String path, {Object? data, void Function(int sent, int total)? onSend}) => _run(() => dio.post(path, data: data, onSendProgress: onSend));
  Future<dynamic> put(String path, {Object? data}) => _run(() => dio.put(path, data: data));
  Future<dynamic> patch(String path, {Object? data}) => _run(() => dio.patch(path, data: data));
  Future<dynamic> delete(String path, {Object? data}) => _run(() => dio.delete(path, data: data));
  Future<dynamic> postForm(String path, FormData form, {void Function(int sent, int total)? onSend}) => _run(() => dio.post(path, data: form, onSendProgress: onSend));

  /// `data` payload of the standard `{success, data}` envelope.
  Future<dynamic> data(String path, {Map<String, dynamic>? query}) async {
    final body = await get(path, query: query);
    return body is Map ? body['data'] : body;
  }
}
