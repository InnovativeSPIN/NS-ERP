// The website's short form of a subject: "Data Structures Laboratory" -> "DS LAB" (frontend/src/utils/shortName.js).
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'api.dart';

const _small = {'and', 'of', 'the', 'for', 'to', 'in', 'on', 'with', 'a', 'an'};
final _lab = RegExp(r'\b(laboratory|practicals?|lab)\b', caseSensitive: false);
final _roman = RegExp(r'^(i|ii|iii|iv|v|vi)$', caseSensitive: false);

String abbreviate(String name) {
  final words = name.replaceAll(_lab, ' ').split(RegExp(r'[^A-Za-z0-9]+')).where((w) => w.isNotEmpty && !_small.contains(w.toLowerCase())).toList();
  if (words.isEmpty) return name.trim().toUpperCase();
  var main = words.length == 1 ? words[0].substring(0, words[0].length < 4 ? words[0].length : 4) : '';
  if (words.length > 1) {
    for (var i = 0; i < words.length; i++) {
      main += i > 0 && _roman.hasMatch(words[i]) ? ' ${words[i]}' : words[i][0];
    }
  }
  return '$main${_lab.hasMatch(name) ? ' LAB' : ''}'.toUpperCase();
}

/// Short names the super admin typed, by subject code.
final shortNamesProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  try {
    final data = await Api.instance.data('/subjects/short-names');
    return data is Map ? Map<String, dynamic>.from(data) : {};
  } on ApiException {
    return {};
  }
});

String shortName(Map<String, dynamic> typed, dynamic code, dynamic name) => '${typed['$code'] ?? abbreviate('${name ?? code ?? ''}')}';
