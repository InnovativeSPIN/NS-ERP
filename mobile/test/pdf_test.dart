import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/resource.dart';

void main() {
  test('a server reply becomes a real PDF with one table per list', () async {
    final reply = {
      'summary': {'students': 12, 'passRate': 90},
      'rows': [
        {'id': 1, 'name': 'A • B – C', 'score': null},
        {'id': 2, 'name': 'தமிழ்', 'score': 4},
      ],
    };
    final s = pdfSections(reply);
    expect(s.map((x) => x.$1), ['Summary', 'Rows']);
    expect(s.last.$2, ['Name', 'Score']); // ids stay out
    final bytes = await buildPdf('Report', reply);
    expect(String.fromCharCodes(bytes.take(5)), '%PDF-');
  });
}
