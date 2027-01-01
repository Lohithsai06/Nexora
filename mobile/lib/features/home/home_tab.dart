import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../core/utils/formatters.dart';
import '../../models/models.dart';
import '../../providers/app_provider.dart';
import '../../shared/widgets/avatar_badge.dart';
import '../chats/chat_screen.dart';
import '../files/file_preview_screen.dart';
import '../map/team_map_screen.dart';

class HomeTab extends StatefulWidget {
  final void Function(int tabIndex) onSwitchTab;
  const HomeTab({super.key, required this.onSwitchTab});

  @override
  State<HomeTab> createState() => _HomeTabState();
}

class _HomeTabState extends State<HomeTab> {
  List<ConversationModel> _recentConversations = [];
  List<FileModel> _recentUploads = [];
  List<CallRecordModel> _recentCalls = [];
  bool _loading = true;
  String _error = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = '';
    });
    try {
      final api = context.read<AppProvider>().api;
      final results = await Future.wait([
        api.getConversations(),
        api.getFiles(),
        api.getCalls(),
      ]);
      if (mounted) {
        setState(() {
          _recentConversations = (results[0] as List<ConversationModel>).take(4).toList();
          _recentUploads = (results[1] as List<FileModel>).take(4).toList();
          _recentCalls = (results[2] as List<CallRecordModel>).take(4).toList();
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();

    return RefreshIndicator(
      color: NexoraTheme.primaryGreen,
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Field Operator: ${provider.userName.isNotEmpty ? provider.userName : provider.deviceName}',
            style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 10),

          // Server Connection Status
          Card(
            child: ListTile(
              leading: Icon(
                provider.isSocketConnected ? Icons.wifi_rounded : Icons.wifi_off_rounded,
                color: provider.isSocketConnected ? NexoraTheme.primaryGreen : NexoraTheme.dangerRed,
              ),
              title: Text(
                switch (provider.connectionState) {
                  ServerConnectionState.connected =>
                    provider.isSocketConnected ? 'Connected to NEXORA' : 'Connecting Socket...',
                  ServerConnectionState.discovering => 'Discovering NEXORA server...',
                  ServerConnectionState.reconnecting => 'Network changed. Discovering server...',
                  ServerConnectionState.serverNotFound => 'NEXORA server not found on LAN',
                  ServerConnectionState.authRequired => 'Authentication required',
                },
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
              ),
              subtitle: Text(
                provider.serverUrl.isNotEmpty
                    ? provider.serverUrl.replaceFirst('http://', '')
                    : 'Scanning local network...',
                style: const TextStyle(fontSize: 12),
              ),
              trailing: TextButton(
                onPressed: () async {
                  if (!provider.isSocketConnected) {
                    await provider.rediscoverAndConnect();
                  }
                  await _load();
                },
                child: const Text('Sync', style: TextStyle(color: NexoraTheme.primaryGreen)),
              ),
            ),
          ),

          if (_error.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(_error, style: const TextStyle(color: NexoraTheme.dangerRed, fontSize: 12)),
            ),

          const SizedBox(height: 12),

          // Active / Pending SOS Banner
          if (provider.fieldOps.activeOrPendingSos != null) ...[
            Card(
              color: Colors.red.shade50,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: const BorderSide(color: NexoraTheme.dangerRed, width: 1.5),
              ),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Row(
                          children: [
                            Icon(Icons.sos_rounded, color: NexoraTheme.dangerRed),
                            SizedBox(width: 8),
                            Text('ACTIVE SOS ALERT', style: TextStyle(fontWeight: FontWeight.w900, color: NexoraTheme.dangerRed)),
                          ],
                        ),
                        TextButton(
                          onPressed: () => provider.fieldOps.cancelActiveSos(),
                          child: const Text('Cancel SOS'),
                        ),
                      ],
                    ),
                    Text(
                      provider.fieldOps.activeOrPendingSos!['status'] == 'pending_delivery'
                          ? 'SOS PENDING DELIVERY – CONNECTION UNAVAILABLE (saved locally, will auto-send on reconnect)'
                          : 'Status: ${provider.fieldOps.activeOrPendingSos!['status'].toString().toUpperCase()}',
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
          ],

          // Active Field Operation & Quick Check-In
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Field Operations', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                      ElevatedButton.icon(
                        onPressed: () {
                          Navigator.of(context).push(
                            MaterialPageRoute(builder: (_) => const TeamMapScreen()),
                          );
                        },
                        icon: const Icon(Icons.map_outlined, size: 16),
                        label: const Text('Team Map', style: TextStyle(fontSize: 12)),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: NexoraTheme.primaryGreen,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  if (provider.fieldOps.activeOperation == null)
                    const Text(
                      'No active operation assigned. Location tracking is idle.',
                      style: TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                    )
                  else ...[
                    Text(
                      '${provider.fieldOps.activeOperation!['name']}'
                      '${provider.fieldOps.activeTeam != null ? " • ${provider.fieldOps.activeTeam!['name']}" : ""}',
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'GPS: ${provider.fieldOps.gpsStatus}'
                      '${provider.fieldOps.currentPosition != null ? " (±${provider.fieldOps.currentPosition!.accuracy.round()}m)" : ""}'
                      ' • Queued offline: ${provider.fieldOps.pendingLocations.length}'
                      '${provider.fieldOps.pendingCheckIns.isNotEmpty ? " • Queued status: ${provider.fieldOps.pendingCheckIns.length}" : ""}',
                      style: const TextStyle(fontSize: 11, color: NexoraTheme.textSecondary),
                    ),
                    if (provider.fieldOps.lastSyncedStatus != null) ...[
                      const SizedBox(height: 3),
                      Text(
                        'Last synced status: ${provider.fieldOps.lastSyncedStatus!['label']}'
                        ' (${formatTimeShort(provider.fieldOps.lastSyncedStatus!['timestamp']?.toString() ?? '')})',
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: NexoraTheme.primaryGreen),
                      ),
                    ],
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        _checkInChip(context, provider, 'safe', 'Safe'),
                        _checkInChip(context, provider, 'need_assistance', 'Need Assistance'),
                        _checkInChip(context, provider, 'returning_to_base', 'Returning'),
                        _checkInChip(context, provider, 'at_checkpoint', 'At Checkpoint'),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),

          const SizedBox(height: 16),

          // Recent Messages
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text('Recent Messages', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
              TextButton(onPressed: () => widget.onSwitchTab(1), child: const Text('View All')),
            ],
          ),
          if (_loading)
            const Center(child: Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator()))
          else if (_recentConversations.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text('No recent messages.', style: TextStyle(color: NexoraTheme.textSecondary, fontSize: 13)),
              ),
            )
          else
            ..._recentConversations.map(
              (c) => Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  leading: AvatarBadge(name: c.title, isGroup: c.type == 'group'),
                  title: Text(c.title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                  subtitle: Text(c.lastContent, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12)),
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(formatTimeShort(c.lastTimestamp), style: const TextStyle(fontSize: 11)),
                      if (c.unreadCount > 0)
                        Container(
                          margin: const EdgeInsets.only(top: 4),
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(color: NexoraTheme.primaryGreen, borderRadius: BorderRadius.circular(10)),
                          child: Text('${c.unreadCount}', style: const TextStyle(color: Colors.white, fontSize: 10)),
                        ),
                    ],
                  ),
                  onTap: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => ChatScreen(
                          roomId: c.roomId,
                          title: c.title,
                          peerId: c.peerId,
                          isGroup: c.type == 'group',
                        ),
                      ),
                    ).then((_) => _load());
                  },
                ),
              ),
            ),

          const SizedBox(height: 12),

          // Recent Uploads
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text('Recent Uploads', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
              TextButton(onPressed: () => widget.onSwitchTab(2), child: const Text('All Files')),
            ],
          ),
          if (_recentUploads.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text('No recent uploads.', style: TextStyle(color: NexoraTheme.textSecondary, fontSize: 13)),
              ),
            )
          else
            ..._recentUploads.map(
              (f) => Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  leading: const Icon(Icons.insert_drive_file_rounded, color: NexoraTheme.primaryGreen),
                  title: Text(f.originalName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                  subtitle: Text('${f.uploaderName} • ${f.category} • ${formatRelative(f.createdAt)}', style: const TextStyle(fontSize: 12)),
                  onTap: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => FilePreviewScreen(
                          fileId: f.fileId,
                          fileName: f.originalName,
                          mimeType: f.mimeType,
                          category: f.category,
                          size: f.size,
                          uploaderName: f.uploaderName,
                        ),
                      ),
                    );
                  },
                ),
              ),
            ),

          const SizedBox(height: 12),

          // Recent Calls
          const Text('Recent Calls', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
          const SizedBox(height: 8),
          if (_recentCalls.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text('No recent calls.', style: TextStyle(color: NexoraTheme.textSecondary, fontSize: 13)),
              ),
            )
          else
            ..._recentCalls.map(
              (c) => Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  leading: Icon(
                    c.type == 'video' ? Icons.videocam_rounded : Icons.call_rounded,
                    color: c.status == 'missed' ? NexoraTheme.dangerRed : NexoraTheme.primaryGreen,
                  ),
                  title: Text('${c.callerName} → ${c.receiverName}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                  subtitle: Text('${c.status} • ${formatDuration(c.duration)} • ${formatRelative(c.createdAt)}', style: const TextStyle(fontSize: 12)),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _checkInChip(BuildContext context, AppProvider provider, String type, String label) {
    final ops = provider.fieldOps;
    final isSubmittingThis = ops.isSubmittingStatus && ops.submittingStatusType == type;
    final isCurrentSynced = ops.lastSyncedStatus?['type'] == type &&
        ops.lastSyncedStatus?['operationId'] == (ops.activeOperation?['operationId']?.toString() ?? '');

    return ActionChip(
      avatar: isSubmittingThis
          ? const SizedBox(
              width: 14,
              height: 14,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          : isCurrentSynced
              ? const Icon(Icons.check_circle_rounded, size: 15, color: NexoraTheme.primaryGreen)
              : null,
      label: Text(label, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700)),
      backgroundColor: isCurrentSynced ? NexoraTheme.primaryGreenSoft : NexoraTheme.bgWarm,
      onPressed: ops.isSubmittingStatus
          ? null
          : () async {
              final res = await ops.submitStatusUpdate(
                type: type,
                label: label,
                deviceId: provider.deviceId,
              );
              if (!context.mounted) return;
              if (res['synced'] == true) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text('Status updated: $label')),
                );
              } else if (res['queued'] == true) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text('Offline: "$label" queued and will sync automatically')),
                );
              } else if (res['error'] != null) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text('Status rejected: ${res['error']}'),
                    backgroundColor: NexoraTheme.dangerRed,
                  ),
                );
              }
            },
    );
  }
}
