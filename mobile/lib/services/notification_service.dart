import 'dart:convert';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

class NotificationService {
  static const _telemetryChannel = MethodChannel('nexora/device_telemetry');
  final FlutterLocalNotificationsPlugin _plugin = FlutterLocalNotificationsPlugin();
  final Set<String> _shownIds = {};
  String _activeCallNotifId = '';
  bool _initialized = false;

  void Function(Map<String, dynamic> payload)? onTapNotification;
  void Function(String actionId, Map<String, dynamic> payload)? onCallAction;

  Future<void> init() async {
    if (_initialized) return;

    const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
    const settings = InitializationSettings(android: androidInit);

    await _plugin.initialize(
      settings,
      onDidReceiveNotificationResponse: (resp) {
        if (resp.payload == null || resp.payload!.isEmpty) return;
        try {
          final map = jsonDecode(resp.payload!) as Map<String, dynamic>;
          if (resp.actionId == 'accept_call' || resp.actionId == 'reject_call') {
            onCallAction?.call(resp.actionId!, map);
          } else if (map['isCall'] == true) {
            onCallAction?.call('open_call', map);
          } else {
            onTapNotification?.call(map);
          }
        } catch (_) {}
      },
    );

    final androidPlugin = _plugin
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();

    await androidPlugin?.createNotificationChannel(
      const AndroidNotificationChannel(
        'nexora_messages',
        'NEXORA Messages & Broadcasts',
        description: 'Offline local-network message and broadcast alerts',
        importance: Importance.high,
      ),
    );

    await androidPlugin?.createNotificationChannel(
      const AndroidNotificationChannel(
        'nexora_calls',
        'NEXORA Incoming Calls',
        description: 'High-priority incoming voice and video call alerts',
        importance: Importance.max,
        playSound: true,
        enableVibration: true,
      ),
    );

    _initialized = true;
  }

  Future<void> showMessageNotification({
    required String dedupeId,
    required String title,
    required String body,
    required Map<String, dynamic> payload,
  }) async {
    if (!_initialized) await init();
    if (dedupeId.isNotEmpty && _shownIds.contains(dedupeId)) return;
    if (dedupeId.isNotEmpty) {
      _shownIds.add(dedupeId);
      if (_shownIds.length > 200) {
        _shownIds.remove(_shownIds.first);
      }
    }

    const details = NotificationDetails(
      android: AndroidNotificationDetails(
        'nexora_messages',
        'NEXORA Messages & Broadcasts',
        channelDescription: 'Offline local-network message and broadcast alerts',
        importance: Importance.high,
        priority: Priority.high,
      ),
    );

    await _plugin.show(
      dedupeId.hashCode & 0x7fffffff,
      title,
      body,
      details,
      payload: jsonEncode(payload),
    );
  }

  Future<void> showIncomingCallNotification({
    required String callId,
    required String callerName,
    required bool isVideo,
  }) async {
    if (!_initialized) await init();
    final key = callId.isNotEmpty ? callId : 'incoming_call';
    if (_activeCallNotifId == key) return;
    _activeCallNotifId = key;

    // Wake screen on Motorola/AOSP devices where fullScreenIntent alone may not wake
    _telemetryChannel.invokeMethod('wakeScreenForIncomingCall').catchError((_) {});

    final details = NotificationDetails(
      android: AndroidNotificationDetails(
        'nexora_calls',
        'NEXORA Incoming Calls',
        channelDescription: 'High-priority incoming voice and video call alerts',
        importance: Importance.max,
        priority: Priority.max,
        category: AndroidNotificationCategory.call,
        fullScreenIntent: true,
        ongoing: true,
        autoCancel: false,
        timeoutAfter: 45000,
        visibility: NotificationVisibility.public,
        actions: const [
          AndroidNotificationAction(
            'accept_call',
            'Accept',
            showsUserInterface: true,
          ),
          AndroidNotificationAction(
            'reject_call',
            'Reject',
            showsUserInterface: false,
          ),
        ],
      ),
    );

    await _plugin.show(
      key.hashCode & 0x7fffffff,
      isVideo ? 'Incoming Video Call' : 'Incoming Voice Call',
      '$callerName is calling via NEXORA',
      details,
      payload: jsonEncode({
        'isCall': true,
        'callId': callId,
        'callerName': callerName,
        'isVideo': isVideo,
      }),
    );
  }

  Future<void> cancelCallNotification(String callId) async {
    _activeCallNotifId = '';
    await _plugin.cancel((callId.isNotEmpty ? callId : 'incoming_call').hashCode & 0x7fffffff);
  }
}
