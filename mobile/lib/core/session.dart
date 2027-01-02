import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'api.dart';
import 'push.dart';

class AppUser {
  final dynamic id;
  final String name;
  final String email;
  final String role;
  final String? avatar;
  final String? rollNo;
  final String? department;
  final int? year;
  final int? semester;
  final bool mustChangePassword;
  final bool placement;
  /// Non-teaching staff: only the dashboard and leave management
  final bool supportStaff;
  /// Staff who also review and publish internal marks.
  final bool marksOfficer;

  const AppUser({
    required this.id,
    required this.name,
    required this.email,
    required this.role,
    this.avatar,
    this.rollNo,
    this.department,
    this.year,
    this.semester,
    this.mustChangePassword = false,
    this.placement = false,
    this.supportStaff = false,
    this.marksOfficer = false,
  });

  bool get isStudent => role == 'student';
  // the website gives these two offices the super admin's pages
  bool get isSuperAdmin => RegExp(r'^super[-_ ]?admin$').hasMatch(role) || role == 'placement_cell_admin' || role == 'research_development_admin';
  bool get isFaculty => role == 'faculty';
  bool get isHod => role == 'department-admin';
  bool get isLeaveAdmin => role == 'leave-admin';
  bool get isPrincipal => const ['executiveadmin', 'executive-admin', 'executive', 'principal', 'vice-principal', 'secretary'].contains(role);
  /// The vice principal's office looks but does not change anything.
  bool get isReadOnlyPrincipal => role == 'vice-principal' || role == 'secretary';
  bool get isAcademic => role == 'academicadmin' || role == 'academic';
  bool get isExamCell => RegExp(r'^exam[-_ ]?cell[-_ ]?admin$').hasMatch(role);

  factory AppUser.fromJson(Map<String, dynamic> j) {
    final dept = j['department'];
    return AppUser(
      id: j['id'],
      name: (j['name'] ?? '').toString(),
      email: (j['email'] ?? '').toString(),
      role: (j['role'] is Map ? j['role']['role_name'] : j['role'] ?? '')
          .toString()
          .toLowerCase(),
      avatar: j['avatar']?.toString(),
      rollNo: j['rollNo']?.toString(),
      department: dept is Map
          ? (dept['short_name'] ?? dept['full_name'])?.toString()
          : dept?.toString(),
      year: int.tryParse('${j['year']}'),
      semester: int.tryParse('${j['semester']}'),
      mustChangePassword: j['mustChangePassword'] == true,
      placement: j['is_placement_coordinator'] == true || j['is_placement_coordinator'] == 1,
      supportStaff: j['staff_type'] == 'non_teaching' || j['office_only'] == true,
      marksOfficer: j['marks_officer'] == true,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'email': email,
        'role': role,
        'avatar': avatar,
        'rollNo': rollNo,
        'department': department,
        'year': year,
        'semester': semester,
        'mustChangePassword': mustChangePassword,
        'is_placement_coordinator': placement,
        'staff_type': supportStaff ? 'non_teaching' : null,
        'marks_officer': marksOfficer,
      };

  AppUser copyWith({String? avatar, bool clearAvatar = false, bool? mustChangePassword}) => AppUser(
        id: id,
        name: name,
        email: email,
        role: role,
        avatar: clearAvatar ? null : avatar ?? this.avatar,
        rollNo: rollNo,
        department: department,
        year: year,
        semester: semester,
        mustChangePassword: mustChangePassword ?? this.mustChangePassword,
        placement: placement,
        supportStaff: supportStaff,
      );
}

class SessionState {
  final AppUser? user;
  final bool restoring;

  /// The Principal / Vice Principal is looking at their own staff panel.
  final bool teaching;
  const SessionState({this.user, this.restoring = true, this.teaching = false});
}

class SessionNotifier extends Notifier<SessionState> {
  @override
  SessionState build() {
    Api.instance.onSessionEnded = () => state = const SessionState(restoring: false);
    _restore();
    return const SessionState();
  }

  Future<void> _restore() async {
    final token = await TokenStore.token();
    final raw = await TokenStore.userJson();
    if (token == null || raw == null) {
      state = const SessionState(restoring: false);
      return;
    }
    try {
      state = SessionState(
          user: AppUser.fromJson(jsonDecode(raw) as Map<String, dynamic>),
          restoring: false,
          teaching: await TokenStore.office() != null);
      PushService.instance.register();
    } catch (_) {
      await TokenStore.clear();
      state = const SessionState(restoring: false);
    }
  }

  Future<void> login(String identifier, String password) async {
    final body = await Api.instance.post('/auth/login', data: {
      'email': identifier.trim().toLowerCase(),
      'password': password.trim(),
    });
    if (body is! Map || body['success'] != true || body['user'] == null) {
      throw ApiException((body is Map ? body['error'] : null)?.toString() ??
          'Invalid credentials');
    }
    final user = AppUser.fromJson(Map<String, dynamic>.from(body['user'] as Map));
    await TokenStore.save(body['token'] as String, jsonEncode(user.toJson()));
    state = SessionState(user: user, restoring: false);
    PushService.instance.register();
  }

  Future<void> enterTeaching() async {
    final office = jsonEncode({'token': await TokenStore.token(), 'user': await TokenStore.userJson()});
    final body = await Api.instance.post('/auth/teaching-view');
    final user = AppUser.fromJson(Map<String, dynamic>.from(body['user'] as Map));
    await TokenStore.setOffice(office);
    await TokenStore.save(body['token'] as String, jsonEncode(user.toJson()));
    state = SessionState(user: user, restoring: false, teaching: true);
  }

  Future<void> exitTeaching() async {
    final raw = await TokenStore.office();
    if (raw == null) return;
    final office = jsonDecode(raw) as Map<String, dynamic>;
    await TokenStore.setOffice(null);
    await TokenStore.save(office['token'] as String, office['user'] as String);
    state = SessionState(
        user: AppUser.fromJson(jsonDecode(office['user'] as String) as Map<String, dynamic>), restoring: false);
  }

  Future<void> logout() async {
    await PushService.instance.unregister();
    try {
      await Api.instance.post('/auth/logout');
    } catch (_) {}
    await TokenStore.clear();
    state = const SessionState(restoring: false);
  }

  /// After a password change the server issues a replacement token.
  Future<void> passwordChanged(String newToken) async {
    final u = state.user?.copyWith(mustChangePassword: false);
    if (u == null) return TokenStore.setToken(newToken);
    // saved with the token: otherwise the next launch asks for a new password again
    await TokenStore.save(newToken, jsonEncode(u.toJson()));
    state = SessionState(user: u, restoring: false);
  }

  void updateAvatar(String? avatar) {
    final u = state.user;
    if (u == null) return;
    final next = u.copyWith(avatar: avatar, clearAvatar: avatar == null || avatar.isEmpty);
    state = SessionState(user: next, restoring: false, teaching: state.teaching);
    TokenStore.token().then((t) {
      if (t != null) TokenStore.save(t, jsonEncode(next.toJson()));
    });
  }
}

final sessionProvider =
    NotifierProvider<SessionNotifier, SessionState>(SessionNotifier.new);
