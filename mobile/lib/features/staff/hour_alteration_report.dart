import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../core/api.dart';
import '../../core/resource.dart' show saveFileAs, withCollegeHeader;
import '../../core/theme.dart';
import '../../core/widgets.dart';

const _statuses = ['Waiting for staff', 'Waiting for approval', 'Approved', 'Declined by staff', 'Rejected', 'Cancelled'];

String _day(dynamic iso) => '$iso'.length < 10 ? '$iso' : '$iso'.substring(0, 10).split('-').reversed.join('-');
String _clock(dynamic t) {
  final p = '${t ?? ''}'.split(':');
  if (p.length < 2) return '';
  var h = int.tryParse(p[0]) ?? 0;
  if (h < 7) h += 12;
  return '${h % 12 == 0 ? 12 : h % 12}:${p[1]} ${h < 12 ? 'AM' : 'PM'}';
}

/// Every hour handed from one staff member to another: who to whom, which day, hour and class.
/// For the HOD (own department), the principal, the vice principal and the Super Admin.
class HourAlterationReportPage extends StatefulWidget {
  const HourAlterationReportPage({super.key});
  @override
  State<HourAlterationReportPage> createState() => _State();
}

class _State extends State<HourAlterationReportPage> {
  final _from = TextEditingController(), _to = TextEditingController();
  final _fromStaff = TextEditingController(), _toStaff = TextEditingController();
  DateTime? _fromDate, _toDate;
  String? _status, _classId, _department;
  List<Map<String, dynamic>> _rows = [], _classes = [], _departments = [];
  int _total = 0, _page = 1;
  bool _busy = true, _filters = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load(1);
  }

  @override
  void dispose() {
    for (final c in [_from, _to, _fromStaff, _toStaff]) {
      c.dispose();
    }
    super.dispose();
  }

  String _iso(DateTime d) => DateFormat('yyyy-MM-dd').format(d);

  Map<String, dynamic> _query(int page) => {
        if (_fromDate != null) 'from': _iso(_fromDate!),
        if (_toDate != null) 'to': _iso(_toDate!),
        if (_fromStaff.text.trim().isNotEmpty) 'from_staff': _fromStaff.text.trim(),
        if (_toStaff.text.trim().isNotEmpty) 'to_staff': _toStaff.text.trim(),
        if (_status != null) 'status': _status,
        if (_classId != null) 'class_id': _classId,
        if (_department != null) 'department_id': _department,
        'page': page,
      };

  List<Map<String, dynamic>> _list(dynamic v) => [for (final e in (v as List? ?? const [])) Map<String, dynamic>.from(e as Map)];

  Future<void> _load(int page) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final d = Map<String, dynamic>.from(await Api.instance.data('/hour-alteration-report', query: _query(page)) as Map);
      final options = d['options'] as Map? ?? const {};
      if (!mounted) return;
      setState(() {
        _rows = page == 1 ? _list(d['rows']) : [..._rows, ..._list(d['rows'])];
        _total = (d['total'] as num).toInt();
        _page = page;
        _classes = _list(options['classes']);
        _departments = _list(options['departments']);
        _busy = false;
      });
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = e.message;
        });
      }
    }
  }

  Future<void> _pick(bool from) async {
    final now = DateTime.now();
    final d = await showDatePicker(context: context, initialDate: (from ? _fromDate : _toDate) ?? now, firstDate: DateTime(now.year - 3), lastDate: DateTime(now.year + 2));
    if (d == null) return;
    setState(() {
      if (from) {
        _fromDate = d;
        _from.text = _day(_iso(d));
      } else {
        _toDate = d;
        _to.text = _day(_iso(d));
      }
    });
  }

  void _clear() {
    for (final c in [_from, _to, _fromStaff, _toStaff]) {
      c.clear();
    }
    _fromDate = _toDate = null;
    _status = _classId = _department = null;
    _load(1);
  }

  Future<void> _download(String as) async {
    final all = <Map<String, dynamic>>[];
    try {
      for (var p = 1; p <= 50; p++) {
        final d = Map<String, dynamic>.from(await Api.instance.data('/hour-alteration-report', query: _query(p)) as Map);
        all.addAll(_list(d['rows']));
        if (all.length >= (d['total'] as num)) break;
      }
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
      return;
    }
    if (all.isEmpty) return;
    const head = ['Date', 'Day', 'Hour', 'Time', 'Class', 'Subject', 'From staff', 'To staff', 'Department', 'Reason', 'Status'];
    final table = [for (final r in all) [_day(r['date']), r['day'], r['hour'], '${_clock(r['start'])} - ${_clock(r['end'])}', r['className'], r['subject'], r['fromStaff'], r['toStaff'], r['department'], r['reason'], r['status']].map((v) => '${v ?? ''}').toList()];
    if (as == 'pdf') {
      // the built-in PDF fonts only hold Latin letters
      String t(String v) => v.replaceAll(RegExp(r'[^\x20-\x7E\xA0-\xFF]'), '?');
      final header = pw.MemoryImage((await rootBundle.load('assets/college-header.jpg')).buffer.asUint8List());
      final doc = pw.Document();
      pw.Widget cell(String v, {bool bold = false}) => pw.Padding(padding: const pw.EdgeInsets.all(2), child: pw.Text(t(v), style: pw.TextStyle(fontSize: 7, fontWeight: bold ? pw.FontWeight.bold : null)));
      doc.addPage(pw.MultiPage(
        pageFormat: PdfPageFormat.a4.landscape,
        margin: const pw.EdgeInsets.all(20),
        build: (_) => [
          pw.Center(child: pw.Image(header, height: 60)),
          pw.SizedBox(height: 6),
          pw.Center(child: pw.Text('Hour Alteration Report', style: pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold))),
          pw.SizedBox(height: 6),
          pw.Table(
            border: pw.TableBorder.all(width: 0.4),
            columnWidths: {for (var i = 0; i < head.length; i++) i: const pw.FlexColumnWidth(1)},
            children: [
              pw.TableRow(children: [for (final h in head) cell(h, bold: true)]),
              for (final r in table) pw.TableRow(children: [for (final v in r) cell(v)]),
            ],
          ),
        ],
      ));
      if (mounted) await saveFileAs(context, 'hour-alterations.pdf', await doc.save());
      return;
    }
    String q(dynamic v) => '"${'${v ?? ''}'.replaceAll('"', '""')}"';
    final csv = [head.join(','), for (final r in table) r.map(q).join(',')].join('\r\n');
    if (mounted) await saveFileAs(context, 'hour-alterations.csv', Uint8List.fromList(utf8.encode(withCollegeHeader(csv))));
  }

  Color _tone(String s) => switch (s) {
        'Approved' => Colors.green.shade700,
        'Waiting for staff' => Colors.orange.shade800,
        'Waiting for approval' => Colors.blue.shade700,
        'Cancelled' => Colors.grey.shade700,
        _ => AppColors.danger,
      };

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Hour Alteration Report'), actions: [
          IconButton(tooltip: 'Filters', icon: Icon(_filters ? Icons.filter_alt : Icons.filter_alt_outlined), onPressed: () => setState(() => _filters = !_filters)),
          PopupMenuButton<String>(
            tooltip: 'Download',
            enabled: _total > 0,
            icon: const Icon(Icons.download_outlined),
            onSelected: _download,
            itemBuilder: (_) => const [PopupMenuItem(value: 'pdf', child: Text('PDF')), PopupMenuItem(value: 'csv', child: Text('Excel'))],
          ),
        ]),
        body: RefreshIndicator(
          onRefresh: () => _load(1),
          child: ListView(padding: const EdgeInsets.all(16), children: [
            if (_filters) _filterCard(),
            if (_error != null) Padding(padding: const EdgeInsets.all(24), child: Text(_error!, style: const TextStyle(color: AppColors.danger))),
            Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_busy && _rows.isEmpty ? 'Loading...' : '$_total hour alteration(s)', style: const TextStyle(color: AppColors.muted))),
            if (!_busy && _rows.isEmpty && _error == null) const Padding(padding: EdgeInsets.only(top: 40), child: Center(child: Text('No hour alterations match these filters.'))),
            for (final r in _rows)
              SectionCard(
                title: '${r['fromStaff']}  →  ${r['toStaff']}',
                subtitle: '${_day(r['date'])} (${r['day']})  •  Hour ${r['hour']}  ${_clock(r['start'])} - ${_clock(r['end'])}',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${r['className']}  •  ${r['subject']}'),
                  Text('${r['reason']}${'${r['department'] ?? ''}'.isEmpty ? '' : '  •  ${r['department']}'}', style: const TextStyle(color: AppColors.muted, fontSize: 13)),
                  const SizedBox(height: 4),
                  Text('${r['status']}', style: TextStyle(fontWeight: FontWeight.w700, color: _tone('${r['status']}'))),
                ]),
              ),
            if (_rows.length < _total) Center(child: TextButton(onPressed: _busy ? null : () => _load(_page + 1), child: Text(_busy ? 'Loading...' : 'Load more'))),
          ]),
        ),
      );

  Widget _filterCard() => Card(
        margin: const EdgeInsets.only(bottom: 12),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(children: [
            Row(children: [
              Expanded(child: TextField(controller: _from, readOnly: true, onTap: () => _pick(true), decoration: const InputDecoration(labelText: 'From date', suffixIcon: Icon(Icons.calendar_today_outlined, size: 18)))),
              const SizedBox(width: 8),
              Expanded(child: TextField(controller: _to, readOnly: true, onTap: () => _pick(false), decoration: const InputDecoration(labelText: 'To date', suffixIcon: Icon(Icons.calendar_today_outlined, size: 18)))),
            ]),
            TextField(controller: _fromStaff, decoration: const InputDecoration(labelText: 'From staff (name)')),
            TextField(controller: _toStaff, decoration: const InputDecoration(labelText: 'To staff (name)')),
            const SizedBox(height: 4),
            DropdownButtonFormField<String?>(
              isExpanded: true,
              initialValue: _status,
              decoration: const InputDecoration(labelText: 'Status'),
              items: [const DropdownMenuItem(value: null, child: Text('Any status')), for (final s in _statuses) DropdownMenuItem(value: s, child: Text(s))],
              onChanged: (v) => setState(() => _status = v),
            ),
            DropdownButtonFormField<String?>(
              isExpanded: true,
              initialValue: _classId,
              decoration: const InputDecoration(labelText: 'Class'),
              items: [const DropdownMenuItem(value: null, child: Text('All classes')), for (final c in _classes) DropdownMenuItem(value: '${c['id']}', child: Text('${c['name']}'))],
              onChanged: (v) => setState(() => _classId = v),
            ),
            if (_departments.isNotEmpty)
              DropdownButtonFormField<String?>(
                isExpanded: true,
                initialValue: _department,
                decoration: const InputDecoration(labelText: 'Department'),
                items: [const DropdownMenuItem(value: null, child: Text('All departments')), for (final d in _departments) DropdownMenuItem(value: '${d['id']}', child: Text('${d['name']}'))],
                onChanged: (v) => setState(() => _department = v),
              ),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(child: FilledButton(onPressed: () => _load(1), child: const Text('Search'))),
              const SizedBox(width: 8),
              OutlinedButton(onPressed: _clear, child: const Text('Clear')),
            ]),
          ]),
        ),
      );
}
