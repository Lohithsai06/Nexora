import 'dart:math';
import 'package:intl/intl.dart';

String formatBytes(int bytes) {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  final idx = min(units.length - 1, (log(bytes) / log(1024)).floor());
  final value = bytes / pow(1024, idx);
  return '${value.toStringAsFixed(value >= 10 || idx == 0 ? 0 : 1)} ${units[idx]}';
}

String formatDuration(int seconds) {
  if (seconds <= 0) return '00:00';
  final mins = (seconds ~/ 60).toString().padLeft(2, '0');
  final secs = (seconds % 60).toString().padLeft(2, '0');
  return '$mins:$secs';
}

String formatTimeShort(String? iso) {
  if (iso == null || iso.isEmpty) return '';
  final dt = DateTime.tryParse(iso)?.toLocal();
  if (dt == null) return '';
  final now = DateTime.now();
  if (dt.year == now.year && dt.month == now.month && dt.day == now.day) {
    return DateFormat('h:mm a').format(dt);
  }
  return DateFormat('MMM d').format(dt);
}

String formatRelative(String? iso) {
  if (iso == null || iso.isEmpty) return 'Never';
  final dt = DateTime.tryParse(iso)?.toLocal();
  if (dt == null) return '';
  final diff = DateTime.now().difference(dt);
  if (diff.inSeconds < 15) return 'Just now';
  if (diff.inMinutes < 1) return '${diff.inSeconds}s ago';
  if (diff.inHours < 1) return '${diff.inMinutes}m ago';
  if (diff.inDays < 1) return '${diff.inHours}h ago';
  return DateFormat('MMM d').format(dt);
}
