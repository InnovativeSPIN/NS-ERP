// The college timetable sheet (NAC/TLP-06a): Word, Excel and PDF, the same sheet the website gives.
// The server builds the sheet; Word and Excel come from it ready made, the PDF is drawn here.
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../core/api.dart';
import '../../core/resource.dart' show saveFileAs;
import '../../core/widgets.dart';

// the built-in PDF fonts only hold Latin letters
String _t(dynamic v) => '${v ?? ''}'.replaceAll(RegExp('[–—]'), '-').replaceAll(RegExp(r'[^\x20-\x7E\xA0-\xFF\n]'), '?');

const _page = PdfPageFormat.a4;
const _margin = 28.0;
const _width = 595.28 - 2 * _margin;

pw.Widget _box(double w, double h, pw.Widget? child, {double x = 0, double y = 0}) =>
    pw.Positioned(left: x, top: y, child: pw.Container(width: w, height: h, alignment: pw.Alignment.center, decoration: pw.BoxDecoration(border: pw.Border.all(width: 0.6)), child: child));

pw.Widget _text(String s, {double size = 9, bool bold = false, pw.TextAlign align = pw.TextAlign.center}) =>
    pw.Text(_t(s), textAlign: align, style: pw.TextStyle(fontSize: size, fontWeight: bold ? pw.FontWeight.bold : null));

/// [sheet] is what `/timetable-display/report/:kind/:id/sheet` returns.
Future<Uint8List> timetableSheetPdf(Map sheet) async {
  final header = pw.MemoryImage((await rootBundle.load('assets/college-header.jpg')).buffer.asUint8List());
  final columns = [for (final c in sheet['columns'] as List) c as Map];
  final rows = [for (final r in sheet['rows'] as List) r as Map];
  const dayW = 52.0, gapW = 22.0, headH = 36.0, rowH = 32.0;
  final gaps = columns.where((c) => c['gap'] != null).length;
  final hourW = (_width - dayW - gaps * gapW) / (columns.length - gaps);
  final xs = <double>[];
  var x = dayW;
  for (final c in columns) {
    xs.add(x);
    x += c['gap'] != null ? gapW : hourW;
  }

  final cells = <pw.Widget>[
    _box(dayW, headH, pw.Stack(children: [
      pw.Positioned(right: 3, top: 3, child: _text('PERIOD', size: 7, bold: true)),
      pw.Positioned(left: 3, bottom: 3, child: _text('DAY', size: 7, bold: true)),
    ])),
  ];
  for (var i = 0; i < columns.length; i++) {
    final c = columns[i];
    final gap = c['gap'] != null;
    cells.add(_box(gap ? gapW : hourW, headH, gap ? null : pw.Column(mainAxisAlignment: pw.MainAxisAlignment.center, children: [
      _text('${c['label']}', size: 9, bold: true),
      _text('${c['start']} -', size: 6.5, bold: true),
      _text('${c['end']}', size: 6.5, bold: true),
    ]), x: xs[i]));
  }
  for (var r = 0; r < rows.length; r++) {
    final y = headH + r * rowH;
    cells.add(_box(dayW, rowH, _text('${rows[r]['day']}', bold: true), y: y));
    var col = 0;
    for (final c in rows[r]['cells'] as List) {
      final span = (c['span'] as num).toInt();
      // the text wraps inside the box and shrinks until it fits
      if (c['gap'] != true) {
        cells.add(_box(hourW * span, rowH, pw.Padding(padding: const pw.EdgeInsets.all(1.5), child: pw.FittedBox(fit: pw.BoxFit.scaleDown, child: pw.SizedBox(width: hourW * span - 3, child: _text('${c['text'] ?? ''}')))), x: xs[col], y: y));
      }
      col += span;
    }
  }
  for (var i = 0; i < columns.length; i++) {
    if (columns[i]['gap'] == null) continue;
    cells.add(_box(gapW, rows.length * rowH, pw.Transform.rotateBox(angle: math.pi / 2, child: _text('${columns[i]['gap']} ${columns[i]['time']}', size: 7, bold: true)), x: xs[i], y: headH));
  }

  final subjects = sheet['subjects'] as Map;
  const flex = [24, 70, 24, 72];
  pw.Widget line(List cellsOf, {bool bold = false}) => pw.Row(children: [
        for (var i = 0; i < 4; i++)
          pw.Expanded(
            flex: flex[i],
            child: pw.Container(
              padding: const pw.EdgeInsets.all(3),
              decoration: pw.BoxDecoration(border: pw.Border.all(width: 0.5)),
              child: _text('${cellsOf[i]}', size: 8.5, bold: bold, align: i == 1 || i == 3 ? pw.TextAlign.left : pw.TextAlign.center),
            ),
          ),
      ]);

  final signs = [for (final s in sheet['signs'] as List) '$s'];
  final doc = pw.Document(theme: pw.ThemeData.withFont(base: pw.Font.times(), bold: pw.Font.timesBold()));
  doc.addPage(pw.MultiPage(
    pageFormat: _page,
    margin: const pw.EdgeInsets.fromLTRB(_margin, 20, _margin, 24),
    build: (_) => [
      pw.Image(header, width: _width),
      pw.SizedBox(height: 3),
      pw.Table(border: pw.TableBorder.all(width: 0.5), children: [
        pw.TableRow(children: [for (final t in ['Format No. NAC/TLP-06a', 'Rev. No. 01', 'Date 01-07-2024', 'Page 7 of 13']) pw.Padding(padding: const pw.EdgeInsets.all(3), child: _text(t, size: 8))]),
      ]),
      pw.SizedBox(height: 8),
      pw.Center(child: _text('${sheet['title']}', size: 13, bold: true)),
      pw.SizedBox(height: 3),
      pw.Center(child: _text('${sheet['year']}', size: 10.5, bold: true)),
      pw.SizedBox(height: 4),
      for (final pair in sheet['info'] as List)
        pw.Padding(
          padding: const pw.EdgeInsets.only(bottom: 3, left: 8),
          child: pw.Row(children: [
            pw.Expanded(child: _text(pair[0][0] == '' ? '' : '${pair[0][0]} : ${pair[0][1]}', size: 10, bold: true, align: pw.TextAlign.left)),
            pw.Expanded(child: _text(pair[1][0] == '' ? '' : '${pair[1][0]} : ${pair[1][1]}', size: 10, bold: true, align: pw.TextAlign.left)),
          ]),
        ),
      pw.SizedBox(height: 6),
      pw.SizedBox(width: _width, height: headH + rows.length * rowH, child: pw.Stack(children: cells)),
      pw.SizedBox(height: 10),
      line([for (final h in subjects['head'] as List) h], bold: true),
      for (final g in subjects['groups'] as List) ...[
        pw.Container(width: _width, padding: const pw.EdgeInsets.all(3), decoration: pw.BoxDecoration(border: pw.Border.all(width: 0.5)), child: _text('${g['title']}', size: 8.5, bold: true)),
        for (final r in g['rows'] as List) line(r as List),
      ],
      pw.SizedBox(height: 8),
      for (final n in sheet['notes'] as List) pw.Padding(padding: const pw.EdgeInsets.only(bottom: 3), child: _text('$n', size: 10, align: pw.TextAlign.left)),
      pw.SizedBox(height: 46),
      pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceAround, children: [for (final s in signs) _text(s, size: 10, bold: true)]),
    ],
  ));
  return doc.save();
}

