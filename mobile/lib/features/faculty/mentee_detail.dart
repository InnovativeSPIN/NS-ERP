/// One mentee, with every tab the website's mentor view has: basic, personal, parents and
/// siblings, reference, photos, academics, records and activities. All editable like there.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api.dart';
import '../../core/files.dart';
import '../../core/form_page.dart';
import '../../core/resource.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

Json _m(dynamic v) => v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};

const _blood = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const _basicFields = [
  Field('natureOfResidence', 'Nature of residence', kind: FieldKind.choice, options: ['Hosteller', 'Day Scholar', 'Other']),
];
const _personalFields = [
  Field('dob', 'Date of birth', kind: FieldKind.date),
  Field('bloodGroup', 'Blood group', kind: FieldKind.choice, options: _blood),
  Field('motherTongue', 'Mother tongue'),
  Field('email', 'Email'),
  Field('linkedin', 'LinkedIn'),
  Field('mobile', 'Mobile'),
  Field('alternateMobile', 'Alternate mobile'),
  Field('address', 'Address', kind: FieldKind.multiline),
  Field('city', 'City'),
  Field('state', 'State'),
  Field('pincode', 'Pincode'),
  Field('nationality', 'Nationality'),
  Field('religion', 'Religion'),
  Field('category', 'Category'),
  Field('aadharNumber', 'Aadhar number'),
];
const _parentFields = [
  Field('fatherName', "Father's name"),
  Field('fatherOccupation', "Father's occupation"),
  Field('fatherPhone', "Father's phone"),
  Field('motherName', "Mother's name"),
  Field('motherOccupation', "Mother's occupation"),
  Field('motherPhone', "Mother's phone"),
];
const _referenceFields = [
  Field('name', 'Name'),
  Field('phone', 'Phone'),
  Field('address', 'Address'),
  Field('occupation', 'Occupation'),
];
const _academicFields = [Field('cgpa', 'CGPA'), Field('attendance', 'Attendance'), Field('arrears', 'Arrears')];

const _siblingInputs = [
  In('name', 'Name', required: true),
  In('age', 'Age'),
  In('phone', 'Phone'),
  In('email', 'Email'),
  In('schoolCollege', 'School / College'),
  In('classOrCourse', 'Class / Course'),
  In('occupation', 'Occupation'),
];
const _recordInputs = [
  In('name', 'Record name', required: true),
  In('issuedBy', 'Issued by'),
  In('date', 'Date', kind: FieldKind.date),
];
const _sportInputs = [
  In('name', 'Sport', required: true),
  In('level', 'Level'),
  In('achievement', 'Achievement'),
  In('year', 'Year'),
];
const _eventInputs = [
  In('name', 'Event', required: true),
  In('type', 'Type'),
  In('role', 'Role'),
  In('year', 'Year'),
];

class MenteeDetailPage extends ConsumerStatefulWidget {
  final String id;
  const MenteeDetailPage(this.id, {super.key});
  @override
  ConsumerState<MenteeDetailPage> createState() => _State();
}

class _State extends ConsumerState<MenteeDetailPage> {
  /// The full record: the family photo and the siblings the student entered are only here.
  Json _full = {};

  @override
  void initState() {
    super.initState();
    Api.instance.data('/faculty/mentorship/student/${widget.id}').then((d) {
      if (mounted) setState(() => _full = _m(d));
    }).catchError((_) {});
  }

  Future<void> _put(Json body) async {
    await Api.instance.put('/faculty/mentorship/student/${widget.id}', data: body);
    ref.invalidate(menteesProvider);
  }

  /// A fixed set of fields; only what changed is sent (an emptied field is cleared).
  Future<void> _editFields(String title, List<Field> fields, Json values, {String prefix = ''}) => FormPage.open(
        context,
        FormPage(
          title: title,
          fields: fields,
          initial: values,
          onSave: (v, _) async {
            final changed = {
              for (final e in v.entries)
                if (e.value != '${values[e.key] ?? ''}') '$prefix${e.key}': e.value,
            };
            if (changed.isNotEmpty) await _put(changed);
          },
        ),
      );

