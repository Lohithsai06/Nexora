import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../features/authentication/login_screen.dart';
import '../features/calls/call_screen.dart';
import '../features/chats/broadcast_screen.dart';
import '../features/chats/chat_screen.dart';
import '../features/home/main_shell.dart';
import '../features/map/team_map_screen.dart';
import '../features/onboarding/pair_device_screen.dart';
import '../features/onboarding/server_connect_screen.dart';
import '../features/onboarding/splash_screen.dart';
import '../providers/app_provider.dart';
import 'theme.dart';

final GlobalKey<NavigatorState> nexoraNavigatorKey = GlobalKey<NavigatorState>();

class NexoraApp extends StatefulWidget {
  const NexoraApp({super.key});

  @override
  State<NexoraApp> createState() => _NexoraAppState();
}

class _NexoraAppState extends State<NexoraApp> with WidgetsBindingObserver {
  late final AppProvider _provider;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _provider = AppProvider();

    _provider.notifications.onTapNotification = (payload) {
      if (payload['emergencyId'] != null) {
        nexoraNavigatorKey.currentState?.push(
          MaterialPageRoute(builder: (_) => const TeamMapScreen()),
        );
        return;
      }
      if (payload['broadcast'] == true) {
        nexoraNavigatorKey.currentState?.push(
          MaterialPageRoute(builder: (_) => const BroadcastScreen()),
        );
        return;
      }
      final roomId = payload['roomId']?.toString() ?? '';
      if (roomId.isNotEmpty) {
        nexoraNavigatorKey.currentState?.push(
          MaterialPageRoute(
            builder: (_) => ChatScreen(
              roomId: roomId,
              title: payload['title']?.toString() ?? 'Chat',
              peerId: payload['peerId']?.toString() ?? '',
              isGroup: payload['isGroup'] == true,
            ),
          ),
        );
      }
    };