/// Asks PDF, Word or Excel, then saves the timetable sheet of [kind] ('class' or 'faculty') with this [id] ('me' too).
Future<void> downloadTimetableSheet(BuildContext context, String kind, Object id) async {
  final format = await showModalBottomSheet<String>(
    context: context,
    builder: (c) => SafeArea(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        const Padding(padding: EdgeInsets.all(16), child: Text('Download timetable as', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800))),
        ListTile(leading: const Icon(Icons.picture_as_pdf_outlined), title: const Text('PDF'), onTap: () => Navigator.pop(c, 'pdf')),
        ListTile(leading: const Icon(Icons.description_outlined), title: const Text('Word'), onTap: () => Navigator.pop(c, 'docx')),
        ListTile(leading: const Icon(Icons.table_chart_outlined), title: const Text('Excel'), onTap: () => Navigator.pop(c, 'xlsx')),
      ]),
    ),
  );
  if (format == null || !context.mounted) return;
  try {
    final base = '/timetable-display/report/$kind/$id';
    if (format == 'pdf') {
      final sheet = Map<String, dynamic>.from(await Api.instance.data('$base/sheet') as Map);
      final bytes = await timetableSheetPdf(sheet);
      if (context.mounted) await saveFileAs(context, '${'${sheet['fileName']}'.replaceAll(RegExp(r'[^\w .()-]+'), '_')}.pdf', bytes);
    } else {
      final r = await Api.instance.dio.get<List<int>>('$base/file', queryParameters: {'format': format}, options: Options(responseType: ResponseType.bytes));
      final name = RegExp(r'filename="?([^";]+)').firstMatch(r.headers.value('content-disposition') ?? '')?[1] ?? 'timetable.$format';
      if (context.mounted) await saveFileAs(context, name, Uint8List.fromList(r.data!));
    }
  } on DioException catch (e) {
    if (context.mounted) showSnack(context, e.response?.statusCode == 404 ? 'This timetable has no periods yet' : 'Could not download the timetable', error: true);
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
  }
}
