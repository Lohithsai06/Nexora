import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../providers/app_provider.dart';
import '../../shared/widgets/avatar_badge.dart';
import '../calls/calls_tab.dart';
import '../groups/groups_screen.dart';

class MoreTab extends StatefulWidget {
  const MoreTab({super.key});

  @override
  State<MoreTab> createState() => _MoreTabState();
}

class _MoreTabState extends State<MoreTab> {
  static const _telemetryChannel = MethodChannel('nexora/device_telemetry');
  bool _notifEnabled = true;
  bool _canFullScreen = true;
  bool _ignoringBattery = false;
  int _androidSdk = 0;

  @override
  void initState() {
    super.initState();
    context.read<AppProvider>().storage.getNotificationsEnabled().then((v) {
      if (mounted) setState(() => _notifEnabled = v);
    });
    _loadWakeCapabilities();
  }

  Future<void> _loadWakeCapabilities() async {
    try {
      final res = await _telemetryChannel.invokeMethod<Map<dynamic, dynamic>>('getCallWakeCapabilities');
      if (res != null && mounted) {
        setState(() {
          _canFullScreen = res['canUseFullScreenIntent'] == true;
          _ignoringBattery = res['isIgnoringBatteryOptimizations'] == true;
          _androidSdk = (res['androidSdk'] as num?)?.toInt() ?? 0;
        });
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final displayName = provider.userName.isNotEmpty ? provider.userName : provider.deviceName;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // Profile Card
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                AvatarBadge(
                  name: displayName,
                  radius: 28,
                  isOnline: provider.isSocketConnected,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(displayName, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                      const SizedBox(height: 2),
                      Text(
                        '${provider.deviceName} (${provider.platform})',
                        style: const TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        provider.serverUrl,
                        style: const TextStyle(fontSize: 12, color: NexoraTheme.primaryGreen, fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),

        Card(
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.call_outlined, color: NexoraTheme.primaryGreen),
                title: const Text('Call History', style: TextStyle(fontWeight: FontWeight.w600)),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const CallsScreen()),
                ),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.groups_outlined, color: NexoraTheme.primaryGreen),
                title: const Text('Groups', style: TextStyle(fontWeight: FontWeight.w600)),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const GroupsScreen()),
                ),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.qr_code_rounded, color: NexoraTheme.primaryGreen),
                title: const Text('Pair Device', style: TextStyle(fontWeight: FontWeight.w600)),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.of(context).pushNamed('/pair'),
              ),
              const Divider(height: 1),
              SwitchListTile(
                secondary: const Icon(Icons.notifications_outlined, color: NexoraTheme.primaryGreen),
                title: const Text('Notifications', style: TextStyle(fontWeight: FontWeight.w600)),
                value: _notifEnabled,
                activeTrackColor: NexoraTheme.primaryGreen,
                onChanged: (val) async {
                  setState(() => _notifEnabled = val);
                  await provider.storage.setNotificationsEnabled(val);
                },
              ),
              const Divider(height: 1),
              const ListTile(
                leading: Icon(Icons.info_outline_rounded, color: NexoraTheme.textSecondary),
                title: Text('App Version', style: TextStyle(fontWeight: FontWeight.w600)),
                trailing: Text('v1.0.0', style: TextStyle(color: NexoraTheme.textSecondary)),
              ),
            ],
          ),
        ),

        const SizedBox(height: 14),

        // Incoming Call & Background Wake Setup (Android 13/14+ & Motorola/Vivo)
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Incoming Call & Background Reliability',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Motorola, Vivo, Samsung & Xiaomi phones may restrict background sockets or lock-screen call alerts unless enabled below.',
                  style: TextStyle(fontSize: 11, color: NexoraTheme.textSecondary),
                ),
                const SizedBox(height: 8),
                if (_androidSdk >= 34)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    dense: true,
                    leading: Icon(
                      _canFullScreen ? Icons.check_circle_rounded : Icons.warning_amber_rounded,
                      color: _canFullScreen ? NexoraTheme.primaryGreen : Colors.amber.shade700,
                    ),
                    title: const Text('Full-Screen Call Alerts (Android 14+)', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                    subtitle: Text(_canFullScreen ? 'Enabled' : 'Required to wake lock screen on incoming calls'),
                    trailing: _canFullScreen
                        ? null
                        : TextButton(
                            onPressed: () async {
                              await _telemetryChannel.invokeMethod('openFullScreenIntentSettings');
                              await Future.delayed(const Duration(seconds: 1));
                              _loadWakeCapabilities();
                            },
                            child: const Text('Enable'),
                          ),
                  ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  leading: Icon(
                    _ignoringBattery ? Icons.check_circle_rounded : Icons.battery_alert_rounded,
                    color: _ignoringBattery ? NexoraTheme.primaryGreen : Colors.amber.shade700,
                  ),
                  title: const Text('Background Battery Exemption', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                  subtitle: Text(_ignoringBattery ? 'Unrestricted (Recommended)' : 'Set NEXORA to Unrestricted for background calls'),
                  trailing: TextButton(
                    onPressed: () async {
                      await _telemetryChannel.invokeMethod('openBatteryOptimizationSettings');
                      await Future.delayed(const Duration(seconds: 1));
                      _loadWakeCapabilities();
                    },
                    child: Text(_ignoringBattery ? 'Settings' : 'Allow'),
                  ),
                ),
              ],
            ),
          ),
        ),

        const SizedBox(height: 16),
        OutlinedButton.icon(
          onPressed: () async {
            await provider.logout(keepServer: true);
            if (!context.mounted) return;
            Navigator.of(context).pushNamedAndRemoveUntil('/login', (_) => false);
          },
          icon: const Icon(Icons.logout_rounded, color: NexoraTheme.dangerRed),
          label: const Text('Logout', style: TextStyle(color: NexoraTheme.dangerRed)),
        ),
        const SizedBox(height: 10),
        TextButton(
          onPressed: () async {
            await provider.logout(keepServer: false);
            if (!context.mounted) return;
            Navigator.of(context).pushNamedAndRemoveUntil('/connect', (_) => false);
          },
          child: const Text('Disconnect & Change Server', style: TextStyle(color: NexoraTheme.textSecondary)),
        ),
      ],
    );
  }
}
