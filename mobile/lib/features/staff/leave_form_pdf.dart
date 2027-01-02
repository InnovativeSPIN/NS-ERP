// The college's staff leave, on-duty and permission forms, filled in: the same PDF the website makes.
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

const _blue = PdfColor.fromInt(0xFF1E50A0);
const _titles = {'cl': 'STAFF LEAVE FORM', 'od': 'STAFF ON-DUTY FORM', 'permission': 'Staff Permission Form'};
const _formats = {'cl': ['NSP / LF - 01', '01.07.2024'], 'od': ['NSP / ON - 01', '01.07.2024'], 'permission': ['NSP / MPF - 01', '11.07.2024']};

// the built-in PDF fonts only hold Latin letters
String _t(dynamic v) => '${v ?? ''}'.replaceAll(RegExp('[–—]'), '-').replaceAll(RegExp(r'[^\x20-\x7E\xA0-\xFF\n]'), '?');
String _day(dynamic iso) => '$iso'.length < 10 ? '$iso' : '$iso'.substring(0, 10).split('-').reversed.join('-');
String _n(dynamic v) => v is num && v == v.roundToDouble() ? '${v.toInt()}' : '${v ?? ''}';
String _part(dynamic p) => p == null || p['days'] == 0 ? '' : '${_n(p['days'])} day${p['days'] > 1 ? 's' : ''}: ${(p['dates'] as List).map(_day).join(', ')}';

pw.Widget _cell(dynamic v, {bool bold = false, pw.Alignment align = pw.Alignment.centerLeft}) => pw.Container(
    alignment: align,
    padding: const pw.EdgeInsets.all(4),
    child: pw.Text(_t(v), style: pw.TextStyle(fontSize: 9, fontWeight: bold ? pw.FontWeight.bold : null, color: bold ? _blue : PdfColors.black)));

/// A ruled table. A cell that is already a widget is used as it is; [bold] says which cells are labels.
pw.Widget _grid(List<List<dynamic>> rows, {List<double>? widths, bool Function(int row, int column)? bold}) => pw.Table(
      border: pw.TableBorder.all(color: _blue, width: 0.7),
      defaultVerticalAlignment: pw.TableCellVerticalAlignment.middle,
      columnWidths: widths == null ? null : {for (var i = 0; i < widths.length; i++) i: pw.FlexColumnWidth(widths[i])},
      children: [
        for (var r = 0; r < rows.length; r++)
          pw.TableRow(children: [for (var c = 0; c < rows[r].length; c++) rows[r][c] is pw.Widget ? rows[r][c] as pw.Widget : _cell(rows[r][c], bold: bold?.call(r, c) ?? false)]),
      ],
    );

/// The signature picture where there is one, then who approved and when.
pw.Widget _signed(dynamic at, dynamic by, dynamic image) => pw.Column(mainAxisSize: pw.MainAxisSize.min, children: [
      if (at != null && image != null) pw.SizedBox(height: 22, child: pw.Image(pw.MemoryImage(base64Decode('$image'.split(',').last)), fit: pw.BoxFit.contain)),
      if (at != null && '${by ?? ''}'.isNotEmpty) pw.Text(_t(by), textAlign: pw.TextAlign.center, style: const pw.TextStyle(fontSize: 6.5)),
      if (at != null) pw.Text(_t(at), style: const pw.TextStyle(fontSize: 6.5)),
    ]);

pw.Widget _heading(String text) => pw.Container(
    decoration: pw.BoxDecoration(border: pw.Border.all(color: _blue, width: 0.7)), alignment: pw.Alignment.center, child: _cell(text, bold: true));

/// Signature boxes, three in a row: the name and time above each label.
pw.Widget _signs(List<List<(String, dynamic)>> rows, [Map images = const {}]) => _grid([
      for (final row in rows)
        [
          for (final (label, signed) in row)
            pw.Container(
              height: 58,
              padding: const pw.EdgeInsets.all(3),
              child: pw.Column(mainAxisAlignment: pw.MainAxisAlignment.end, children: [
                _signed(signed?['at'], signed?['by'], images[label]),
                pw.Text(label, style: pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold, color: _blue)),
              ]),
            ),
        ],
    ], widths: [for (var i = 0; i < rows.first.length; i++) 1]);

/// [data] is what `/staff-leave/forms/:id` returns.
Future<Uint8List> staffFormPdf(Map data) => staffFormsPdf([data]);

/// Several forms in one file, each starting on its own page. [pages] is filled with how many each one took.
Future<Uint8List> staffFormsPdf(List<Map> forms, [List<int>? pages]) async {
  final doc = pw.Document();
  for (final data in forms) {
    final before = doc.document.pdfPageList.pages.length;
    await _addForm(doc, data);
    pages?.add(doc.document.pdfPageList.pages.length - before);
  }
  return doc.save();
}