    _provider.notifications.onCallAction = (actionId, _) async {
      if (actionId == 'reject_call') {
        _provider.rejectIncomingCall();
      } else if (actionId == 'accept_call') {
        final ok = await _provider.acceptIncomingCall();
        if (ok) {
          nexoraNavigatorKey.currentState?.push(
            MaterialPageRoute(builder: (_) => const CallScreen()),
          );
        }
      } else {
        if (_provider.callPhase != CallPhase.idle) {
          nexoraNavigatorKey.currentState?.push(
            MaterialPageRoute(builder: (_) => const CallScreen()),
          );
        }
      }
    };
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _provider.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _provider.isAppInForeground = state == AppLifecycleState.resumed;
  }

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider.value(
      value: _provider,
      child: MaterialApp(
        navigatorKey: nexoraNavigatorKey,
        title: 'NEXORA',
        debugShowCheckedModeBanner: false,
        theme: NexoraTheme.lightTheme(),
        builder: (context, child) {
          return Consumer<AppProvider>(
            builder: (context, provider, _) {
              final alerts = provider.activeAlerts;
              final current = alerts.isNotEmpty ? alerts.first : null;
              return Stack(
                children: [
                  ?child,
                  if (current != null && provider.alertPopupMinimized)
                    Positioned(
                      top: MediaQuery.of(context).padding.top + 8,
                      right: 12,
                      child: Material(
                        elevation: 6,
                        borderRadius: BorderRadius.circular(24),
                        color: NexoraTheme.dangerRed,
                        child: InkWell(
                          borderRadius: BorderRadius.circular(24),
                          onTap: () => provider.setAlertPopupMinimized(false),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(Icons.sos_rounded, color: Colors.white, size: 18),
                                const SizedBox(width: 6),
                                Text(
                                  '${alerts.length} Active Alert${alerts.length > 1 ? "s" : ""}',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w900,
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  if (current != null && !provider.alertPopupMinimized)
                    Positioned.fill(
                      child: Material(
                        color: Colors.black.withValues(alpha: 0.65),
                        child: SafeArea(
                          child: Center(
                            child: Padding(
                              padding: const EdgeInsets.all(20),
                              child: Container(
                                constraints: const BoxConstraints(maxWidth: 420),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(18),
                                  border: Border.all(color: NexoraTheme.dangerRed, width: 3),
                                  boxShadow: [
                                    BoxShadow(
                                      color: Colors.black.withValues(alpha: 0.35),
                                      blurRadius: 20,
                                    ),
                                  ],
                                ),
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  crossAxisAlignment: CrossAxisAlignment.stretch,
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                                      decoration: const BoxDecoration(
                                        color: NexoraTheme.dangerRed,
                                        borderRadius: BorderRadius.vertical(top: Radius.circular(14)),
                                      ),
                                      child: Row(
                                        children: [
                                          Icon(
                                            current['kind'] == 'sos'
                                                ? Icons.sos_rounded
                                                : Icons.warning_amber_rounded,
                                            color: Colors.white,
                                            size: 28,
                                          ),
                                          const SizedBox(width: 10),
                                          Expanded(
                                            child: Column(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              children: [
                                                Text(
                                                  current['kind'] == 'sos'
                                                      ? 'EMERGENCY ALERT'
                                                      : 'ASSISTANCE REQUESTED',
                                                  style: const TextStyle(
                                                    color: Colors.white,
                                                    fontWeight: FontWeight.w900,
                                                    fontSize: 15,
                                                  ),
                                                ),
                                                Text(
                                                  current['kind'] == 'sos'
                                                      ? 'SOS Emergency Trigger'
                                                      : 'Field Operator Needs Assistance',
                                                  style: const TextStyle(
                                                    color: Colors.white70,
                                                    fontWeight: FontWeight.w700,
                                                    fontSize: 11,
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                          if (alerts.length > 1)
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                              decoration: BoxDecoration(
                                                color: Colors.black26,
                                                borderRadius: BorderRadius.circular(12),
                                              ),
                                              child: Text(
                                                '${alerts.length} active',
                                                style: const TextStyle(
                                                  color: Colors.white,
                                                  fontWeight: FontWeight.w800,
                                                  fontSize: 11,
                                                ),
                                              ),
                                            ),
                                        ],
                                      ),
                                    ),
                                    Padding(
                                      padding: const EdgeInsets.all(16),
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          _alertRow('Operator', current['userName']?.toString() ?? 'Field Operator'),
                                          if ((current['operationName']?.toString() ?? '').isNotEmpty)
                                            _alertRow('Operation', current['operationName'].toString()),
                                          _alertRow(
                                            'Location',
                                            current['latitude'] != null && current['longitude'] != null
                                                ? '${(current['latitude'] as num).toStringAsFixed(5)}, ${(current['longitude'] as num).toStringAsFixed(5)}'
                                                : 'GPS Unavailable',
                                          ),
                                          if (current['accuracy'] != null)
                                            _alertRow('Accuracy', '±${(current['accuracy'] as num).round()}m'),
                                          const SizedBox(height: 14),
                                          Row(
                                            children: [
                                              Expanded(
                                                child: OutlinedButton.icon(
                                                  onPressed: () {
                                                    provider.setAlertPopupMinimized(true);
                                                    nexoraNavigatorKey.currentState?.push(
                                                      MaterialPageRoute(builder: (_) => const TeamMapScreen()),
                                                    );
                                                  },
                                                  icon: const Icon(Icons.map_outlined, size: 18),
                                                  label: const Text('View Details'),
                                                ),
                                              ),
                                              const SizedBox(width: 10),
                                              Expanded(
                                                child: ElevatedButton.icon(
                                                  style: ElevatedButton.styleFrom(
                                                    backgroundColor: NexoraTheme.dangerRed,
                                                    foregroundColor: Colors.white,
                                                  ),
                                                  onPressed: () => provider.acknowledgeAlert(current),
                                                  icon: const Icon(Icons.check_circle_outline, size: 18),
                                                  label: const Text('Acknowledge'),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              );
            },
          );
        },
        initialRoute: '/',
        onGenerateRoute: (settings) {
          switch (settings.name) {
            case '/':
              return MaterialPageRoute(builder: (_) => const SplashScreen());
            case '/connect':
              return MaterialPageRoute(builder: (_) => const ServerConnectScreen());
            case '/login':
              return MaterialPageRoute(builder: (_) => const LoginScreen());
            case '/pair':
              final args = settings.arguments as Map<String, dynamic>?;
              return MaterialPageRoute(builder: (_) => PairDeviceScreen(initialQrData: args));
            case '/home':
              return MaterialPageRoute(builder: (_) => const MainShell());
            default:
              return MaterialPageRoute(builder: (_) => const SplashScreen());
          }
        },
      ),
    );
  }

  Widget _alertRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 82,
            child: Text(
              '$label:',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w800,
                color: NexoraTheme.textSecondary,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }
}
