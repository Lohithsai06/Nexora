import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../core/utils/formatters.dart';
import '../../models/models.dart';
import '../../providers/app_provider.dart';
import '../../shared/widgets/avatar_badge.dart';
import 'call_screen.dart';

class CallsScreen extends StatefulWidget {
  const CallsScreen({super.key});

  @override
  State<CallsScreen> createState() => _CallsScreenState();
}

class _CallsScreenState extends State<CallsScreen> {
  List<CallRecordModel> _calls = [];
  String _filter = 'all';
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final list = await context.read<AppProvider>().api.getCalls(type: _filter);
      if (mounted) {
        setState(() {
          _calls = list;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _callBack(CallRecordModel c) async {
    final provider = context.read<AppProvider>();
    final selfId = provider.userId.isNotEmpty ? provider.userId : provider.deviceId;
    final peerId = c.callerId == selfId ? c.receiverId : c.callerId;
    final peerName = c.callerId == selfId ? c.receiverName : c.callerName;
    if (peerId.isEmpty) return;

    final ok = await provider.startCall(
      peerId: peerId,
      peerName: peerName,
      isVideo: c.type == 'video',
    );
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CallScreen()));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Call History')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Row(
              children: [
                for (final f in ['all', 'voice', 'video', 'missed']) ...[
                  ChoiceChip(
                    label: Text(f[0].toUpperCase() + f.substring(1)),
                    selected: _filter == f,
                    selectedColor: NexoraTheme.primaryGreen,
                    labelStyle: TextStyle(
                      color: _filter == f ? Colors.white : NexoraTheme.textPrimary,
                      fontWeight: FontWeight.w600,
                      fontSize: 12,
                    ),
                    onSelected: (_) {
                      setState(() => _filter = f);
                      _load();
                    },
                  ),
                  const SizedBox(width: 8),
                ],
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator(color: NexoraTheme.primaryGreen))
                : _calls.isEmpty
                    ? const Center(
                        child: Text(
                          'No call history available.',
                          style: TextStyle(color: NexoraTheme.textSecondary),
                        ),
                      )
                    : RefreshIndicator(
                        color: NexoraTheme.primaryGreen,
                        onRefresh: _load,
                        child: ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _calls.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 8),
                          itemBuilder: (_, i) {
                            final c = _calls[i];
                            final isMissed = c.status == 'missed' || c.status == 'rejected';
                            return Card(
                              child: ListTile(
                                leading: AvatarBadge(name: c.callerName),
                                title: Text(
                                  '${c.callerName} → ${c.receiverName}',
                                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                                ),
                                subtitle: Text(
                                  '${c.type.toUpperCase()} • ${formatDuration(c.duration)} • ${formatRelative(c.createdAt)}',
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: isMissed ? NexoraTheme.dangerRed : NexoraTheme.textSecondary,
                                  ),
                                ),
                                trailing: IconButton(
                                  icon: Icon(
                                    c.type == 'video' ? Icons.videocam_rounded : Icons.call_rounded,
                                    color: NexoraTheme.primaryGreen,
                                  ),
                                  onPressed: () => _callBack(c),
                                ),
                              ),
                            );
                          },
                        ),
                      ),
          ),
        ],
      ),
    );
  }
}
