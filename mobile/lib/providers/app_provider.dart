import 'dart:async';
import 'dart:io';
import 'package:device_info_plus/device_info_plus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:wakelock_plus/wakelock_plus.dart';
import '../core/permissions/permission_service.dart';
import '../core/storage/local_storage.dart';
import '../models/models.dart';
import '../services/api_service.dart';
import '../services/discovery_service.dart';
import '../services/field_ops_service.dart';
import '../services/notification_service.dart';
import '../services/socket_service.dart';
import '../services/webrtc_service.dart';

enum CallPhase { idle, outgoing, incoming, connecting, connected }

enum ServerConnectionState {
  connected,
  discovering,
  reconnecting,
  serverNotFound,
  authRequired,
}

class AppProvider extends ChangeNotifier {
  final LocalStorage storage = LocalStorage();
  late final ApiService api = ApiService(storage);
  late final FieldOpsService fieldOps = FieldOpsService(api);
  final DiscoveryService discovery = DiscoveryService();
  final SocketService socket = SocketService();
  final WebRTCService webrtc = WebRTCService();
  final NotificationService notifications = NotificationService();

  bool initialized = false;
  bool isAuthenticated = false;
  bool isSocketConnected = false;
  bool isAppInForeground = true;
  ServerConnectionState connectionState = ServerConnectionState.discovering;

  String serverUrl = '';
  String serverId = '';
  String authToken = '';
  String activeChatRoomId = '';
  String deviceId = '';
  String deviceName = 'Android Device';
  String platform = 'Android';

  String userId = '';
  String userName = '';
  String username = '';
  String adminId = '';
  String adminName = 'Admin';
  bool supervisorConnected = false;
  String supervisorName = '';
  String _activeSupervisorSessionId = '';
  bool _isCleaningUpCall = false;
  Timer? _heartbeatTimer;
  Timer? _networkWatchTimer;
  String _lastDeviceIpSignature = '';
  int _lastKnownPort = 5000;
  DateTime _lastRetryAt = DateTime.fromMillisecondsSinceEpoch(0);
  bool isScanningServers = false;
  BroadcastModel? foregroundBannerBroadcast;
  MessageModel? foregroundBannerMessage;
  List<Map<String, dynamic>> activeAlerts = [];
  bool alertPopupMinimized = false;
  final Set<String> _notifiedAlertKeys = {};

  List<DiscoveredServer> discoveredServers = [];
  StreamSubscription? _discoverySub;
  StreamSubscription? _connSub;
  StreamSubscription? _revokedSub;
  StreamSubscription? _msgNotifSub;
  StreamSubscription? _bcastSub;
  StreamSubscription? _incomingSub;
  StreamSubscription? _acceptedSub;
  StreamSubscription? _candidateSub;
  StreamSubscription? _renegSub;
  StreamSubscription? _renegAnsSub;
  StreamSubscription? _rejectedSub;
  StreamSubscription? _endedSub;
  StreamSubscription? _supJoinSub;
  StreamSubscription? _supLeftSub;
  StreamSubscription? _supAnsSub;
  StreamSubscription? _supCandSub;
  StreamSubscription? _adminProfSub;
  StreamSubscription? _opUpdSub;
  StreamSubscription? _opDelSub;
  StreamSubscription? _chkCreatedSub;
  StreamSubscription? _chkAckSub;
  StreamSubscription? _adminLocSub;
  StreamSubscription? _emergCreatedSub;
  StreamSubscription? _emergUpdatedSub;
  StreamSubscription? _rtcStateSub;
  StreamSubscription? _rtcRemoteReadySub;

  // Call state
  CallPhase callPhase = CallPhase.idle;
  String activeCallId = '';
  String activePeerId = '';
  String activePeerName = '';
  bool activeCallIsVideo = false;
  int callSeconds = 0;
  Timer? _callTimer;
  Map<String, dynamic>? _pendingIncomingOffer;

