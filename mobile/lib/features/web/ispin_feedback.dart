/// What people told ispin, for the Super Admin.
library;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../core/api.dart';

class IspinFeedbackPage extends StatefulWidget {
  const IspinFeedbackPage({super.key});
  @override
  State<IspinFeedbackPage> createState() => _IspinFeedbackPageState();
}

class _IspinFeedbackPageState extends State<IspinFeedbackPage> {
  static const _faces = ['😡', '🙁', '😐', '🙂', '😍'];
  late Future<List> _rows = _load();

  Future<List> _load() async => ((await Api.instance.get('/ispin/feedback')) as Map)['data'] as List;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Feedback')),
        body: RefreshIndicator(
          onRefresh: () {
            setState(() => _rows = _load());
            return _rows;
          },
          child: FutureBuilder<List>(
            future: _rows,
            builder: (_, snap) {
              if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
              if (snap.hasError) return ListView(padding: const EdgeInsets.all(24), children: [Text('${snap.error}')]);
              final rows = snap.data!;
              if (rows.isEmpty) return ListView(padding: const EdgeInsets.all(24), children: const [Text('No feedback yet.')]);
              return ListView.builder(
                padding: const EdgeInsets.all(12),
                itemCount: rows.length,
                itemBuilder: (_, i) {
                  final f = rows[i] as Map;
                  final when = DateTime.tryParse('${f['createdAt']}')?.toLocal();
                  return Card(
                    child: ListTile(
                      leading: Text(_faces[(f['rating'] as int) - 1], style: const TextStyle(fontSize: 28)),
                      title: Text('${f['name']}'),
                      subtitle: Text([
                        if ('${f['message']}'.isNotEmpty) '${f['message']}',
                        [f['user_role'], f['department'], f['platform'], if (when != null) DateFormat('d MMM, h:mm a').format(when)].whereType<String>().join(' · '),
                      ].join('\n')),
                    ),
                  );
                },
              );
            },
          ),
        ),
      );
}