Future<void> _addForm(pw.Document doc, Map data) async {
  final t = data['signed'] as Map? ?? const {};
  final form = data['form'] as Map, who = data['applicant'] as Map, sum = data['summary'] as Map;
  final d = form['details'] as Map, split = form['split'] as Map?, kind = '${form['kind']}';
  final alternates = d['alternates'] as List? ?? const [], works = d['departmentWork'] as List? ?? const [];
  final dates = form['from_date'] == form['to_date'] ? _day(form['from_date']) : '${_day(form['from_date'])} to ${_day(form['to_date'])}';
  final made = DateTime.parse('${form['createdAt']}').toLocal();
  String two(int n) => '$n'.padLeft(2, '0');
  final header = pw.MemoryImage((await rootBundle.load('assets/college-header.jpg')).buffer.asUint8List());
  final principalRow = [('Signature of the Applicant', t['applicant']), ('Principal', t['principal']), ('Secretary', null)];
  String need(String type) => d['leaveType'] == type ? '${_n(d['days'])} day${d['days'] > 1 ? 's' : ''}: $dates' : '';

  final office = data['office'] as Map?;
  doc.addPage(pw.MultiPage(
    pageFormat: PdfPageFormat.a4,
    margin: const pw.EdgeInsets.all(28),
    theme: pw.ThemeData.withFont(base: pw.Font.times(), bold: pw.Font.timesBold()),
    build: (_) => [
      pw.Center(child: pw.Image(header, width: 500)),
      pw.SizedBox(height: 8),
      pw.Center(child: pw.Text(_titles[kind]!, style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold, color: _blue))),
      pw.SizedBox(height: 6),
      _grid([
        ['Format No.', _formats[kind]![0], 'Rev. No.', '01', 'Date', _formats[kind]![1]],
        ['Form No.', form['id'], 'Submitted on', '${two(made.day)}-${two(made.month)}-${made.year}', 'Time of Submission', '${two(made.hour)}:${two(made.minute)}'],
      ], bold: (r, c) => c.isEven),
      if (kind == 'permission') ...[
        _grid([
          ['Name', who['name'], 'Date', _day(form['from_date'])],
          ['Designation', who['designation'], 'Time Out', d['slot'] == 'morning' ? '9.30 AM' : '3.45 PM'],
          ['Department', who['department'], 'Time In', d['slot'] == 'morning' ? '10.30 AM' : '4.45 PM'],
          ['Purpose', d['purpose'], '', ''],
        ], bold: (r, c) => c.isEven),
        _heading('Class Alteration Details'),
        _grid([
          ['Class', 'Period', 'Subject', 'Altered Staff'],
          for (final a in alternates.isEmpty ? [const {}] : alternates) [a['className'], a['period'], a['subject'], a['faculty']],
        ], bold: (r, c) => r == 0),
      ] else ...[
        _grid([
          ['Faculty Code', who['code'], 'Faculty Name', who['name']],
          ['Department', who['department'], 'Designation', who['designation']],
        ], bold: (r, c) => c.isEven),
        if (kind == 'cl') ...[
          _grid([
            ['', 'Leave availed this year (Days)', 'Leave in credit (Days)', 'Leave required (No. of days with date)'],
            ['Casual Leave (CL)', _n(sum['clYear']), _n(sum['overallCl']), _part(split?['cl'])],
            ['Special Leave / Vacation Leave', '', '', need('Special')],
            ['Medical Leave (ML)', '', '', need('ML')],
            ['Loss of Pay (LOP)', _n(sum['lopYear']), '', _part(split?['lop'])],
          ], widths: [3, 2, 2, 4], bold: (r, c) => r == 0 || c == 0),
          _grid([
            ['Reason for Leave : ${d['purpose']}'],
            ['Address with Phone No. While on Leave : ${d['address'] ?? ''}'],
          ]),
        ] else ...[
          _heading('Details of ON-DUTY'),
          _grid([['Date : $dates  (${_n(d['days'])} day${d['days'] > 1 ? 's' : ''})', 'Place : ${d['place'] ?? ''}']]),
          _grid([
            ['Purpose : ${d['purpose']}'],
            ['(For office use Only)\nOD Availed during this Calendar year (Days) : ${_n(sum['odYear'])}\nOD in Credit (Days) :'],
          ]),
        ],
        _heading('Alternate Arrangement for Classes'),
        _grid([
          ['Date', 'Period', 'Class', 'Alternate Faculty Name', 'Signature of Alternate Faculty'],
          for (final a in alternates)
            [
              _day(a['date']), a['period'], a['className'], a['faculty'],
              a['accepted'] == true || a['signedAt'] != null ? 'Approved by ${a['faculty']}' : '',
            ],
          if (alternates.isEmpty) ['', '', '', '', ''],
        ], widths: [2, 1, 2, 3, 3], bold: (r, c) => r == 0),
      ],
      if (works.isNotEmpty) ...[
        _heading('Department Work Alteration'),
        _grid([
          ['Work', 'Description', 'Allocated Staff'],
          for (final w in works) [w['name'], w['description'], w['faculty']],
        ], bold: (r, c) => r == 0),
      ],
      if (kind == 'permission')
        for (final a in alternates)
          if (a['accepted'] == true || a['signedAt'] != null) pw.Text(_t('Period ${a['period']}: Approved by ${a['faculty']}'), style: const pw.TextStyle(fontSize: 7)),
      _signs(data['byPrincipal'] == true
          ? [principalRow]
          : kind == 'permission'
              ? [[('Staff Signature', t['applicant']), ('HOD', t['hod']), if (t['fcse'] != null) ('Head / FCSE', t['fcse']), if (t['vice'] != null) ('Vice Principal', t['vice']), ('Principal', t['principal'])]]
              : [
                  [('Signature of the Applicant', t['applicant']), ('HOD', t['hod']), if (t['fcse'] != null) ('Head / FCSE', t['fcse']), ('Vice Principal', t['vice'])],
                  [('Principal', t['principal']), ('Joint Secretary', null), ('Secretary', null)],
                ], {'HOD': data['signatures']?['hod'], 'Head / FCSE': data['signatures']?['fcse'], 'Vice Principal': data['signatures']?['vice'], 'Principal': data['signatures']?['principal']}),
      // approved by the leave office for whoever had not signed yet
      if (office != null)
        pw.Padding(
          padding: const pw.EdgeInsets.only(top: 6),
          child: pw.Text(_t('Approved by the Leave Office: ${office['by']}, ${office['at']}'), style: pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold)),
        ),
      // days given back after the approval
      if (data['earlyReturn'] case final Map back)
        pw.Padding(
          padding: const pw.EdgeInsets.only(top: 6),
          child: pw.Text(_t('Leave from ${_day(back['from'])} to ${_day(back['to'])} cancelled. Approved by ${back['by']}, ${back['at']}'), style: pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold)),
        ),
    ],
  ));
}

