import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../providers/app_provider.dart';
import '../../shared/widgets/nexora_logo.dart';
import '../calls/call_screen.dart';
import '../chats/broadcast_screen.dart';
import '../chats/chat_screen.dart';
import '../chats/chats_tab.dart';
import '../files/files_tab.dart';
import '../profile/more_tab.dart';
import 'home_tab.dart';

class MainShell extends StatefulWidget {
  const MainShell({super.key});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _tabIndex = 0;
  bool _callScreenOpen = false;
  bool _sosDialogOpen = false;

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();

    if (provider.callPhase == CallPhase.incoming && !_callScreenOpen) {
      _callScreenOpen = true;
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        if (!mounted) return;
        await Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => const CallScreen()),
        );
        _callScreenOpen = false;
      });
    }

    final titles = ['NEXORA', 'Chats', 'Files', 'More'];
    final tabs = [
      HomeTab(onSwitchTab: (i) => setState(() => _tabIndex = i)),
      const ChatsTab(),
      const FilesTab(),
      const MoreTab(),
    ];

    final bannerMsg = provider.foregroundBannerMessage;
    final bannerBcast = provider.foregroundBannerBroadcast;
    final wifi = provider.fieldOps.wifi;
    final pos = provider.fieldOps.currentPosition;
    final gpsLabel = pos != null
        ? '±${pos.accuracy.round()}m'
        : provider.fieldOps.gpsStatus == 'Permission Denied'
            ? 'Denied'
            : 'No Fix';
    final pendingCount = provider.fieldOps.pendingLocations.length;

    return Scaffold(
      appBar: AppBar(
        title: _tabIndex == 0
            ? const Row(
                children: [
                  NexoraLogo(size: 30, showText: false),
                  SizedBox(width: 8),
                  Text('NEXORA', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 18)),
                ],
              )
            : Text(titles[_tabIndex]),
        actions: [
          // Wi-Fi Signal Indicator
          Container(
            margin: const EdgeInsets.only(right: 6),
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
            decoration: BoxDecoration(
              color: wifi.connected ? Colors.blue.shade50 : Colors.grey.shade200,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  wifi.connected ? Icons.wifi_rounded : Icons.wifi_off_rounded,
                  size: 13,
                  color: wifi.connected ? const Color(0xFF1D5CE5) : Colors.grey.shade600,
                ),
                const SizedBox(width: 3),
                Text(
                  wifi.connected ? '${wifi.percent}%' : 'Off',
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                    color: wifi.connected ? const Color(0xFF1D5CE5) : Colors.grey.shade700,
                  ),
                ),
              ],
            ),
          ),
          // GPS Accuracy Indicator
          Container(
            margin: const EdgeInsets.only(right: 6),
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
            decoration: BoxDecoration(
              color: pos != null ? NexoraTheme.primaryGreenSoft : Colors.amber.shade50,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  pos != null ? Icons.gps_fixed_rounded : Icons.gps_off_rounded,
                  size: 13,
                  color: pos != null ? NexoraTheme.primaryGreenDark : Colors.amber.shade800,
                ),
                const SizedBox(width: 3),
                Text(
                  gpsLabel,
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                    color: pos != null ? NexoraTheme.primaryGreenDark : Colors.amber.shade900,
                  ),
                ),
              ],
            ),
          ),
          // Server Status Indicator
          Container(
            margin: const EdgeInsets.only(right: 10),
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: provider.isSocketConnected
                  ? NexoraTheme.primaryGreenSoft
                  : Colors.red.shade50,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.circle,
                  size: 7,
                  color: provider.isSocketConnected
                      ? NexoraTheme.primaryGreen
                      : NexoraTheme.dangerRed,
                ),
                const SizedBox(width: 4),
                Text(
                  provider.isSocketConnected
                      ? (pendingCount > 0 ? 'Syncing' : 'Live')
                      : provider.connectionState == ServerConnectionState.reconnecting ||
                              provider.connectionState == ServerConnectionState.discovering
                          ? 'Scanning'
                          : 'Offline',
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                    color: provider.isSocketConnected
                        ? NexoraTheme.primaryGreenDark
                        : NexoraTheme.dangerRed,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          if (bannerBcast != null)
            MaterialBanner(
              backgroundColor: NexoraTheme.primaryGreenSoft,
              leading: const Icon(Icons.campaign_rounded, color: NexoraTheme.primaryGreenDark),
              content: Text(
                'Broadcast (${bannerBcast.senderName}): ${bannerBcast.content}',
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
              ),
              actions: [
                TextButton(
                  onPressed: () {
                    provider.dismissForegroundBanner();
                    Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => const BroadcastScreen()),
                    );
                  },
                  child: const Text('View'),
                ),
                TextButton(
                  onPressed: provider.dismissForegroundBanner,
                  child: const Text('Dismiss'),
                ),
              ],
            )
          else if (bannerMsg != null)
            MaterialBanner(
              backgroundColor: Colors.white,
              leading: const Icon(Icons.mark_chat_unread_rounded, color: NexoraTheme.primaryGreen),
              content: Text(
                '${bannerMsg.senderName}: ${bannerMsg.content}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
              ),
              actions: [
                TextButton(
                  onPressed: () {
                    provider.dismissForegroundBanner();
                    Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => ChatScreen(
                          roomId: bannerMsg.roomId,
                          title: bannerMsg.senderName,
                          peerId: bannerMsg.senderId,
                          isGroup: bannerMsg.roomId.startsWith('group_'),
                        ),
                      ),
                    );
                  },
                  child: const Text('Open'),
                ),
                TextButton(
                  onPressed: provider.dismissForegroundBanner,
                  child: const Text('Dismiss'),
                ),
              ],
            ),
          Expanded(child: IndexedStack(index: _tabIndex, children: tabs)),
        ],
      ),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          color: Colors.white,
          border: Border(top: BorderSide(color: NexoraTheme.borderLight)),
        ),
        child: SafeArea(
          top: false,
          child: Row(
            children: [
              Expanded(
                child: NavigationBar(
                  selectedIndex: _tabIndex,
                  backgroundColor: Colors.white,
                  elevation: 0,
                  indicatorColor: NexoraTheme.primaryGreenSoft,
                  onDestinationSelected: (i) => setState(() => _tabIndex = i),
                  destinations: const [
                    NavigationDestination(
                      icon: Icon(Icons.home_outlined),
                      selectedIcon: Icon(Icons.home_rounded, color: NexoraTheme.primaryGreen),
                      label: 'Home',
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.chat_bubble_outline_rounded),
                      selectedIcon: Icon(Icons.chat_bubble_rounded, color: NexoraTheme.primaryGreen),
                      label: 'Chats',
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.folder_outlined),
                      selectedIcon: Icon(Icons.folder_rounded, color: NexoraTheme.primaryGreen),
                      label: 'Files',
                    ),
                    NavigationDestination(
                      icon: Icon(Icons.more_horiz_rounded),
                      selectedIcon: Icon(Icons.more_horiz_rounded, color: NexoraTheme.primaryGreen),
                      label: 'More',
                    ),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.only(right: 10),
                child: Tooltip(
                  message: 'Tap to trigger SOS Emergency (3s countdown)',
                  child: GestureDetector(
                    onTap: () => _confirmAndTriggerSos(context, provider),
                    child: Container(
                      width: 56,
                      height: 56,
                      decoration: BoxDecoration(
                        color: NexoraTheme.dangerRed,
                        borderRadius: BorderRadius.circular(16),
                        boxShadow: [
                          BoxShadow(
                            color: NexoraTheme.dangerRed.withValues(alpha: 0.35),
                            blurRadius: 8,
                            offset: const Offset(0, 3),
                          ),
                        ],
                      ),
                      child: const Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.sos_rounded, color: Colors.white, size: 24),
                          Text(
                            'SOS',
                            style: TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w900),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _confirmAndTriggerSos(BuildContext context, AppProvider provider) async {
    if (_sosDialogOpen) return;
    _sosDialogOpen = true;
    int countdown = 3;
    bool cancelled = false;
    Timer? timer;

    try {
      await showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (ctx) {
          return StatefulBuilder(
            builder: (ctx, setModalState) {
              timer ??= Timer.periodic(const Duration(seconds: 1), (t) async {
                if (cancelled) {
                  t.cancel();
                  return;
                }
                if (countdown <= 1) {
                  t.cancel();
                  if (ctx.mounted) Navigator.of(ctx).pop();
                  final res = await provider.triggerSos();
                  if (context.mounted) {
                    final pending = res['status'] == 'pending_delivery';
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        backgroundColor: pending ? Colors.amber.shade800 : NexoraTheme.dangerRed,
                        content: Text(
                          pending
                              ? 'SOS ACTIVATED • Pending delivery (connection unavailable). Will auto-send on reconnect.'
                              : 'SOS ACTIVATED • Delivered to NEXORA Command Center.',
                        ),
                      ),
                    );
                  }
                } else {
                  setModalState(() => countdown -= 1);
                }
              });

              return AlertDialog(
                title: const Text('SOS EMERGENCY', style: TextStyle(fontWeight: FontWeight.w900, color: NexoraTheme.dangerRed)),
                content: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Text('Sending emergency alert in...'),
                    const SizedBox(height: 12),
                    Text(
                      '$countdown',
                      style: const TextStyle(fontSize: 40, fontWeight: FontWeight.w900, color: NexoraTheme.dangerRed),
                    ),
                  ],
                ),
                actions: [
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(backgroundColor: Colors.grey.shade800, foregroundColor: Colors.white),
                    onPressed: () {
                      cancelled = true;
                      timer?.cancel();
                      Navigator.of(ctx).pop();
                    },
                    child: const Text('CANCEL'),
                  ),
                ],
              );
            },
          );
        },
      );
    } finally {
      timer?.cancel();
      _sosDialogOpen = false;
    }
  }
}
