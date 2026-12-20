import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'api.dart';
import 'config.dart';
import 'theme.dart';

/// Renders an [AsyncValue] with a spinner, an error card with retry, and
/// pull-to-refresh. Every data screen in the app goes through this.
class AsyncBody<T> extends StatelessWidget {
  final AsyncValue<T> value;
  final Future<void> Function() onRefresh;
  final Widget Function(T data) builder;
  const AsyncBody({super.key, required this.value, required this.onRefresh, required this.builder});

  @override
  Widget build(BuildContext context) {
    return value.when(
      loading: () => const Center(child: CircularProgressIndicator(color: AppColors.maroon)),
      error: (e, _) => RefreshIndicator(
        onRefresh: onRefresh,
        child: ListView(children: [
          SizedBox(
            height: MediaQuery.sizeOf(context).height * 0.5,
            child: Center(
              child: Padding(
                padding: const EdgeInsets.all(32),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(Icons.cloud_off_outlined, size: 48, color: AppColors.muted),
                  const SizedBox(height: 12),
                  Text('$e', textAlign: TextAlign.center, style: const TextStyle(color: AppColors.muted)),
                  const SizedBox(height: 16),
                  OutlinedButton.icon(
                      onPressed: onRefresh, icon: const Icon(Icons.refresh), label: const Text('Try again')),
                ]),
              ),
            ),
          ),
        ]),
      ),
      data: (d) => RefreshIndicator(color: AppColors.maroon, onRefresh: onRefresh, child: builder(d)),
    );
  }
}

extension ReloadX on WidgetRef {
  /// Pull-to-refresh helper: reloads a provider and waits, ignoring errors
  /// (the screen shows them itself).
  Future<void> reload<T>(FutureProvider<T> p) async {
    try {
      invalidate(p);
      await read(p.future);
    } catch (_) {}
  }
}

class EmptyState extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? subtitle;
  const EmptyState({super.key, required this.icon, required this.title, this.subtitle});
  @override
  Widget build(BuildContext context) => ListView(children: [
        SizedBox(
          height: MediaQuery.sizeOf(context).height * 0.5,
          child: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Icon(icon, size: 56, color: AppColors.gold),
              const SizedBox(height: 12),
              Text(title,
                  style: const TextStyle(
                      fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.maroon)),
              if (subtitle != null) ...[
                const SizedBox(height: 4),
                Text(subtitle!, style: const TextStyle(color: AppColors.muted)),
              ],
            ]),
          ),
        ),
      ]);
}

class SectionCard extends StatelessWidget {
  final String? title;
  final String? subtitle;
  final IconData? icon;
  final Widget child;
  final EdgeInsetsGeometry padding;
  const SectionCard(
      {super.key,
      this.title,
      this.subtitle,
      this.icon,
      required this.child,
      this.padding = const EdgeInsets.all(16)});

  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: padding,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (title != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Row(children: [
                  if (icon != null)
                    Container(
                      padding: const EdgeInsets.all(8),
                      margin: const EdgeInsets.only(right: 10),
                      decoration: BoxDecoration(
                          color: AppColors.beigeLight, borderRadius: BorderRadius.circular(10)),
                      child: Icon(icon, size: 18, color: AppColors.maroon),
                    ),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(title!,
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                      if (subtitle != null)
                        Text(subtitle!,
                            style: const TextStyle(fontSize: 12, color: AppColors.muted)),
                    ]),
                  ),
                ]),
              ),
            child,
          ]),
        ),
      );
}

class StatTile extends StatelessWidget {
  final String label, value;
  final IconData icon;
  final bool filled;
  const StatTile(
      {super.key, required this.label, required this.value, required this.icon, this.filled = false});
  @override
  Widget build(BuildContext context) {
    final fg = filled ? Colors.white : AppColors.maroon;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: filled ? AppColors.maroon : Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.maroon.withValues(alpha: 0.06)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, size: 20, color: filled ? AppColors.beige : AppColors.gold),
        const Spacer(),
        // shrinks to fit: a register number must show in full
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(value, maxLines: 1, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: fg)),
        ),
        const SizedBox(height: 2),
        Text(label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 12, color: filled ? Colors.white70 : AppColors.muted)),
      ]),
    );
  }
}

class StatusChip extends StatelessWidget {
  final String status;
  const StatusChip(this.status, {super.key});
  @override
  Widget build(BuildContext context) {
    final s = status.toLowerCase();
    Color c = AppColors.warning;
    if (['approved', 'present', 'pass', 'resolved', 'accepted'].contains(s)) c = AppColors.success;
    if (['rejected', 'absent', 'fail', 'cancelled', 'withdrawn'].contains(s)) c = AppColors.danger;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
          color: c.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(20)),
      child: Text(status.isEmpty ? '-' : '${status[0].toUpperCase()}${status.substring(1)}',
          style: TextStyle(color: c, fontSize: 11, fontWeight: FontWeight.w700)),
    );
  }
}

class UserAvatar extends StatelessWidget {
  final String? path;
  final String name;
  final double size;
  const UserAvatar({super.key, this.path, required this.name, this.size = 44});
  @override
  Widget build(BuildContext context) {
    final initials = name.trim().isEmpty
        ? '?'
        : name.trim().split(RegExp(r'\s+')).where((w) => !RegExp(r'^(mr|mrs|ms|miss|dr|prof)\.?$', caseSensitive: false).hasMatch(w)).take(2).map((w) => w[0].toUpperCase()).join();
    final fallback = CircleAvatar(
        radius: size / 2,
        backgroundColor: AppColors.beige,
        child: Text(initials,
            style: TextStyle(
                color: AppColors.maroon, fontWeight: FontWeight.w800, fontSize: size / 2.8)));
    if (path == null || path!.isEmpty) return fallback;
    return ClipOval(
      child: CachedNetworkImage(
        imageUrl: AppConfig.fileUrl(path),
        httpHeaders: {if (TokenStore.cached != null) 'Authorization': 'Bearer ${TokenStore.cached}'},
        cacheKey: path,
        width: size,
        height: size,
        fit: BoxFit.cover,
        placeholder: (_, __) => fallback,
        errorWidget: (_, __, ___) => fallback,
      ),
    );
  }
}

void showSnack(BuildContext context, String msg, {bool error = false}) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(
      content: Text(msg),
      backgroundColor: error ? AppColors.danger : AppColors.maroon,
      behavior: SnackBarBehavior.floating,
    ));
}

/// Approved cover falling on [day] (e.g. "Monday"), from /timetable-display/changes.
List<Map<String, dynamic>> changesOn(List<Map<String, dynamic>> changes, String day) => [
      for (final c in changes)
        if (const ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][DateTime.parse('${c['date']}').weekday - 1] == day) c
    ];

/// "12 Jan: Kumar takes this hour"
Widget changeLine(Map<String, dynamic> c) {
  final d = DateTime.parse('${c['date']}');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return Text('${d.day} ${months[d.month - 1]}: ${c['mine'] == true ? 'you take this hour' : '${c['substitute']} takes this hour'}',
      style: const TextStyle(color: Color(0xFF92400E), fontWeight: FontWeight.w700, fontSize: 13));
}