  Future<void> init() async {
    try {
      await notifications.init();
      fieldOps.onChanged = notifyListeners;
      await fieldOps.init();
      deviceId = await storage.getOrCreateDeviceId();
      await _loadDeviceInfo();

      _discoverySub = discovery.serversStream.listen((list) {
        discoveredServers = list;
        notifyListeners();
      });

      await discovery.start(
        deviceId: deviceId,
        deviceName: deviceName,
        platform: platform,
      );

      _connSub = socket.connectionStream.listen((connected) {
        isSocketConnected = connected;
        if (connected) {
          connectionState = isAuthenticated
              ? ServerConnectionState.connected
              : ServerConnectionState.authRequired;
        } else if (isAuthenticated && !_isRediscovering) {
          connectionState = ServerConnectionState.reconnecting;
        }
        if (connected && isAuthenticated) {
          _refreshAdminProfile();
          refreshActiveOperation();
          fieldOps.refreshAdminLocation();
          fieldOps.syncPendingLocations();
          fieldOps.syncPendingCheckIns();
          fieldOps.retryPendingSos();
          _syncPendingEmergencies();
        }
        notifyListeners();
      });

      _adminLocSub = socket.adminLocationUpdatedStream.listen((data) {
        fieldOps.updateAdminLocationCache(data);
      });

      _opUpdSub = socket.operationUpdatedStream.listen((data) {
        if (data['deleted'] == true) {
          final deletedOpId = data['operationId']?.toString() ?? '';
          if (fieldOps.activeOperation?['operationId']?.toString() == deletedOpId) {
            fieldOps.activeOperation = null;
            fieldOps.activeTeam = null;
            fieldOps.stopLocationTracking();
            notifyListeners();
          }
        }
        if (isAuthenticated) refreshActiveOperation();
      });

      _opDelSub = socket.operationDeletedStream.listen((data) {
        final deletedOpId = data['operationId']?.toString() ?? '';
        if (deletedOpId.isEmpty ||
            fieldOps.activeOperation?['operationId']?.toString() == deletedOpId) {
          fieldOps.activeOperation = null;
          fieldOps.activeTeam = null;
          fieldOps.stopLocationTracking();
          notifyListeners();
        }
        if (isAuthenticated) refreshActiveOperation();
      });

      _chkCreatedSub = socket.checkInCreatedStream.listen((data) async {
        final type = data['type']?.toString() ?? '';
        final cid = data['checkInId']?.toString() ?? '';
        final senderUid = data['userId']?.toString() ?? '';
        if (type != 'need_assistance' || cid.isEmpty || senderUid == userId) return;
        if (data['acknowledgedAt'] != null) return;
        final key = 'assist:$cid';
        if (_notifiedAlertKeys.contains(key)) return;
        _notifiedAlertKeys.add(key);

        final alert = <String, dynamic>{
          'alertKey': key,
          'kind': 'assistance',
          'id': cid,
          'userId': senderUid,
          'userName': data['userName'] ?? 'Field Operator',
          'operationId': data['operationId'] ?? '',
          'operationName': data['operationName'] ?? '',
          'latitude': data['latitude'],
          'longitude': data['longitude'],
          'accuracy': data['accuracy'],
          'timestamp': data['createdAt'] ?? DateTime.now().toIso8601String(),
        };

        if (isAppInForeground) {
          if (!activeAlerts.any((a) => a['alertKey'] == key)) {
            activeAlerts = [alert, ...activeAlerts];
            alertPopupMinimized = false;
            notifyListeners();
          }
        } else {
          await notifications.showMessageNotification(
            dedupeId: key,
            title: 'ASSISTANCE REQUESTED: ${alert['userName']}',
            body: 'Operation: ${alert['operationName'] ?? 'Field Ops'} • Tap to view location',
            payload: {'emergencyId': cid},
          );
        }
      });

      _chkAckSub = socket.checkInAcknowledgedStream.listen((data) {
        final cid = data['checkInId']?.toString() ?? '';
        if (cid.isEmpty) return;
        final key = 'assist:$cid';
        final before = activeAlerts.length;
        activeAlerts = activeAlerts.where((a) => a['alertKey'] != key).toList();
        if (activeAlerts.length != before) notifyListeners();
      });

      _emergCreatedSub = socket.emergencyCreatedStream.listen((data) async {
        final eid = data['emergencyId']?.toString() ?? '';
        final senderUid = data['userId']?.toString() ?? '';
        if (eid.isEmpty || senderUid == userId) return;
        if (data['acknowledgedAt'] != null) return;
        final st = data['status']?.toString() ?? '';
        if (st == 'resolved' || st == 'cancelled' || st == 'acknowledged') return;
        final key = 'sos:$eid';
        if (_notifiedAlertKeys.contains(key)) return;
        _notifiedAlertKeys.add(key);

        final alert = <String, dynamic>{
          'alertKey': key,
          'kind': 'sos',
          'id': eid,
          'userId': senderUid,
          'userName': data['userName'] ?? 'Team Member',
          'operationId': data['operationId'] ?? '',
          'operationName': data['operationName'] ?? '',
          'latitude': data['latitude'],
          'longitude': data['longitude'],
          'accuracy': data['accuracy'],
          'timestamp': data['deliveredAt'] ?? data['createdAt'] ?? DateTime.now().toIso8601String(),
        };

        if (isAppInForeground) {
          if (!activeAlerts.any((a) => a['alertKey'] == key)) {
            activeAlerts = [alert, ...activeAlerts];
            alertPopupMinimized = false;
            notifyListeners();
          }
        } else {
          await notifications.showMessageNotification(
            dedupeId: eid,
            title: 'SOS EMERGENCY: ${data['userName'] ?? 'Team Member'}',
            body: 'Operation: ${data['operationName'] ?? 'Field Ops'} • Tap to view location',
            payload: {'emergencyId': eid},
          );
        }
      });

      _emergUpdatedSub = socket.emergencyUpdatedStream.listen((data) async {
        final eid = data['emergencyId']?.toString() ?? '';
        final st = data['status']?.toString() ?? '';
        if (eid.isNotEmpty &&
            (data['acknowledgedAt'] != null ||
                st == 'acknowledged' ||
                st == 'resolved' ||
                st == 'cancelled')) {
          final key = 'sos:$eid';
          activeAlerts = activeAlerts.where((a) => a['alertKey'] != key).toList();
          notifyListeners();
        }
        if (fieldOps.activeOrPendingSos?['emergencyId'] == eid) {
          if (st == 'resolved' || st == 'cancelled') {
            fieldOps.activeOrPendingSos = null;
          } else {
            fieldOps.activeOrPendingSos = data;
          }
          notifyListeners();
        }
      });

      _adminProfSub = socket.adminProfileUpdatedStream.listen((data) {
        final newName = data['name']?.toString() ?? '';
        final id = data['id']?.toString() ?? '';
        if (id.isNotEmpty) adminId = id;
        if (newName.isNotEmpty) {
          adminName = newName;
          if (supervisorConnected) {
            supervisorName = newName;
          }
          if (activePeerId.isNotEmpty && activePeerId == adminId) {
            activePeerName = newName;
          }
          notifyListeners();
        }
      });

      _revokedSub = socket.deviceRevokedStream.listen((_) async {
        await logout(keepServer: true);
      });

      _bindMessageNotifications();
      _bindCallSignalling();

      final savedServer = await storage.getServerUrl();
      final savedServerId = await storage.getServerId();
      final savedToken = await storage.getToken();
      final profile = await storage.getUserProfile();

      if (savedServerId != null && savedServerId.isNotEmpty) {
        serverId = savedServerId;
      }

      if (savedServer != null && savedServer.isNotEmpty) {
        final parsedPort = Uri.tryParse(savedServer)?.port;
        if (parsedPort != null && parsedPort > 0) _lastKnownPort = parsedPort;
      }

      if (savedToken != null && savedToken.isNotEmpty) {
        authToken = savedToken;
        userId = profile['userId'] ?? deviceId;
        userName = profile['name'] ?? deviceName;
        username = profile['username'] ?? deviceId;
        isAuthenticated = true;
      }

      if (savedServer != null && savedServer.isNotEmpty) {
        final verified = await api.verifyNexoraServer(savedServer);
        final verifiedSid = verified?['serverId']?.toString() ?? '';
        final matchesServer = verified != null &&
            (serverId.isEmpty || verifiedSid.isEmpty || verifiedSid == serverId);
        if (matchesServer) {
          serverUrl = savedServer;
          api.setBaseUrl(savedServer);
          if (verifiedSid.isNotEmpty) {
            serverId = verifiedSid;
            await storage.setServerId(verifiedSid);
          }
          if (isAuthenticated) {
            connectionState = ServerConnectionState.connected;
            socket.connect(serverUrl, authToken);
            api.announceRadar(deviceId: deviceId, name: deviceName, platform: platform).catchError((_) {});
          } else {
            connectionState = ServerConnectionState.authRequired;
          }
        } else {
          // Stale cached IP from another router/network: clear immediately and discover
          serverUrl = '';
          api.setBaseUrl('');
          await rediscoverAndConnect();
        }
      } else {
        await rediscoverAndConnect();
      }

      _startNetworkWatcher();
    } catch (_) {
      // Ensure unavailable server or OEM storage quirks never crash startup
    }

    initialized = true;
    notifyListeners();
  }

