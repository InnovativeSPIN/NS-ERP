import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api.dart';
import '../../core/form_page.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'data.dart';

Map<String, dynamic> _m(dynamic v) => v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};

class MenteesPage extends ConsumerStatefulWidget {
  const MenteesPage({super.key});
  @override
  ConsumerState<MenteesPage> createState() => _State();
}

class _State extends ConsumerState<MenteesPage> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final list = ref.watch(menteesProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('My Mentees')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: TextField(
            onChanged: (v) => setState(() => _q = v.trim().toLowerCase()),
            decoration: const InputDecoration(hintText: 'Search name or roll number', prefixIcon: Icon(Icons.search)),
          ),
        ),
        Expanded(
          child: AsyncBody(
            value: list,
            onRefresh: () => ref.reload(menteesProvider),
            builder: (all) {
              final rows = all.where((s) {
                final b = _m(s['basicInfo']);
                return '${b['name']} ${b['rollNumber']}'.toLowerCase().contains(_q);
              }).toList();
              if (rows.isEmpty) {
                return const EmptyState(icon: Icons.groups_outlined, title: 'No mentees found');
              }
              return ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: rows.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (_, i) {
                  final s = rows[i];
                  final b = _m(s['basicInfo']);
                  final photo = '${_m(s['photos'])['studentPhoto'] ?? ''}';
                  return Card(
                    child: ListTile(
                      leading: UserAvatar(path: photo.isEmpty ? null : photo, name: '${b['name']}', size: 44),
                      title: Text('${b['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text('${b['rollNumber']}  •  ${b['department']}  •  ${b['year']} yr'),
                      trailing: const Icon(Icons.chevron_right, color: AppColors.muted),
                      onTap: () => _open(context, s),
                    ),
                  );
                },
              );
            },
          ),
        ),
      ]),
    );
  }

  Future<void> _edit(BuildContext context, dynamic id) async {
    final Map<String, dynamic> d;
    try {
      d = _m(await Api.instance.data('/faculty/mentorship/student/$id'));
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
      return;
    }
    if (!context.mounted) return;
    final bio = _m(d['bio']), address = _m(bio['address']), parents = _m(bio['parentInfo']);
    final father = _m(parents['father']), mother = _m(parents['mother']);
    // keys are the ones the update endpoint takes
    final initial = <String, dynamic>{
      'email': d['email'],
      'mobile': d['phone'],
      'dob': bio['dateOfBirth'],
      'bloodGroup': bio['bloodGroup'],
      'alternateMobile': bio['alternatePhone'],
      'address': address['street'],
      'city': address['city'],
      'state': address['state'],
      'pincode': address['pincode'],
      'fatherName': father['name'],
      'fatherPhone': father['phone'],
      'fatherOccupation': father['occupation'],
      'motherName': mother['name'],
      'motherPhone': mother['phone'],
      'motherOccupation': mother['occupation'],
    };
    final saved = await FormPage.open(
      context,
      FormPage(
        title: 'Edit mentee',
        initial: initial,
        fields: const [
          Field('email', 'Email'),
          Field('mobile', 'Mobile'),
          Field('alternateMobile', 'Alternate mobile'),
          Field('dob', 'Date of birth', kind: FieldKind.date),
          Field('bloodGroup', 'Blood group', kind: FieldKind.choice, options: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
          Field('address', 'Address', kind: FieldKind.multiline),
          Field('city', 'City'),
          Field('state', 'State'),
          Field('pincode', 'Pincode'),
          Field('fatherName', "Father's name"),
          Field('fatherPhone', "Father's phone"),
          Field('fatherOccupation', "Father's occupation"),
          Field('motherName', "Mother's name"),
          Field('motherPhone', "Mother's phone"),
          Field('motherOccupation', "Mother's occupation"),
        ],
        onSave: (values, _) => Api.instance.put('/faculty/mentorship/student/$id', data: {
          for (final e in values.entries)
            if (e.value != '${initial[e.key] ?? ''}') e.key: e.value,
        }),
      ),
    );
    if (saved && context.mounted) {
      Navigator.of(context).pop(); // the open sheet shows the old values
      ref.invalidate(menteesProvider);
    }
  }

  void _open(BuildContext context, Map<String, dynamic> s) {
    final b = _m(s['basicInfo']), p = _m(s['personalInfo']), a = _m(s['academicInfo']), f = _m(s['parentInfo']);
    Widget row(String k, dynamic v, {String? call}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 5),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 110, child: Text(k, style: const TextStyle(color: AppColors.muted, fontSize: 13))),
            Expanded(child: Text('${v == null || '$v'.isEmpty ? '-' : v}', style: const TextStyle(fontWeight: FontWeight.w600))),
            if (call != null && '$v'.isNotEmpty)
              InkWell(
                onTap: () => launchUrl(Uri.parse('tel:$call')),
                child: const Padding(padding: EdgeInsets.only(left: 8), child: Icon(Icons.call, size: 20, color: AppColors.maroon)),
              ),
          ]),
        );
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.75,
        maxChildSize: 0.95,
        builder: (_, c) => ListView(controller: c, padding: const EdgeInsets.fromLTRB(20, 0, 20, 24), children: [
          Text('${b['name']}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
          Text('${b['rollNumber']}  •  ${b['department']}  •  Sem ${b['semester']}', style: const TextStyle(color: AppColors.muted)),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => _edit(context, s['id']),
              icon: const Icon(Icons.edit_outlined, size: 16),
              label: const Text('Edit details'),
            ),
          ),
          SizedBox(height: 104, child: Row(children: [
            Expanded(child: StatTile(label: 'CGPA', value: '${a['cgpa']}', icon: Icons.school_outlined)),
            const SizedBox(width: 8),
            Expanded(child: StatTile(label: 'Attendance', value: '${a['attendance']}', icon: Icons.fact_check_outlined)),
            const SizedBox(width: 8),
            Expanded(child: StatTile(label: 'Arrears', value: '${a['arrears']}', icon: Icons.warning_amber_outlined)),
          ])),
          const SizedBox(height: 12),
          SectionCard(title: 'Contact', icon: Icons.contact_phone_outlined, child: Column(children: [
            row('Mobile', p['mobile'], call: '${p['mobile']}'),
            row('Email', p['email']),
            row('Batch', b['batch']),
          ])),
          const SizedBox(height: 12),
          SectionCard(title: 'Parents', icon: Icons.family_restroom_outlined, child: Column(children: [
            row('Father', f['fatherName']),
            row('Father phone', f['fatherPhone'], call: '${f['fatherPhone']}'),
            row('Mother', f['motherName']),
            row('Mother phone', f['motherPhone'], call: '${f['motherPhone']}'),
          ])),
        ]),
      ),
    );
  }
}