  Widget _row(String k, dynamic v) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(width: 120, child: Text(k, style: const TextStyle(color: AppColors.muted, fontSize: 13))),
          Expanded(child: Text('${v == null || '$v'.isEmpty ? '-' : v}', style: const TextStyle(fontWeight: FontWeight.w600))),
          if ('${v ?? ''}'.isNotEmpty && (k.contains('hone') || k.contains('obile')))
            InkWell(
              onTap: () => launchUrl(Uri.parse('tel:$v')),
              child: const Padding(padding: EdgeInsets.only(left: 8), child: Icon(Icons.call, size: 20, color: AppColors.maroon)),
            ),
        ]),
      );

  Widget _section(String title, IconData icon, List<Field> fields, Json values, {String prefix = '', List<(String, dynamic)>? rows}) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: SectionCard(
          title: title,
          icon: icon,
          child: Column(children: [
            for (final (k, v) in rows ?? [for (final f in fields) (f.label, values[f.key])]) _row(k, v),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                onPressed: () => _editFields(title, fields, values, prefix: prefix),
                icon: const Icon(Icons.edit_outlined, size: 16),
                label: const Text('Edit'),
              ),
            ),
          ]),
        ),
      );

  /// A list with add, edit and remove; [save] stores the whole new list.
  Widget _list(String title, String one, IconData icon, List<Json> rows, List<In> inputs, String line, Future<void> Function(List<Json>) save) {
    Future<void> edit([int? i]) => askAndSend(
          context,
          one,
          inputs,
          (typed) => save([for (var k = 0; k < rows.length; k++) k == i ? {...rows[k], for (final f in inputs) f.key: typed[f.key] ?? ''} : rows[k], if (i == null) {'id': '${DateTime.now().millisecondsSinceEpoch}', ...typed}]),
          initial: i == null ? const {} : rows[i],
        );
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: SectionCard(
        title: '$title (${rows.length})',
        icon: icon,
        child: Column(children: [
          for (var i = 0; i < rows.length; i++)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(fill('{name}', rows[i]), style: const TextStyle(fontWeight: FontWeight.w600)),
              subtitle: Text(fillLine(line, rows[i])),
              onTap: () => edit(i),
              trailing: IconButton(
                tooltip: 'Remove',
                icon: const Icon(Icons.delete_outline),
                onPressed: () async {
                  if (!await confirmDialog(context, 'Remove this ${one.toLowerCase()}?')) return;
                  try {
                    await save([...rows]..removeAt(i));
                  } on ApiException catch (e) {
                    if (mounted) showSnack(context, e.message, error: true);
                  }
                },
              ),
            ),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton.icon(onPressed: edit, icon: const Icon(Icons.add, size: 16), label: Text('Add ${one.toLowerCase()}')),
          ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Student Profile')),
        body: AsyncBody(
          value: ref.watch(menteesProvider),
          onRefresh: () => ref.reload(menteesProvider),
          builder: (all) {
            final s = all.where((e) => '${e['id']}' == widget.id).firstOrNull;
            if (s == null) return const EmptyState(icon: Icons.person_off_outlined, title: 'Student not found');
            final b = _m(s['basicInfo']), p = _m(s['personalInfo']), a = _m(s['academicInfo']), f = _m(s['parentInfo']);
            final reference = _m(s['referenceInfo']);
            final extra = _m(s['extraCurricular']);
            final sports = asRows(extra['sports']), events = asRows(extra['events']);
            final bio = _m(_full['bio']);
            final photo = '${_m(s['photos'])['studentPhoto'] ?? ''}';
            final familyPhoto = '${bio['familyPhoto'] ?? ''}';
            final ownSiblings = asRows(_m(bio['parentInfo'])['siblings']);
            return ListView(padding: const EdgeInsets.all(16), children: [
              Center(child: UserAvatar(path: photo.isEmpty ? null : photo, name: '${b['name']}', size: 96)),
              const SizedBox(height: 8),
              Center(child: Text('${b['name']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800))),
              Center(child: Text('${b['department']}  •  ${b['year']} Year  •  Sem ${b['semester']}', style: const TextStyle(color: AppColors.muted))),
              if (familyPhoto.isNotEmpty)
                Center(
                  child: TextButton.icon(
                    icon: const Icon(Icons.family_restroom_outlined, size: 18),
                    label: const Text('View family photo'),
                    onPressed: () => openProtectedFile(familyPhoto).catchError((Object e) {
                      if (context.mounted) showSnack(context, '$e', error: true);
                    }),
                  ),
                ),
              const SizedBox(height: 12),
              _section('Academics', Icons.school_outlined, _academicFields, a),
              _section('Basic Information', Icons.badge_outlined, _basicFields, b, rows: [
                ('Admission number', b['admissionNumber']),
                ('Roll number', b['rollNumber']),
                ('Register number', b['registerNumber']),
                ('Batch', b['batch']),
                ('Residence', b['natureOfResidence']),
              ]),
              _section('Personal Information', Icons.person_outline, _personalFields, p, rows: [
                ('Gender', p['gender']),
                for (final x in _personalFields) (x.label, p[x.key]),
              ]),
              _section("Parents' Information", Icons.family_restroom_outlined, _parentFields, f),
              _list('Siblings', 'Sibling', Icons.group_outlined, asRows(f['siblings']), _siblingInputs,
                  'Age {age} • {schoolCollege} • {classOrCourse} • {occupation} • {phone} • {email}', (rows) => _put({'siblings': rows})),
              if (ownSiblings.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: SectionCard(
                    title: 'Siblings entered by the student',
                    icon: Icons.group_outlined,
                    child: Column(children: [
                      for (final x in ownSiblings) _row(fill('{name}', x), fillLine('Age {age} • {education} • {phone}', x)),
                    ]),
                  ),
                ),
              _section('Reference Information', Icons.contact_page_outlined, _referenceFields, reference, prefix: 'ref_'),
              _list('Records', 'Record', Icons.folder_outlined, asRows(s['records']), _recordInputs, '{issuedBy} • {date}',
                  (rows) => _put({'records': rows})),
              _list('Sports', 'Sport', Icons.sports_outlined, sports, _sportInputs, '{level} • {achievement} • {year}',
                  (rows) => _put({'extraCurricular': {'sports': rows, 'events': events}})),
              _list('Events', 'Event', Icons.event_outlined, events, _eventInputs, '{type} • {role} • {year}',
                  (rows) => _put({'extraCurricular': {'sports': sports, 'events': rows}})),
            ]);
          },
        ),
      );
}