  Future<String> _readDeviceIpSignature() async {
    try {
      final ifaces = await NetworkInterface.list(type: InternetAddressType.IPv4);
      final ips = ifaces
          .expand((i) => i.addresses)
          .map((a) => a.address)
          .where((ip) => ip != '127.0.0.1' && !ip.startsWith('169.254.'))
          .toList()
        ..sort();
      return ips.join(',');
    } catch (_) {
      return '';
    }
  }

  bool _isRediscovering = false;

  void _startNetworkWatcher() {
    _networkWatchTimer?.cancel();
    _readDeviceIpSignature().then((sig) => _lastDeviceIpSignature = sig);
    _networkWatchTimer = Timer.periodic(const Duration(seconds: 3), (_) async {
      final sig = await _readDeviceIpSignature();
      final ipChanged = sig.isNotEmpty && _lastDeviceIpSignature.isNotEmpty && sig != _lastDeviceIpSignature;
      if (ipChanged) {
        _lastDeviceIpSignature = sig;
        serverUrl = '';
        api.setBaseUrl('');
        await rediscoverAndConnect();
      } else {
        if (sig.isNotEmpty) _lastDeviceIpSignature = sig;
        if (connectionState == ServerConnectionState.serverNotFound &&
            !_isRediscovering &&
            DateTime.now().difference(_lastRetryAt).inSeconds >= 10) {
          await rediscoverAndConnect();
        } else if (isAuthenticated && !isSocketConnected && !_isRediscovering) {
          final stillUp = serverUrl.isNotEmpty ? await api.verifyNexoraServer(serverUrl) : null;
          if (stillUp == null) {
            serverUrl = '';
            api.setBaseUrl('');
            await rediscoverAndConnect();
          }
        }
      }
    });
  }

