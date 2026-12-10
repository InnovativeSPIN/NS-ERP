import 'package:dio/dio.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

import 'api.dart';
import 'config.dart';

/// Uploads are served only to signed-in users, so a browser link would be
/// refused. Download with the session token, then open in the phone's viewer.
Future<void> openProtectedFile(String path) async {
  final dir = await getTemporaryDirectory();
  final name = path.split('/').last;
  final target = '${dir.path}/$name';
  await Dio().download(
    AppConfig.fileUrl(path),
    target,
    options: Options(headers: {'Authorization': 'Bearer ${TokenStore.cached ?? await TokenStore.token()}'}),
  );
  final r = await OpenFilex.open(target);
  if (r.type != ResultType.done) {
    throw ApiException(r.message.isEmpty ? 'No app found to open this file' : r.message);
  }
}
