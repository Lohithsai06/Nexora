import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:battery_plus/battery_plus.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';
import 'api_service.dart';

class WifiTelemetry {
  final bool connected;
  final int rssi;
  final int percent;
  final String label;

  const WifiTelemetry({
    this.connected = false,
    this.rssi = -127,
    this.percent = 0,
    this.label = 'Disconnected',
  });
}

class FieldOpsService {
  static const _telemetryChannel = MethodChannel('nexora/device_telemetry');
  static const _pendingLocKey = 'nexora_pending_locations_v1';
  static const _pendingSosKey = 'nexora_pending_sos_v1';
  static const _adminLocKey = 'nexora_admin_location_v1';
  static const _pendingCheckInsKey = 'nexora_pending_checkins_v1';
  static const _lastStatusKey = 'nexora_last_synced_status_v1';

  final ApiService api;
  final Battery _battery = Battery();

  WifiTelemetry wifi = const WifiTelemetry();
  Position? currentPosition;
  String gpsStatus = 'Checking...'; // 'Live' | 'Permission Denied' | 'Disabled' | 'Unavailable'
  DateTime? lastLocalCapturedAt;
  DateTime? lastServerTransmittedAt;
  bool isTracking = false;
  bool isSyncingLocations = false;

  List<Map<String, dynamic>> pendingLocations = [];
  List<Map<String, dynamic>> pendingCheckIns = [];
  Map<String, dynamic>? lastSyncedStatus;
  bool isSubmittingStatus = false;
  String submittingStatusType = '';
  bool isSyncingCheckIns = false;
  Map<String, dynamic>? activeOrPendingSos;
  Map<String, dynamic>? adminLocation;
  Map<String, dynamic>? activeOperation;
  Map<String, dynamic>? activeTeam;
  List<Map<String, dynamic>> operationMembers = [];
  int cachedOfflineTileCount = 0;

  Timer? _wifiTimer;
  StreamSubscription<Position>? _posSub;
  DateTime? _lastQueuedAt;
  void Function()? onChanged;

  FieldOpsService(this.api);

  Future<void> init() async {
    await _loadQueues();
    await refreshWifiTelemetry();
    _wifiTimer?.cancel();
    _wifiTimer = Timer.periodic(const Duration(seconds: 6), (_) => refreshWifiTelemetry());
  }

  Future<void> _loadQueues() async {
    final prefs = await SharedPreferences.getInstance();
    final rawLocs = prefs.getString(_pendingLocKey);
    if (rawLocs != null && rawLocs.isNotEmpty) {
      try {
        final decoded = jsonDecode(rawLocs) as List<dynamic>;
        pendingLocations = decoded.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      } catch (_) {}
    }
    final rawSos = prefs.getString(_pendingSosKey);
    if (rawSos != null && rawSos.isNotEmpty) {
      try {
        activeOrPendingSos = Map<String, dynamic>.from(jsonDecode(rawSos) as Map);
      } catch (_) {}
    }
    final rawAdminLoc = prefs.getString(_adminLocKey);
    if (rawAdminLoc != null && rawAdminLoc.isNotEmpty) {
      try {
        adminLocation = Map<String, dynamic>.from(jsonDecode(rawAdminLoc) as Map);
      } catch (_) {}
    }
    final rawCheckIns = prefs.getString(_pendingCheckInsKey);
    if (rawCheckIns != null && rawCheckIns.isNotEmpty) {
      try {
        final decoded = jsonDecode(rawCheckIns) as List<dynamic>;
        pendingCheckIns = decoded.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      } catch (_) {}
    }
    final rawLastStatus = prefs.getString(_lastStatusKey);
    if (rawLastStatus != null && rawLastStatus.isNotEmpty) {
      try {
        lastSyncedStatus = Map<String, dynamic>.from(jsonDecode(rawLastStatus) as Map);
      } catch (_) {}
    }
  }

