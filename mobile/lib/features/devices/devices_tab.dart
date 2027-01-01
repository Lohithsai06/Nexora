import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../core/utils/formatters.dart';
import '../../models/models.dart';
import '../../providers/app_provider.dart';
import '../calls/call_screen.dart';
import '../chats/chat_screen.dart';

class DevicesTab extends StatefulWidget {
  const DevicesTab({super.key});

  @override
  State<DevicesTab> createState() => _DevicesTabState();
}

class _DevicesTabState extends State<DevicesTab> {
  List<NexoraDevice> _devices = [];
  List<Map<String, dynamic>> _nearby = [];
  String _status = 'all';
  String _search = '';
  bool _loading = true;
  StreamSubscription? _devSub;

  @override
  void initState() {
    super.initState();
    _load();
    _devSub = context.read<AppProvider>().socket.deviceUpdatedStream.listen((_) => _load());
  }

  @override
  void dispose() {
    _devSub?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final api = context.read<AppProvider>().api;
      final results = await Future.wait([
        api.getDevices(status: _status, search: _search),
        api.getNearbyRadar(),
      ]);
      if (mounted) {
        setState(() {
          _devices = results[0] as List<NexoraDevice>;
          _nearby = results[1] as List<Map<String, dynamic>>;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _openChatWithDevice(NexoraDevice dev) {
    final provider = context.read<AppProvider>();
    final selfId = provider.userId.isNotEmpty ? provider.userId : provider.deviceId;
    final peer = dev.userId?.isNotEmpty == true ? dev.userId! : dev.deviceId;
    final ids = [selfId, peer]..sort();
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ChatScreen(
          roomId: '${ids[0]}_${ids[1]}',
          title: dev.ownerName != 'Unassigned' ? dev.ownerName : dev.name,
          peerId: peer,
          isGroup: false,
        ),
      ),
    );
  }

  Future<void> _callDevice(NexoraDevice dev, bool isVideo) async {
    final provider = context.read<AppProvider>();
    final peer = dev.deviceId;
    final ok = await provider.startCall(
      peerId: peer,
      peerName: dev.ownerName != 'Unassigned' ? dev.ownerName : dev.name,
      isVideo: isVideo,
    );
    if (!mounted) return;
    if (!ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Microphone/camera permission required.')),
      );
      return;
    }
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CallScreen()));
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
          Row(
            children: [
              Expanded(
                child: TextField(
                  onChanged: (v) {
                    _search = v;
                    _load();
                  },
                  decoration: const InputDecoration(
                    hintText: 'Search paired devices...',
                    prefixIcon: Icon(Icons.search_rounded),
                    isDense: true,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              IconButton.filled(
                style: IconButton.styleFrom(backgroundColor: NexoraTheme.primaryGreen),
                icon: const Icon(Icons.qr_code_rounded, color: Colors.white),
                onPressed: () => Navigator.of(context).pushNamed('/pair'),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              for (final s in ['all', 'online', 'offline']) ...[
                ChoiceChip(
                  label: Text(s[0].toUpperCase() + s.substring(1)),
                  selected: _status == s,
                  selectedColor: NexoraTheme.primaryGreen,
                  labelStyle: TextStyle(
                    color: _status == s ? Colors.white : NexoraTheme.textPrimary,
                    fontWeight: FontWeight.w600,
                    fontSize: 12,
                  ),
                  onSelected: (_) {
                    setState(() => _status = s);
                    _load();
                  },
                ),
                const SizedBox(width: 8),
              ],
            ],
          ),
          const SizedBox(height: 12),

          if (_loading)
            const Padding(
              padding: EdgeInsets.all(32),
              child: Center(child: CircularProgressIndicator(color: NexoraTheme.primaryGreen)),
            )
          else if (_devices.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Text(
                  'No paired devices found.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: NexoraTheme.textSecondary),
                ),
              ),
            )
          else
            ..._devices.map(
              (d) => Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  leading: CircleAvatar(
                    backgroundColor: NexoraTheme.primaryGreenSoft,
                    child: Icon(
                      d.platform.toLowerCase().contains('android')
                          ? Icons.smartphone_rounded
                          : Icons.laptop_rounded,
                      color: NexoraTheme.primaryGreen,
                    ),
                  ),
                  title: Text(d.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                  subtitle: Text(
                    '${d.ownerName} • ${d.platform} • ${formatRelative(d.lastActive)}',
                    style: const TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                  ),
                  trailing: d.deviceId == provider.deviceId
                      ? const Chip(label: Text('This Device', style: TextStyle(fontSize: 10)))
                      : Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(
                                color: d.status == 'online'
                                    ? NexoraTheme.primaryGreenSoft
                                    : Colors.grey.shade200,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                d.status,
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                  color: d.status == 'online'
                                      ? NexoraTheme.primaryGreenDark
                                      : NexoraTheme.textSecondary,
                                ),
                              ),
                            ),
                            PopupMenuButton<String>(
                              onSelected: (val) {
                                if (val == 'chat') _openChatWithDevice(d);
                                if (val == 'voice') _callDevice(d, false);
                                if (val == 'video') _callDevice(d, true);
                              },
                              itemBuilder: (_) => const [
                                PopupMenuItem(value: 'chat', child: Text('Send Message')),
                                PopupMenuItem(value: 'voice', child: Text('Voice Call')),
                                PopupMenuItem(value: 'video', child: Text('Video Call')),
                              ],
                            ),
                          ],
                        ),
                ),
              ),
            ),

          const SizedBox(height: 18),
          const Text(
            'NEXORA Radar — Nearby on Wi-Fi',
            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
          ),
          const SizedBox(height: 8),
          if (_nearby.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text(
                  'No un-paired nearby NEXORA devices detected right now.',
                  style: TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                ),
              ),
            )
          else
            ..._nearby.map(
              (n) => Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  leading: const Icon(Icons.radar_rounded, color: NexoraTheme.primaryGreen),
                  title: Text(n['name']?.toString() ?? 'Device', style: const TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: Text('${n['platform'] ?? ''} • ${n['ipAddress'] ?? ''}'),
                  trailing: Text(
                    n['isPaired'] == true ? 'Paired' : 'Nearby',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: n['isPaired'] == true ? NexoraTheme.primaryGreen : NexoraTheme.warningAmber,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
