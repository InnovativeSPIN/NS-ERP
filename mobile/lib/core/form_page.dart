import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import 'theme.dart';
import 'widgets.dart';

enum FieldKind { text, multiline, date, choice, file }

class Field {
  final String key, label;
  final FieldKind kind;
  final List<String> options;
  final bool required;

  /// A choice that is narrowed by another choice: [allow] is asked with that field's value.
  final String? dependsOn;
  final bool Function(String other, String option)? allow;
  const Field(this.key, this.label,
      {this.kind = FieldKind.text, this.options = const [], this.required = false, this.dependsOn, this.allow});
}

/// One form screen for every "add / edit" job. [onSave] gets the typed values
/// (dates as yyyy-MM-dd) and any picked files; throw to keep the form open.
class FormPage extends StatefulWidget {
  final String title;
  final List<Field> fields;
  final Map<String, dynamic> initial;
  final Future<void> Function(Map<String, String> values, Map<String, PlatformFile> files) onSave;
  const FormPage(
      {super.key, required this.title, required this.fields, this.initial = const {}, required this.onSave});

  /// Opens the form; true when something was saved.
  static Future<bool> open(BuildContext context, FormPage page) async =>
      await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => page)) ?? false;

  @override
  State<FormPage> createState() => _FormPageState();
}

class _FormPageState extends State<FormPage> {
  final _form = GlobalKey<FormState>();
  final _text = <String, TextEditingController>{};
  final _files = <String, PlatformFile>{};
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    for (final f in widget.fields) {
      if (f.kind == FieldKind.file) continue;
      var v = '${widget.initial[f.key] ?? ''}';
      if (f.kind == FieldKind.date && v.length > 10) v = v.substring(0, 10);
      _text[f.key] = TextEditingController(text: v);
    }
  }

  @override
  void dispose() {
    for (final c in _text.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await widget.onSave({for (final e in _text.entries) e.key: e.value.text.trim()}, _files);
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showSnack(context, '$e', error: true);
      }
    }
  }

  String? _check(Field f, String? v) =>
      f.required && (v ?? '').trim().isEmpty ? '${f.label} is required' : null;

  Widget _field(Field f) {
    final label = f.required ? '${f.label} *' : f.label;
    if (f.kind == FieldKind.file) {
      return OutlinedButton.icon(
        icon: const Icon(Icons.attach_file),
        label: Text(_files[f.key]?.name ?? label, overflow: TextOverflow.ellipsis),
        onPressed: () async {
          final r = await FilePicker.pickFiles(
              type: FileType.custom, allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'csv']);
          if (r.isNotEmpty) setState(() => _files[f.key] = r.first);
        },
      );
    }
    final c = _text[f.key]!;
    if (f.kind == FieldKind.choice) {
      // keep a value saved earlier even if it is no longer in the list
      final other = _text[f.dependsOn]?.text ?? '';
      final options = f.dependsOn != null
          ? [for (final o in f.options) if (f.allow!(other, o)) o]
          : [...f.options, if (c.text.isNotEmpty && !f.options.contains(c.text)) c.text];
      if (f.dependsOn != null && !options.contains(c.text)) c.text = '';
      return DropdownButtonFormField<String>(
        key: ValueKey('${f.key}|$other'),
        initialValue: c.text.isEmpty ? null : c.text,
        isExpanded: true,
        decoration: InputDecoration(labelText: label),
        items: [
          for (final o in options)
            DropdownMenuItem(
                value: o, child: Text('${o[0].toUpperCase()}${o.substring(1)}'.replaceAll('_', ' ')))
        ],
        onChanged: (v) {
          c.text = v ?? '';
          if (widget.fields.any((x) => x.dependsOn == f.key)) setState(() {});
        },
        validator: (v) => _check(f, v),
      );
    }
    final isDate = f.kind == FieldKind.date;
    return TextFormField(
      controller: c,
      readOnly: isDate,
      maxLines: f.kind == FieldKind.multiline ? 4 : 1,
      decoration: InputDecoration(
          labelText: label,
          suffixIcon: isDate ? const Icon(Icons.calendar_today, size: 18) : null),
      onTap: !isDate
          ? null
          : () async {
              final d = await showDatePicker(
                  context: context,
                  initialDate: DateTime.tryParse(c.text) ?? DateTime.now(),
                  firstDate: DateTime(1950),
                  lastDate: DateTime(2100));
              if (d != null) c.text = DateFormat('yyyy-MM-dd').format(d);
            },
      validator: (v) => _check(f, v),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: Form(
          key: _form,
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (final f in widget.fields) Padding(padding: const EdgeInsets.only(bottom: 14), child: _field(f)),
              FilledButton(
                onPressed: _busy ? null : _save,
                child: _busy
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5, color: AppColors.beige))
                    : const Text('Save'),
              ),
            ]),
          ),
        ),
      );
}