/// The student leave form, as the website prints it. [leaves] are what `/student-leaves/approvals/:id` returns, one page each.
Future<Uint8List> studentLeavePdf(List<Map> leaves) async {
  final doc = pw.Document();
  final header = pw.MemoryImage((await rootBundle.load('assets/college-header.jpg')).buffer.asUint8List());
  String two(int n) => '$n'.padLeft(2, '0');
  String stamp(dynamic v) {
    final d = DateTime.tryParse('$v')?.toLocal();
    return d == null ? '' : '${two(d.day)}-${two(d.month)}-${d.year}, ${two(d.hour)}:${two(d.minute)}';
  }

  for (final d in leaves) {
    final s = d['student'] as Map? ?? const {}, room = d['class'] as Map?;
    final name = '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'.trim();
    final sub = '${d['leaveSubType'] ?? ''}';
    doc.addPage(pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.all(28),
      theme: pw.ThemeData.withFont(base: pw.Font.times(), bold: pw.Font.timesBold()),
      build: (_) => [
        pw.Center(child: pw.Image(header, width: 500)),
        pw.SizedBox(height: 8),
        pw.Center(child: pw.Text('STUDENT LEAVE FORM', style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold, color: _blue))),
        pw.SizedBox(height: 6),
        _grid([
          ['Reference No.', 'LEAVE-${'${d['createdAt']}'.split('-').first}-${d['id']}'],
          ['Submitted On', stamp(d['createdAt'])],
          ['Name', name],
          ['Roll No.', s['rollNumber'] ?? s['studentId']],
          ['Department / Class', [d['departmentName'], '${room?['name'] ?? ''} ${room?['section'] ?? ''}'.trim()].where((x) => '${x ?? ''}'.isNotEmpty).join(' / ')],
          ['Leave Type', '${d['leaveType']}${sub.isEmpty ? '' : ' ($sub)'}'],
          ['From', _day(d['startDate'])],
          ['To', _day(d['endDate'])],
          ['Total Days', _n(num.tryParse('${d['totalDays']}'))],
          ['Reason', d['reason']],
          ['Document', '${d['attachment'] ?? ''}'.isEmpty ? 'None' : 'Attached in the ERP'],
          ['Status', 'APPROVED'],
        ], widths: [3, 7], bold: (r, c) => c == 0),
        pw.SizedBox(height: 14),
        _signs([
          [
            ('Student', {'at': stamp(d['createdAt']), 'by': name}),
            if (d['mentor_id'] != null) ('Mentor', {'at': stamp(d['mentor_approval_date']), 'by': d['mentorApprover']?['Name']}),
            ('Class Incharge', {'at': stamp(d['class_incharge_approval_date']), 'by': d['classInchargeApprover']?['Name']}),
            ('HOD', {'at': stamp(d['department_admin_approval_date']), 'by': d['deptAdminApprover']?['Name']}),
          ],
        ], {'HOD': d['signatures']?['hod']}),
      ],
    ));
  }
  return doc.save();
}