  Future<void> scanNearbyServers() async {
    if (isScanningServers) return;
    isScanningServers = true;
    notifyListeners();
    try {
      await discovery.sendServerDiscover();
      await Future.delayed(const Duration(milliseconds: 1800));
      if (discovery.currentServers.isEmpty) {
        await discovery.scanLanSubnets(
          verifyUrl: (url) => api.verifyNexoraServer(url, timeout: const Duration(milliseconds: 650)),
          ports: <int>{_lastKnownPort, 5000, 5001, 5002}.toList(),
        );
      }
      discoveredServers = discovery.currentServers;
    } finally {
      isScanningServers = false;
      notifyListeners();
    }
  }

  Future<bool> rediscoverAndConnect() async {
    if (_isRediscovering) return false;
    _isRediscovering = true;
    _lastRetryAt = DateTime.now();
    connectionState = serverUrl.isNotEmpty
        ? ServerConnectionState.reconnecting
        : ServerConnectionState.discovering;
    notifyListeners();

    try {
      if (isSocketConnected) {
        socket.disconnect();
      }
      final found = await discovery.discoverBestServer(
        expectedServerId: serverId.isNotEmpty ? serverId : null,
        verifyUrl: (url) => api.verifyNexoraServer(url, timeout: const Duration(milliseconds: 650)),
        timeout: const Duration(seconds: 8),
        preferredPort: _lastKnownPort,
      );
      if (found != null && found.serverUrl.isNotEmpty) {
        serverUrl = found.serverUrl;
        if (found.port > 0) _lastKnownPort = found.port;
        if (found.serverId.isNotEmpty) {
          serverId = found.serverId;
          await storage.setServerId(found.serverId);
        }
        api.setBaseUrl(found.serverUrl);
        await storage.setServerUrl(found.serverUrl);

        if (isAuthenticated && authToken.isNotEmpty) {
          connectionState = ServerConnectionState.connected;
          socket.connect(found.serverUrl, authToken);
          api.announceRadar(deviceId: deviceId, name: deviceName, platform: platform).catchError((_) {});
        } else {
          connectionState = ServerConnectionState.authRequired;
        }
        notifyListeners();
        return true;
      }

      serverUrl = '';
      api.setBaseUrl('');
      connectionState = ServerConnectionState.serverNotFound;
      notifyListeners();
      return false;
    } finally {
      _isRediscovering = false;
    }
  }

  void _bindMessageNotifications() {
    _msgNotifSub?.cancel();
    _msgNotifSub = socket.messageStream.listen((msg) async {
      final selfId = userId.isNotEmpty ? userId : deviceId;
      if (msg.senderId == selfId || msg.senderId == deviceId) return;
      if (msg.type == 'call_event') return;

      if (msg.id.isNotEmpty && !msg.delivered) {
        socket.emitMessageDelivered(msg.id, msg.roomId);
      }

      final enabled = await storage.getNotificationsEnabled();
      if (!enabled) return;

      if (msg.roomId != activeChatRoomId) {
        if (isAppInForeground) {
          foregroundBannerMessage = msg;
          notifyListeners();
        } else {
          await notifications.showMessageNotification(
            dedupeId: msg.id.isNotEmpty ? msg.id : '${msg.roomId}_${msg.timestamp}',
            title: msg.isAdminMessage ? 'ADMIN (${msg.senderName})' : msg.senderName,
            body: msg.content.isNotEmpty ? msg.content : 'Shared ${msg.fileName}',
            payload: {
              'roomId': msg.roomId,
              'title': msg.senderName,
              'peerId': msg.senderId,
              'isGroup': msg.roomId.startsWith('group_'),
            },
          );
        }
      }
    });

    _bcastSub?.cancel();
    _bcastSub = socket.broadcastStream.listen((b) async {
      final enabled = await storage.getNotificationsEnabled();
      if (!enabled) return;
      if (isAppInForeground) {
        foregroundBannerBroadcast = b;
        notifyListeners();
      } else {
        await notifications.showMessageNotification(
          dedupeId: b.broadcastId,
          title: 'NEXORA Broadcast (${b.senderName})',
          body: b.content.isNotEmpty ? b.content : 'Shared ${b.fileName}',
          payload: {'broadcast': true},
        );
      }
    });
  }

  void dismissForegroundBanner() {
    foregroundBannerMessage = null;
    foregroundBannerBroadcast = null;
    notifyListeners();
  }

  Future<void> _loadDeviceInfo() async {
    try {
      final info = DeviceInfoPlugin();
      if (Platform.isAndroid) {
        final android = await info.androidInfo;
        deviceName = '${android.brand} ${android.model}'.trim();
        platform = 'Android ${android.version.release}';
      }
    } catch (_) {}
  }

  Future<void> connectToServer(String rawInput) async {
    var normalized = rawInput.trim();
    if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
      normalized = 'http://$normalized';
    }
    normalized = normalized.replaceAll(RegExp(r'/+$'), '');

