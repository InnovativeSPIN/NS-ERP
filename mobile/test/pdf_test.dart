import 'package:flutter_test/flutter_test.dart';
import 'package:ns_erp/core/resource.dart';
import 'package:ns_erp/features/staff/leave_form_pdf.dart';
import 'package:ns_erp/features/staff/timetable_sheet.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  // the server puts each proof after its form by these counts
  test('several leave forms report how many pages each one takes', () async {
    Map form(int hours) => {
          'form': {
            'id': 1, 'kind': 'cl', 'from_date': '2026-12-28', 'to_date': '2026-12-28', 'createdAt': '2026-12-23T10:00:00Z',
            'details': {'purpose': 'x', 'days': 1, 'alternates': [for (var i = 0; i < hours; i++) {'date': '2026-12-28', 'period': 'I', 'className': 'II IT', 'faculty': 'A', 'signedAt': '23-12-2026, 10:06 pm'}]},
          },
          'applicant': {}, 'signatures': {},
          'summary': {'clYear': 0, 'clThisMonth': 1, 'overallCl': 0, 'lopYear': 0},
        };
    final pages = <int>[];
    final bytes = await staffFormsPdf([form(3), form(60), form(0)], pages);
    expect(pages.first, 1);
    expect(pages.last, 1);
    expect(pages[1], greaterThan(1));
    expect(RegExp(r'/Type\s*/Page\b').allMatches(String.fromCharCodes(bytes)).length, pages.reduce((a, b) => a + b));
  });

  test('a timetable sheet with free hours becomes a PDF', () async {
    final bytes = await timetableSheetPdf({
      'title': 'Individual Time Table (Class Wise)', 'year': '2026-2027',
      'info': [[['Department', 'IT'], ['Year/Semester', 'II/IV']], [['Room No.', ''], ['', '']]],
      'columns': [
        {'label': 'I', 'start': '9:30 AM', 'end': '10:25 AM'},
        {'gap': 'BREAK', 'time': '10:25 AM - 10:45 AM'},
        {'label': 'II', 'start': '10:45 AM', 'end': '11:40 AM'},
      ],
      'rows': [{'day': 'Monday', 'cells': [{'text': '', 'span': 1}, {'gap': true, 'span': 1}, {'text': 'TN', 'span': 1}]}],
      'subjects': {'head': ['Sub. Code', 'Sub. Title', 'Acronym', 'Class'], 'groups': []},
      'notes': [], 'signs': ['HOD'], 'letterhead': ['a', 'b'], 'formBox': [['Page', '1']],
    });
    expect(String.fromCharCodes(bytes.take(5)), '%PDF-');
  });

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