  Future<void> _savePendingCheckIns() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_pendingCheckInsKey, jsonEncode(pendingCheckIns));
  }

  Future<void> _saveLastSyncedStatus(Map<String, dynamic>? status) async {
    lastSyncedStatus = status;
    final prefs = await SharedPreferences.getInstance();
    if (status == null) {
      await prefs.remove(_lastStatusKey);
    } else {
      await prefs.setString(_lastStatusKey, jsonEncode(status));
    }
  }

  Future<void> updateAdminLocationCache(Map<String, dynamic>? loc) async {
    adminLocation = loc;
    final prefs = await SharedPreferences.getInstance();
    if (loc == null) {
      await prefs.remove(_adminLocKey);
    } else {
      await prefs.setString(_adminLocKey, jsonEncode(loc));
    }
    onChanged?.call();
  }

  Future<void> refreshAdminLocation() async {
    try {
      final loc = await api.getAdminLocation();
      if (loc != null) {
        await updateAdminLocationCache(loc);
      }
    } catch (_) {}
  }

  Future<void> _savePendingLocations() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_pendingLocKey, jsonEncode(pendingLocations));
  }

  Future<void> _savePendingSos() async {
    final prefs = await SharedPreferences.getInstance();
    if (activeOrPendingSos == null) {
      await prefs.remove(_pendingSosKey);
    } else {
      await prefs.setString(_pendingSosKey, jsonEncode(activeOrPendingSos));
    }
  }

  Future<void> refreshWifiTelemetry() async {
    try {
      final res = await _telemetryChannel.invokeMethod<Map<dynamic, dynamic>>('getWifiTelemetry');
      if (res != null) {
        wifi = WifiTelemetry(
          connected: res['connected'] == true,
          rssi: (res['rssi'] as num?)?.toInt() ?? -127,
          percent: (res['percent'] as num?)?.toInt() ?? 0,
          label: res['label']?.toString() ?? 'Disconnected',
        );
        onChanged?.call();
      }
    } catch (_) {}
  }

  Future<bool> ensureLocationPermission() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      gpsStatus = 'Disabled';
      onChanged?.call();
      return false;
    }

    var perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied) {
      perm = await Geolocator.requestPermission();
    }
    if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
      gpsStatus = 'Permission Denied';
      currentPosition = null;
      onChanged?.call();
      return false;
    }
    return true;
  }

  Future<void> startLocationTracking({
    required String userId,
    required String deviceId,
    required bool isServerConnected,
  }) async {
    final ok = await ensureLocationPermission();
    if (!ok) return;

    await stopLocationTracking();

    final policy = activeOperation?['trackingPolicy'] as Map<String, dynamic>?;
    final minDist = (policy?['minDistanceMeters'] as num?)?.toInt() ?? 15;
    final minIntervalSec = (policy?['minIntervalSeconds'] as num?)?.toInt() ?? 20;

    isTracking = true;
    gpsStatus = 'Acquiring...';
    onChanged?.call();

    try {
      final lastKnown = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high),
      );
      await _handleNewPosition(
        lastKnown,
        userId: userId,
        deviceId: deviceId,
        minIntervalSec: 0,
        isServerConnected: isServerConnected,
      );
    } catch (_) {
      gpsStatus = 'Unavailable';
      onChanged?.call();
    }

    _posSub = Geolocator.getPositionStream(
      locationSettings: AndroidSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: minDist,
        intervalDuration: Duration(seconds: minIntervalSec),
        foregroundNotificationConfig: const ForegroundNotificationConfig(
          notificationTitle: 'NEXORA Field Operations',
          notificationText: 'Active operation GPS tracking is running',
          enableWakeLock: true,
        ),
      ),
    ).listen(
      (pos) => _handleNewPosition(
        pos,
        userId: userId,
        deviceId: deviceId,
        minIntervalSec: minIntervalSec,
        isServerConnected: isServerConnected,
      ),
      onError: (_) {
        gpsStatus = 'Unavailable';
        onChanged?.call();
      },
    );
  }

  Future<void> _handleNewPosition(
    Position pos, {
    required String userId,
    required String deviceId,
    required int minIntervalSec,
    required bool isServerConnected,
  }) async {
    currentPosition = pos;
    gpsStatus = 'Live';
    final now = DateTime.now();

    if (_lastQueuedAt != null &&
        minIntervalSec > 0 &&
        now.difference(_lastQueuedAt!).inSeconds < minIntervalSec) {
      onChanged?.call();
      return;
    }

    _lastQueuedAt = now;
    lastLocalCapturedAt = now;

    int? battery;
    try {
      battery = await _battery.batteryLevel;
    } catch (_) {}

    final record = <String, dynamic>{
      'locationId': const Uuid().v4(),
      'userId': userId,
      'deviceId': deviceId,
      'operationId': activeOperation?['operationId']?.toString() ?? '',
      'teamId': activeTeam?['teamId']?.toString() ?? '',
      'latitude': pos.latitude,
      'longitude': pos.longitude,
      'accuracy': pos.accuracy,
      'altitude': pos.altitude,
      'speed': pos.speed,
      'heading': pos.heading,
      'batteryLevel': battery,
      'capturedAt': now.toUtc().toIso8601String(),
    };

    // Persist locally first so offline movements are never lost
    pendingLocations.add(record);
    if (pendingLocations.length > 500) {
      pendingLocations.removeRange(0, pendingLocations.length - 500);
    }
    await _savePendingLocations();
    onChanged?.call();

    if (isServerConnected) {
      await syncPendingLocations();
    }
  }

  Future<void> syncPendingLocations() async {
    if (isSyncingLocations || pendingLocations.isEmpty) return;
    isSyncingLocations = true;
    try {
      final batch = List<Map<String, dynamic>>.from(pendingLocations.take(100));
      final res = await api.postLocationBatch(batch);
      final syncedIds = (res['syncedIds'] as List<dynamic>? ?? []).map((e) => e.toString()).toSet();
      if (syncedIds.isNotEmpty) {
        pendingLocations.removeWhere((r) => syncedIds.contains(r['locationId']?.toString()));
        await _savePendingLocations();
        lastServerTransmittedAt = DateTime.now();
        onChanged?.call();
      }
    } catch (_) {
      // Retain local records until server acknowledges
    } finally {
      isSyncingLocations = false;
    }
  }

  Future<void> stopLocationTracking() async {
    await _posSub?.cancel();
    _posSub = null;
    isTracking = false;
    onChanged?.call();
  }

  // --- SOS Emergency (Persisted locally BEFORE delivery attempt) ---

  Future<Map<String, dynamic>> triggerSos({
    required String userId,
    required String deviceId,
    required bool isServerConnected,
  }) async {
    int? battery;
    try {
      battery = await _battery.batteryLevel;
    } catch (_) {}

    Position? pos = currentPosition;
    if (pos == null) {
      try {
        if (await ensureLocationPermission()) {
          pos = await Geolocator.getCurrentPosition(
            locationSettings: const LocationSettings(
              accuracy: LocationAccuracy.high,
              timeLimit: Duration(seconds: 4),
            ),
          );
          currentPosition = pos;
        }
      } catch (_) {}
    }

    final now = DateTime.now();
    final emergencyId = 'sos_${const Uuid().v4().substring(0, 10)}';
    final payload = <String, dynamic>{
      'emergencyId': emergencyId,
      'userId': userId,
      'deviceId': deviceId,
      'operationId': activeOperation?['operationId']?.toString() ?? '',
      'teamId': activeTeam?['teamId']?.toString() ?? '',
      'latitude': pos?.latitude,
      'longitude': pos?.longitude,
      'accuracy': pos?.accuracy,
      'locationCapturedAt': pos != null ? now.toUtc().toIso8601String() : null,
      'batteryLevel': battery,
      'lastCommunicationAt': lastServerTransmittedAt?.toUtc().toIso8601String(),
      'createdAt': now.toUtc().toIso8601String(),
      'status': isServerConnected ? 'sending' : 'pending_delivery',
    };

    activeOrPendingSos = payload;
    await _savePendingSos();
    onChanged?.call();

    if (isServerConnected) {
      await retryPendingSos();
    }
    return activeOrPendingSos!;
  }

  Future<void> retryPendingSos() async {
    final sos = activeOrPendingSos;
    if (sos == null) return;
    final st = sos['status']?.toString() ?? '';
    if (st != 'pending_delivery' && st != 'sending' && st != 'delivery_failed') return;

    try {
      final res = await api.triggerSos(sos);
      final serverSos = res['emergency'] as Map<String, dynamic>?;
      if (serverSos != null) {
        activeOrPendingSos = serverSos;
        await _savePendingSos();
        onChanged?.call();
      }
    } catch (_) {
      activeOrPendingSos = {...sos, 'status': 'pending_delivery'};
      await _savePendingSos();
      onChanged?.call();
    }
  }

  Future<void> cancelActiveSos({String note = 'Cancelled by user'}) async {
    final sos = activeOrPendingSos;
    if (sos == null) return;
    final eid = sos['emergencyId']?.toString() ?? '';
    final st = sos['status']?.toString() ?? '';
    if (st == 'pending_delivery' || st == 'delivery_failed') {
      activeOrPendingSos = null;
      await _savePendingSos();
      onChanged?.call();
      return;
    }
    if (eid.isNotEmpty) {
      await api.cancelSos(eid, note: note);
      activeOrPendingSos = null;
      await _savePendingSos();
      onChanged?.call();
    }
  }

  // --- Offline Map Region Tile Cache ---

  Future<Directory> getRegionTileDir(String regionId) async {
    final appDir = await getApplicationDocumentsDirectory();
    final dir = Directory('${appDir.path}/nexora_offline_maps/$regionId');
    if (!await dir.exists()) {
      await dir.create(recursive: true);
    }
    return dir;
  }

  Future<int> downloadOfflineRegion(String regionId) async {
    final manifest = await api.getMapRegionManifest(regionId);
    final dir = await getRegionTileDir(regionId);
    int saved = 0;
    for (final t in manifest) {
      final z = (t['z'] as num).toInt();
      final x = (t['x'] as num).toInt();
      final y = (t['y'] as num).toInt();
      final file = File('${dir.path}/$z/$x/$y.png');
      if (await file.exists()) {
        saved += 1;
        continue;
      }
      try {
        final bytes = await api.downloadMapTileBytes(regionId, z, x, y);
        await file.parent.create(recursive: true);
        await file.writeAsBytes(bytes);
        saved += 1;
      } catch (_) {}
    }
    cachedOfflineTileCount = saved;
    onChanged?.call();
    return saved;
  }

  Future<Map<String, dynamic>> submitStatusUpdate({
    required String type,
    required String label,
    String deviceId = '',
  }) async {
    if (isSubmittingStatus) {
      return {'synced': false, 'busy': true};
    }
    isSubmittingStatus = true;
    submittingStatusType = type;
    onChanged?.call();

    final pos = currentPosition;
    final opId = activeOperation?['operationId']?.toString() ?? '';
    final teamId = activeTeam?['teamId']?.toString() ?? '';
    final clientTs = DateTime.now().toIso8601String();
    final checkInId = 'chk_${const Uuid().v4().substring(0, 8)}';

    final payload = <String, dynamic>{
      'checkInId': checkInId,
      'type': type,
      'operationId': opId,
      'teamId': teamId,
      'deviceId': deviceId,
      'latitude': pos?.latitude,
      'longitude': pos?.longitude,
      'accuracy': pos?.accuracy,
      'clientTimestamp': clientTs,
    };

    try {
      final res = await api.createCheckIn(payload);
      await _saveLastSyncedStatus({
        'type': type,
        'label': label,
        'operationId': opId,
        'timestamp': clientTs,
      });
      return {'synced': true, 'checkIn': res['checkIn']};
    } on ApiException catch (e) {
      if (e.statusCode != null && e.statusCode! >= 400 && e.statusCode! < 500) {
        return {'synced': false, 'error': e.message};
      }
      pendingCheckIns.add({...payload, 'label': label});
      await _savePendingCheckIns();
      return {'synced': false, 'queued': true};
    } catch (_) {
      pendingCheckIns.add({...payload, 'label': label});
      await _savePendingCheckIns();
      return {'synced': false, 'queued': true};
    } finally {
      isSubmittingStatus = false;
      submittingStatusType = '';
      onChanged?.call();
    }
  }

  Future<void> syncPendingCheckIns() async {
    if (isSyncingCheckIns || pendingCheckIns.isEmpty) return;
    isSyncingCheckIns = true;
    try {
      final remaining = <Map<String, dynamic>>[];
      bool stopTrying = false;
      for (final item in List<Map<String, dynamic>>.from(pendingCheckIns)) {
        if (stopTrying) {
          remaining.add(item);
          continue;
        }
        try {
          final payload = Map<String, dynamic>.from(item)..remove('label');
          await api.createCheckIn(payload);
          await _saveLastSyncedStatus({
            'type': item['type']?.toString() ?? 'safe',
            'label': item['label']?.toString() ?? 'Updated',
            'operationId': item['operationId']?.toString() ?? '',
            'timestamp': item['clientTimestamp']?.toString() ?? DateTime.now().toIso8601String(),
          });
        } on ApiException catch (e) {
          if (e.statusCode != null && e.statusCode! >= 400 && e.statusCode! < 500) {
            // Permanent client rejection (e.g. not assigned); drop from queue
          } else {
            remaining.add(item);
            stopTrying = true;
          }
        } catch (_) {
          remaining.add(item);
          stopTrying = true;
        }
      }
      pendingCheckIns = remaining;
      await _savePendingCheckIns();
      onChanged?.call();
    } finally {
      isSyncingCheckIns = false;
    }
  }

  void dispose() {
    _wifiTimer?.cancel();
    _posSub?.cancel();
  }
}