    final info = await api.checkServer(normalized);
    final confirmedUrl = normalized;
    final sid = info['serverId']?.toString() ?? '';
    if (sid.isNotEmpty) {
      serverId = sid;
      await storage.setServerId(sid);
    }

    serverUrl = confirmedUrl;
    api.setBaseUrl(confirmedUrl);
    await storage.setServerUrl(confirmedUrl);
    connectionState = isAuthenticated
        ? ServerConnectionState.connected
        : ServerConnectionState.authRequired;
    api.announceRadar(deviceId: deviceId, name: deviceName, platform: platform).catchError((_) {});
    notifyListeners();
  }

  Future<void> login(String user, String password) async {
    final res = await api.login(user, password);
    final token = res['token']?.toString() ?? '';
    final u = res['user'] as Map<String, dynamic>? ?? {};

    await storage.setToken(token);
    authToken = token;
    userId = u['id']?.toString() ?? '';
    userName = u['name']?.toString() ?? user;
    username = u['username']?.toString() ?? user;

    await storage.saveUserProfile(
      userId: userId,
      name: userName,
      username: username,
      deviceName: deviceName,
    );

    await api.linkDeviceToUser(deviceId).catchError((_) {});

    isAuthenticated = true;
    socket.connect(serverUrl, token);
    await PermissionService.requestNotificationPermission();
    notifyListeners();
  }

  Future<void> register({
    required String usernameInput,
    required String nameInput,
    required String password,
    String email = '',
  }) async {
    final res = await api.register(
      username: usernameInput,
      name: nameInput,
      password: password,
      email: email,
    );
    final token = res['token']?.toString() ?? '';
    final u = res['user'] as Map<String, dynamic>? ?? {};

    await storage.setToken(token);
    authToken = token;
    userId = u['id']?.toString() ?? '';
    userName = u['name']?.toString() ?? nameInput;
    username = u['username']?.toString() ?? usernameInput;

    await storage.saveUserProfile(
      userId: userId,
      name: userName,
      username: username,
      deviceName: deviceName,
    );

    isAuthenticated = true;
    socket.connect(serverUrl, token);
    await PermissionService.requestNotificationPermission();
    notifyListeners();
  }

  Future<String?> completePairing({String? code, String? qrToken, String displayUser = ''}) async {
    final res = await api.requestPairing(
      code: code,
      qrToken: qrToken,
      deviceId: deviceId,
      name: deviceName,
      platform: platform,
      userName: displayUser,
    );

    if (res['status'] == 'pending_approval') {
      return res['sessionId']?.toString();
    }

    await _applyPairedToken(res);
    return null;
  }

  Future<bool> checkPendingPairing(String sessionId) async {
    final res = await api.pollPairingStatus(sessionId, deviceId);
    if (res['status'] == 'approved' && res['token'] != null) {
      await _applyPairedToken(res);
      return true;
    }
    if (res['status'] == 'rejected' || res['status'] == 'expired') {
      throw ApiException('Pairing request was ${res['status']}.');
    }
    return false;
  }

  Future<void> _applyPairedToken(Map<String, dynamic> res) async {
    final token = res['token']?.toString() ?? '';
    final dev = res['device'] as Map<String, dynamic>? ?? {};
    await storage.setToken(token);
    authToken = token;

    userId = dev['userId']?.toString() ?? deviceId;
    userName = dev['ownerName']?.toString() ?? deviceName;
    username = deviceName;

    await storage.saveUserProfile(
      userId: userId,
      name: userName,
      username: username,
      deviceName: deviceName,
    );

    isAuthenticated = true;
    socket.connect(serverUrl, token);
    await PermissionService.requestNotificationPermission();
    notifyListeners();
  }

  Future<void> logout({bool keepServer = true}) async {
    await endCurrentCall(emitSignal: true);
    socket.disconnect();
    await storage.clearSession(keepServer: keepServer);
    isAuthenticated = false;
    isSocketConnected = false;
    userId = '';
    userName = '';
    username = '';
    if (!keepServer) {
      serverUrl = '';
      api.setBaseUrl('');
    }
    notifyListeners();
  }

  // --- WebRTC Calling ---

  void _bindCallSignalling() {
    _incomingSub = socket.callIncomingStream.listen((data) {
      final incomingId = data['callId']?.toString() ?? '';
      if (incomingId.isNotEmpty && incomingId == activeCallId && callPhase != CallPhase.idle) {
        return; // Deduplicate repeated incoming call events for the same callId
      }
      if (callPhase != CallPhase.idle) {
        // Already in a different call -> reject busy
        socket.emitCallReject({
          'callId': data['callId'],
          'to': data['from'],
        });
        return;
      }
      activeCallId = incomingId;
      activePeerId = data['from']?.toString() ?? '';
      activePeerName = data['callerName']?.toString() ?? 'Incoming Call';
      activeCallIsVideo = data['type'] == 'video' || data['type'] == 'screen';
      _pendingIncomingOffer = Map<String, dynamic>.from(data['offer'] ?? {});
      callPhase = CallPhase.incoming;
      notifyListeners();
      if (!isAppInForeground) {
        notifications.showIncomingCallNotification(
          callId: activeCallId,
          callerName: activePeerName,
          isVideo: activeCallIsVideo,
        );
      }
    });

    _acceptedSub = socket.callAcceptedStream.listen((data) async {
      if (callPhase != CallPhase.outgoing) return;
      final eventCallId = data['callId']?.toString() ?? '';
      if (activeCallId.isNotEmpty && eventCallId.isNotEmpty && eventCallId != activeCallId) return;
      if (eventCallId.isNotEmpty) activeCallId = eventCallId;
      callPhase = CallPhase.connecting;
      notifyListeners();
      if (data['answer'] is Map) {
        await webrtc.applyAnswer(Map<String, dynamic>.from(data['answer']));
      }
    });

    _candidateSub = socket.callCandidateStream.listen((data) async {
      final eventCallId = data['callId']?.toString() ?? '';
      if (activeCallId.isNotEmpty && eventCallId.isNotEmpty && eventCallId != activeCallId) return;
      if (data['candidate'] is Map) {
        await webrtc.addIceCandidate(Map<String, dynamic>.from(data['candidate']));
      }
    });

    _renegSub = socket.callRenegotiateStream.listen((data) async {
      if (data['offer'] is Map && activePeerId.isNotEmpty) {
        final answer = await webrtc.handleRemoteRenegotiate(Map<String, dynamic>.from(data['offer']));
        socket.emitCallRenegotiateAnswer({
          'callId': data['callId'] ?? activeCallId,
          'to': data['from'] ?? activePeerId,
          'answer': answer,
        });
      }
    });

    _renegAnsSub = socket.callRenegotiateAnswerStream.listen((data) async {
      if (data['answer'] is Map) {
        await webrtc.applyAnswer(Map<String, dynamic>.from(data['answer']));
      }
    });

    _supJoinSub = socket.supervisorJoinedStream.listen((data) async {
      final sessionId = data['supervisorSessionId']?.toString() ?? '';
      final supId = data['supervisorId']?.toString() ?? '';
      final supName = data['supervisorName']?.toString() ?? adminName;

      // Deduplicate by supervisorSessionId so reconnects/duplicate events never flicker or recreate PCs
      if (sessionId.isNotEmpty &&
          sessionId == _activeSupervisorSessionId &&
          supervisorConnected) {
        return;
      }
      _activeSupervisorSessionId = sessionId;
      supervisorConnected = true;
      supervisorName = supName;
      notifyListeners();

      if (supId.isNotEmpty && activeCallId.isNotEmpty) {
        final selfId = userId.isNotEmpty ? userId : deviceId;
        final selfName = userName.isNotEmpty ? userName : deviceName;
        final offer = await webrtc.createSupervisorOffer(
          supId,
          onIceCandidate: (cand) {
            socket.emitSupervisorCandidate({
              'callId': activeCallId,
              'to': supId,
              'participantId': selfId,
              'candidate': cand,
            });
          },
        );
        if (offer != null) {
          socket.emitSupervisorOffer({
            'callId': activeCallId,
            'to': supId,
            'participantId': selfId,
            'participantName': selfName,
            'offer': offer,
            'callType': activeCallIsVideo ? 'video' : 'voice',
          });
        }
      }
    });

    _supLeftSub = socket.supervisorLeftStream.listen((data) async {
      final sessionId = data['supervisorSessionId']?.toString() ?? '';
      if (sessionId.isNotEmpty &&
          _activeSupervisorSessionId.isNotEmpty &&
          sessionId != _activeSupervisorSessionId) {
        return;
      }
      final supId = data['supervisorId']?.toString() ?? '';
      _activeSupervisorSessionId = '';
      supervisorConnected = false;
      supervisorName = '';
      if (supId.isNotEmpty) {
        await webrtc.closeSupervisorPeer(supId);
      } else {
        await webrtc.closeAllSupervisorPeers();
      }
      notifyListeners();
    });

    _supAnsSub = socket.supervisorAnswerStream.listen((data) async {
      final fromId = data['from']?.toString() ?? '';
      if (fromId.isNotEmpty && data['answer'] is Map) {
        await webrtc.applySupervisorAnswer(fromId, Map<String, dynamic>.from(data['answer']));
      }
    });

    _supCandSub = socket.supervisorCandidateStream.listen((data) async {
      final fromId = data['from']?.toString() ?? '';
      if (fromId.isNotEmpty && data['candidate'] is Map) {
        await webrtc.addSupervisorIceCandidate(
          fromId,
          Map<String, dynamic>.from(data['candidate']),
        );
      }
    });

    _rejectedSub = socket.callRejectedStream.listen((_) async {
      await _cleanupCallState();
    });

    _endedSub = socket.callEndedStream.listen((_) async {
      await _cleanupCallState();
    });

    _rtcRemoteReadySub?.cancel();
    _rtcRemoteReadySub = webrtc.remoteStreamReadyStream.listen((_) {
      notifyListeners();
    });

    _rtcStateSub = webrtc.connectionStateStream.listen((state) {
      if (state == RTCPeerConnectionState.RTCPeerConnectionStateConnected) {
        if (callPhase != CallPhase.connected) {
          callPhase = CallPhase.connected;
          _startCallTimer();
          notifyListeners();
        }
      } else if (state == RTCPeerConnectionState.RTCPeerConnectionStateFailed ||
          state == RTCPeerConnectionState.RTCPeerConnectionStateClosed) {
        _cleanupCallState();
      }
    });
  }

  Future<bool> startCall({
    required String peerId,
    required String peerName,
    required bool isVideo,
  }) async {
    if (callPhase != CallPhase.idle) return false;

    final granted = isVideo
        ? await PermissionService.requestVideoCallPermissions()
        : await PermissionService.requestAudioCallPermissions();
    if (!granted) return false;

    activePeerId = peerId;
    activePeerName = peerName;
    activeCallIsVideo = isVideo;
    activeCallId = '';
    callSeconds = 0;
    callPhase = CallPhase.outgoing;
    await WakelockPlus.enable().catchError((_) {});
    notifyListeners();

    await webrtc.startLocalMedia(isVideo: isVideo);
    await webrtc.createPeer(onIceCandidate: (cand) {
      socket.emitCallCandidate({
        'callId': activeCallId,
        'to': activePeerId,
        'candidate': cand,
      });
    });

    final offer = await webrtc.createOffer();
    socket.emitCallOffer({
      'to': activePeerId,
      'receiverName': activePeerName,
      'offer': offer,
      'type': isVideo ? 'video' : 'voice',
    });

    return true;
  }

  Future<bool> acceptIncomingCall() async {
    if (callPhase != CallPhase.incoming || _pendingIncomingOffer == null) return false;
    await notifications.cancelCallNotification(activeCallId);

    final granted = activeCallIsVideo
        ? await PermissionService.requestVideoCallPermissions()
        : await PermissionService.requestAudioCallPermissions();
    if (!granted) {
      rejectIncomingCall();
      return false;
    }

    callPhase = CallPhase.connecting;
    await WakelockPlus.enable().catchError((_) {});
    notifyListeners();

    await webrtc.startLocalMedia(isVideo: activeCallIsVideo);
    await webrtc.createPeer(onIceCandidate: (cand) {
      socket.emitCallCandidate({
        'callId': activeCallId,
        'to': activePeerId,
        'candidate': cand,
      });
    });

    final answer = await webrtc.createAnswer(_pendingIncomingOffer!);
    socket.emitCallAnswer({
      'callId': activeCallId,
      'to': activePeerId,
      'answer': answer,
    });
    _pendingIncomingOffer = null;
    return true;
  }

  void rejectIncomingCall() {
    notifications.cancelCallNotification(activeCallId);
    if (activePeerId.isNotEmpty) {
      socket.emitCallReject({'callId': activeCallId, 'to': activePeerId});
    }
    _cleanupCallState();
  }

  Future<void> endCurrentCall({bool emitSignal = true}) async {
    if (emitSignal && activePeerId.isNotEmpty) {
      socket.emitCallEnd({'callId': activeCallId, 'to': activePeerId});
    }
    await _cleanupCallState();
  }

  Future<void> toggleScreenShare() async {
    if (callPhase != CallPhase.connected && callPhase != CallPhase.connecting) return;
    try {
      final offer = webrtc.isScreenSharing
          ? await webrtc.stopScreenShare()
          : await webrtc.startScreenShare();
      if (offer != null && activePeerId.isNotEmpty) {
        socket.emitCallRenegotiate({
          'callId': activeCallId,
          'to': activePeerId,
          'offer': offer,
          'screenSharing': webrtc.isScreenSharing,
        });
      }
      notifyListeners();
    } catch (_) {
      // Permission denied or cancelled by user
    }
  }

  void _startCallTimer() {
    _callTimer?.cancel();
    _heartbeatTimer?.cancel();
    _networkWatchTimer?.cancel();
    callSeconds = 0;
    _callTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      callSeconds += 1;
      notifyListeners();
    });
    _heartbeatTimer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (activeCallId.isNotEmpty && callPhase != CallPhase.idle) {
        socket.emitCallHeartbeat({'callId': activeCallId});
      }
    });
  }

  Future<void> refreshActiveOperation() async {
    try {
      final res = await api.getMyActiveOperation();
      final op = res['operation'] as Map<String, dynamic>?;
      final team = res['team'] as Map<String, dynamic>?;
      final members = (res['members'] as List<dynamic>? ?? [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();

      fieldOps.activeOperation = op;
      fieldOps.activeTeam = team;
      fieldOps.operationMembers = members;

      final selfId = userId.isNotEmpty ? userId : deviceId;
      // Independent live GPS tracking whenever authenticated (not gated on SOS)
      if (op == null || op['status'] == 'active') {
        await fieldOps.startLocationTracking(
          userId: selfId,
          deviceId: deviceId,
          isServerConnected: isSocketConnected,
        );
      } else {
        await fieldOps.stopLocationTracking();
      }
      notifyListeners();
    } catch (_) {
      // Even if active-operation fetch fails, start GPS tracking if authenticated
      final selfId = userId.isNotEmpty ? userId : deviceId;
      if (isAuthenticated && !fieldOps.isTracking) {
        await fieldOps.startLocationTracking(
          userId: selfId,
          deviceId: deviceId,
          isServerConnected: isSocketConnected,
        );
      }
    }
  }

  Future<void> _syncPendingEmergencies() async {
    try {
      final list = await api.getEmergencies();
      for (final e in list) {
        final eid = e['emergencyId']?.toString() ?? '';
        final st = e['status']?.toString() ?? '';
        final senderUid = e['userId']?.toString() ?? '';
        if (eid.isEmpty || senderUid == userId) continue;
        if (e['acknowledgedAt'] != null) continue;
        if (st != 'delivered' && st != 'triggered') continue;
        final key = 'sos:$eid';
        if (_notifiedAlertKeys.contains(key)) continue;
        _notifiedAlertKeys.add(key);
        if (!activeAlerts.any((a) => a['alertKey'] == key)) {
          activeAlerts = [
            ...activeAlerts,
            {
              'alertKey': key,
              'kind': 'sos',
              'id': eid,
              'userId': senderUid,
              'userName': e['userName'] ?? 'Team Member',
              'operationId': e['operationId'] ?? '',
              'operationName': e['operationName'] ?? '',
              'latitude': e['latitude'],
              'longitude': e['longitude'],
              'accuracy': e['accuracy'],
              'timestamp': e['deliveredAt'] ?? e['createdAt'] ?? DateTime.now().toIso8601String(),
            },
          ];
        }
      }
      if (activeAlerts.isNotEmpty) notifyListeners();
    } catch (_) {}
  }

  Future<Map<String, dynamic>> triggerSos() async {
    final selfId = userId.isNotEmpty ? userId : deviceId;
    return fieldOps.triggerSos(
      userId: selfId,
      deviceId: deviceId,
      isServerConnected: isSocketConnected,
    );
  }

  void setAlertPopupMinimized(bool minimized) {
    alertPopupMinimized = minimized;
    notifyListeners();
  }

  void acknowledgeAlert(Map<String, dynamic> alert) {
    final key = alert['alertKey']?.toString() ?? '';
    activeAlerts = activeAlerts.where((a) => a['alertKey'] != key).toList();
    if (activeAlerts.isEmpty) alertPopupMinimized = false;
    notifyListeners();
  }

  Future<void> _refreshAdminProfile() async {
    try {
      final info = await api.getAdminInfo();
      if (info != null) {
        adminId = info['id']?.toString() ?? adminId;
        final name = info['name']?.toString() ?? '';
        if (name.isNotEmpty) {
          adminName = name;
          notifyListeners();
        }
      }
    } catch (_) {}
  }

  Future<void> _cleanupCallState() async {
    if (_isCleaningUpCall) return;
    _isCleaningUpCall = true;
    try {
      final oldCallId = activeCallId;
      if (oldCallId.isNotEmpty) {
        notifications.cancelCallNotification(oldCallId);
      }
      _callTimer?.cancel();
      _callTimer = null;
      _heartbeatTimer?.cancel();
      _heartbeatTimer = null;
      _pendingIncomingOffer = null;
      callSeconds = 0;
      callPhase = CallPhase.idle;
      activeCallId = '';
      activePeerId = '';
      activePeerName = '';
      _activeSupervisorSessionId = '';
      supervisorConnected = false;
      supervisorName = '';
      await webrtc.endCall();
      await WakelockPlus.disable().catchError((_) {});
      notifyListeners();
    } finally {
      _isCleaningUpCall = false;
    }
  }

  @override
  void dispose() {
    _callTimer?.cancel();
    _heartbeatTimer?.cancel();
    _networkWatchTimer?.cancel();
    _discoverySub?.cancel();
    _connSub?.cancel();
    _revokedSub?.cancel();
    _msgNotifSub?.cancel();
    _bcastSub?.cancel();
    _incomingSub?.cancel();
    _acceptedSub?.cancel();
    _candidateSub?.cancel();
    _renegSub?.cancel();
    _renegAnsSub?.cancel();
    _rejectedSub?.cancel();
    _endedSub?.cancel();
    _supJoinSub?.cancel();
    _supLeftSub?.cancel();
    _supAnsSub?.cancel();
    _supCandSub?.cancel();
    _adminProfSub?.cancel();
    _opUpdSub?.cancel();
    _opDelSub?.cancel();
    _chkCreatedSub?.cancel();
    _chkAckSub?.cancel();
    _adminLocSub?.cancel();
    _emergCreatedSub?.cancel();
    _emergUpdatedSub?.cancel();
    _rtcStateSub?.cancel();
    _rtcRemoteReadySub?.cancel();
    fieldOps.dispose();
    discovery.dispose();
    socket.dispose();
    webrtc.dispose();
    super.dispose();
  }
}
