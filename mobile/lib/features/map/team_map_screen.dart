import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../core/utils/formatters.dart';
import '../../providers/app_provider.dart';

class _TileFetchState {
  bool osmReachable = true;
  DateTime? lastOsmFailureAt;

  bool canTryOsm() {
    if (osmReachable) return true;
    if (lastOsmFailureAt == null) return true;
    return DateTime.now().difference(lastOsmFailureAt!).inSeconds >= 20;
  }

  void markOsmFailed() {
    osmReachable = false;
    lastOsmFailureAt = DateTime.now();
  }

  void markOsmOk() {
    osmReachable = true;
    lastOsmFailureAt = null;
  }
}

class _ResilientTileImageProvider extends ImageProvider<_ResilientTileImageProvider> {
  final int z;
  final int x;
  final int y;
  final Directory? localDir;
  final String? lanBaseUrl;
  final bool allowOsmFallback;
  final _TileFetchState fetchState;
  final VoidCallback? onOsmOffline;

  const _ResilientTileImageProvider({
    required this.z,
    required this.x,
    required this.y,
    required this.localDir,
    required this.lanBaseUrl,
    required this.allowOsmFallback,
    required this.fetchState,
    this.onOsmOffline,
  });

  @override
  Future<_ResilientTileImageProvider> obtainKey(ImageConfiguration configuration) {
    return SynchronousFuture<_ResilientTileImageProvider>(this);
  }

  @override
  ImageStreamCompleter loadImage(
    _ResilientTileImageProvider key,
    ImageDecoderCallback decode,
  ) {
    return MultiFrameImageStreamCompleter(
      codec: _loadAsync(key, decode),
      scale: 1.0,
    );
  }

  Future<Uint8List?> _fetchBytes(String url, Duration timeout) async {
    final client = HttpClient();
    client.connectionTimeout = timeout;
    try {
      final req = await client.getUrl(Uri.parse(url)).timeout(timeout);
      req.headers.set('User-Agent', 'NEXORA-Mobile/2.0');
      final res = await req.close().timeout(timeout);
      if (res.statusCode == 200) {
        final bytes = await consolidateHttpClientResponseBytes(res).timeout(timeout);
        if (bytes.isNotEmpty) return bytes;
      }
      return null;
    } catch (_) {
      return null;
    } finally {
      client.close(force: true);
    }
  }

  Future<ui.Codec> _loadAsync(
    _ResilientTileImageProvider key,
    ImageDecoderCallback decode,
  ) async {
    // 1. Local cached tile file
    if (localDir != null) {
      final localFile = File('${localDir!.path}/$z/$x/$y.png');
      if (await localFile.exists()) {
        try {
          final bytes = await localFile.readAsBytes();
          if (bytes.isNotEmpty) {
            final buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
            return decode(buffer);
          }
        } catch (_) {}
      }
    }

    // 2. LAN server cached offline tile
    if (lanBaseUrl != null && lanBaseUrl!.isNotEmpty) {
      final lanBytes = await _fetchBytes(
        '$lanBaseUrl/$z/$x/$y.png',
        const Duration(milliseconds: 1500),
      );
      if (lanBytes != null) {
        final buffer = await ui.ImmutableBuffer.fromUint8List(lanBytes);
        return decode(buffer);
      }
    }

    // 3. OpenStreetMap fallback when online
    if (allowOsmFallback && fetchState.canTryOsm()) {
      final osmBytes = await _fetchBytes(
        'https://tile.openstreetmap.org/$z/$x/$y.png',
        const Duration(milliseconds: 2500),
      );
      if (osmBytes != null) {
        fetchState.markOsmOk();
        final buffer = await ui.ImmutableBuffer.fromUint8List(osmBytes);
        return decode(buffer);
      } else {
        fetchState.markOsmFailed();
        onOsmOffline?.call();
      }
    }

    // 4. Graceful offline tile fallback (never throws unhandled NetworkImage error)
    final buffer = await ui.ImmutableBuffer.fromUint8List(_offlinePlaceholderTile);
    return decode(buffer);
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is _ResilientTileImageProvider &&
        other.z == z &&
        other.x == x &&
        other.y == y &&
        other.localDir?.path == localDir?.path &&
        other.lanBaseUrl == lanBaseUrl &&
        other.allowOsmFallback == allowOsmFallback;
  }

  @override
  int get hashCode => Object.hash(z, x, y, localDir?.path, lanBaseUrl, allowOsmFallback);
}

class _LocalAndLanTileProvider extends TileProvider {
  final Directory? localDir;
  final String? lanBaseUrl;
  final bool allowOsmFallback;
  final _TileFetchState fetchState;
  final VoidCallback? onOsmOffline;

  _LocalAndLanTileProvider({
    this.localDir,
    this.lanBaseUrl,
    this.allowOsmFallback = true,
    required this.fetchState,
    this.onOsmOffline,
  });

  @override
  ImageProvider getImage(TileCoordinates coordinates, TileLayer options) {
    return _ResilientTileImageProvider(
      z: coordinates.z,
      x: coordinates.x,
      y: coordinates.y,
      localDir: localDir,
      lanBaseUrl: lanBaseUrl,
      allowOsmFallback: allowOsmFallback,
      fetchState: fetchState,
      onOsmOffline: onOsmOffline,
    );
  }
}

// 1x1 transparent PNG fallback when offline tile is not cached
final _offlinePlaceholderTile = Uint8List.fromList(<int>[
  0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00,
  0x0A, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
]);

class TeamMapScreen extends StatefulWidget {
  const TeamMapScreen({super.key});

  @override
  State<TeamMapScreen> createState() => _TeamMapScreenState();
}

class _TeamMapScreenState extends State<TeamMapScreen> {
  final MapController _mapController = MapController();
  final _TileFetchState _tileFetchState = _TileFetchState();
  List<Map<String, dynamic>> _members = [];
  Map<String, dynamic>? _selectedMember;
  Directory? _offlineDir;
  bool _loading = true;
  bool _downloadingMap = false;
  bool _mapReady = false;
  bool _hasFittedInitial = false;
  bool _tilesOffline = false;
  StreamSubscription? _locSub;
  StreamSubscription? _emergSub;

  @override
  void initState() {
    super.initState();
    _initMap();
  }

  Future<void> _initMap() async {
    final provider = context.read<AppProvider>();
    final op = provider.fieldOps.activeOperation;
    final regionId = op?['offlineMapRegion']?['regionId']?.toString() ?? '';
    if (regionId.isNotEmpty) {
      _offlineDir = await provider.fieldOps.getRegionTileDir(regionId);
    }
    await Future.wait([
      _loadLocations(fitCamera: true),
      provider.fieldOps.refreshAdminLocation().catchError((_) {}),
    ]);

    _locSub?.cancel();
    _locSub = provider.socket.locationLatestStream.listen((data) {
      final uid = data['userId']?.toString() ?? '';
      if (uid.isNotEmpty && mounted) {
        final idx = _members.indexWhere((m) => m['userId'] == uid);
        if (idx >= 0) {
          setState(() {
            _members[idx] = {
              ..._members[idx],
              'latitude': data['latitude'],
              'longitude': data['longitude'],
              'accuracy': data['accuracy'],
              'capturedAt': data['capturedAt'],
              'receivedAt': data['receivedAt'],
              'locationStatus': data['locationStatus'] ?? 'live',
              'connectionState': data['connectionState'] ?? 'connected',
            };
          });
          return;
        }
      }
      _loadLocations(fitCamera: false);
    });
    _emergSub?.cancel();
    _emergSub = provider.socket.emergencyCreatedStream.listen((_) => _loadLocations(fitCamera: false));
  }

  bool _isValidCoord(double? lat, double? lng) {
    if (lat == null || lng == null) return false;
    if (lat.isNaN || lng.isNaN) return false;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
    return !(lat == 0.0 && lng == 0.0);
  }

  List<LatLng> _collectValidPoints() {
    final provider = context.read<AppProvider>();
    final ops = provider.fieldOps;
    final pts = <LatLng>[];

    final selfPos = ops.currentPosition;
    if (selfPos != null && _isValidCoord(selfPos.latitude, selfPos.longitude)) {
      pts.add(LatLng(selfPos.latitude, selfPos.longitude));
    }

    final adminLoc = ops.adminLocation;
    final adminLat = (adminLoc?['latitude'] as num?)?.toDouble();
    final adminLng = (adminLoc?['longitude'] as num?)?.toDouble();
    if (_isValidCoord(adminLat, adminLng)) {
      pts.add(LatLng(adminLat!, adminLng!));
    }

    final baseStation = ops.activeOperation?['baseStation'] as Map<String, dynamic>?;
    final baseLat = (baseStation?['latitude'] as num?)?.toDouble();
    final baseLng = (baseStation?['longitude'] as num?)?.toDouble();
    if (_isValidCoord(baseLat, baseLng)) {
      pts.add(LatLng(baseLat!, baseLng!));
    }

    for (final m in _members) {
      final lat = (m['latitude'] as num?)?.toDouble();
      final lng = (m['longitude'] as num?)?.toDouble();
      if (_isValidCoord(lat, lng)) {
        pts.add(LatLng(lat!, lng!));
      }
    }
    return pts;
  }

  void _fitCameraToMarkers() {
    if (!_mapReady || !mounted) return;
    final pts = _collectValidPoints();
    if (pts.isEmpty) return;

    if (pts.length == 1) {
      _mapController.move(pts.first, 15.0);
      return;
    }

    final bounds = LatLngBounds.fromPoints(pts);
    // Avoid zero-area bounds when all markers are at identical coordinates
    if ((bounds.north - bounds.south).abs() < 0.0002 &&
        (bounds.east - bounds.west).abs() < 0.0002) {
      _mapController.move(pts.first, 15.0);
      return;
    }

    _mapController.fitCamera(
      CameraFit.bounds(
        bounds: bounds,
        padding: const EdgeInsets.all(56),
        maxZoom: 16.0,
      ),
    );
  }

  Future<void> _loadLocations({bool fitCamera = false}) async {
    final provider = context.read<AppProvider>();
    final opId = provider.fieldOps.activeOperation?['operationId']?.toString() ?? '';
    try {
      final list = await provider.api.getLiveLocations(operationId: opId);
      if (mounted) {
        setState(() {
          _members = list;
          _loading = false;
        });
        if (fitCamera || !_hasFittedInitial) {
          _hasFittedInitial = true;
          WidgetsBinding.instance.addPostFrameCallback((_) => _fitCameraToMarkers());
        }
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _downloadOfflineMap() async {
    final provider = context.read<AppProvider>();
    final regionId = provider.fieldOps.activeOperation?['offlineMapRegion']?['regionId']?.toString() ?? '';
    if (regionId.isEmpty) return;
    setState(() => _downloadingMap = true);
    try {
      final count = await provider.fieldOps.downloadOfflineRegion(regionId);
      _offlineDir = await provider.fieldOps.getRegionTileDir(regionId);
      if (mounted) {
        setState(() => _tilesOffline = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Offline map cached ($count tiles)')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Download failed: $e')));
      }
    } finally {
      if (mounted) setState(() => _downloadingMap = false);
    }
  }

  @override
  void dispose() {
    _locSub?.cancel();
    _emergSub?.cancel();
    _mapController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final ops = provider.fieldOps;
    final op = ops.activeOperation;
    final region = op?['offlineMapRegion'] as Map<String, dynamic>?;
    final regionId = region?['regionId']?.toString() ?? '';
    final hasOfflineRegion = regionId.isNotEmpty && ((region?['tileCount'] as num?)?.toInt() ?? 0) > 0;

    final selfPos = ops.currentPosition;
    final baseStation = op?['baseStation'] as Map<String, dynamic>?;
    final baseLat = (baseStation?['latitude'] as num?)?.toDouble();
    final baseLng = (baseStation?['longitude'] as num?)?.toDouble();

    final adminLoc = ops.adminLocation;
    final adminLat = (adminLoc?['latitude'] as num?)?.toDouble();
    final adminLng = (adminLoc?['longitude'] as num?)?.toDouble();

    LatLng initialCenter = const LatLng(20.0, 0.0);
    double initialZoom = 2.0;
    if (selfPos != null && _isValidCoord(selfPos.latitude, selfPos.longitude)) {
      initialCenter = LatLng(selfPos.latitude, selfPos.longitude);
      initialZoom = 14.0;
    } else if (_isValidCoord(adminLat, adminLng)) {
      initialCenter = LatLng(adminLat!, adminLng!);
      initialZoom = 14.0;
    } else if (_isValidCoord(baseLat, baseLng)) {
      initialCenter = LatLng(baseLat!, baseLng!);
      initialZoom = 14.0;
    } else {
      final firstWithCoords = _members.cast<Map<String, dynamic>?>().firstWhere(
            (m) => _isValidCoord(
              (m?['latitude'] as num?)?.toDouble(),
              (m?['longitude'] as num?)?.toDouble(),
            ),
            orElse: () => null,
          );
      if (firstWithCoords != null) {
        initialCenter = LatLng(
          (firstWithCoords['latitude'] as num).toDouble(),
          (firstWithCoords['longitude'] as num).toDouble(),
        );
        initialZoom = 14.0;
      }
    }

    final lanTileUrl = hasOfflineRegion && provider.isSocketConnected && provider.serverUrl.isNotEmpty
        ? '${provider.serverUrl}/api/maps/tiles/$regionId'
        : null;

    final markers = <Marker>[];
    if (_isValidCoord(baseLat, baseLng)) {
      markers.add(
        Marker(
          point: LatLng(baseLat!, baseLng!),
          width: 40,
          height: 40,
          child: const Icon(Icons.flag_circle_rounded, color: Color(0xFF1D5CE5), size: 34),
        ),
      );
    }

    if (_isValidCoord(adminLat, adminLng)) {
      markers.add(
        Marker(
          point: LatLng(adminLat!, adminLng!),
          width: 46,
          height: 46,
          child: GestureDetector(
            onTap: () => setState(() {
              _selectedMember = {
                'name': '${adminLoc?['adminName'] ?? 'Admin'} (Base Station)',
                'teamName': 'Command Center (${adminLoc?['source'] ?? 'manual'})',
                'latitude': adminLat,
                'longitude': adminLng,
                'accuracy': adminLoc?['accuracy'],
                'capturedAt': adminLoc?['updatedAt'],
                'locationStatus': 'live',
              };
            }),
            child: Container(
              decoration: BoxDecoration(
                color: const Color(0xFF111111),
                shape: BoxShape.circle,
                border: Border.all(color: Colors.amber, width: 2.5),
              ),
              child: const Icon(Icons.shield_rounded, color: Colors.amber, size: 22),
            ),
          ),
        ),
      );
    }

    if (selfPos != null && _isValidCoord(selfPos.latitude, selfPos.longitude)) {
      markers.add(
        Marker(
          point: LatLng(selfPos.latitude, selfPos.longitude),
          width: 42,
          height: 42,
          child: GestureDetector(
            onTap: () => setState(() {
              _selectedMember = {
                'name': '${provider.userName.isNotEmpty ? provider.userName : provider.deviceName} (You)',
                'teamName': 'Current Device',
                'latitude': selfPos.latitude,
                'longitude': selfPos.longitude,
                'accuracy': selfPos.accuracy,
                'capturedAt': selfPos.timestamp.toIso8601String(),
                'locationStatus': 'live',
              };
            }),
            child: Container(
              decoration: BoxDecoration(
                color: NexoraTheme.primaryGreen,
                shape: BoxShape.circle,
                border: Border.all(color: Colors.white, width: 3),
              ),
              child: const Icon(Icons.my_location_rounded, color: Colors.white, size: 20),
            ),
          ),
        ),
      );
    }

    for (final m in _members) {
      final lat = (m['latitude'] as num?)?.toDouble();
      final lng = (m['longitude'] as num?)?.toDouble();
      if (!_isValidCoord(lat, lng)) continue;
      final isSelf = m['userId'] == provider.userId;
      if (isSelf) continue;

      final hasEmergency = m['activeEmergency'] != null;
      final isLive = m['locationStatus'] == 'live';
      final isStaleOrLastKnown = m['locationStatus'] == 'stale' || m['locationStatus'] == 'last_known';
      final markerColor = hasEmergency
          ? NexoraTheme.dangerRed
          : isLive
              ? const Color(0xFF1D5CE5)
              : isStaleOrLastKnown
                  ? Colors.grey.shade600
                  : Colors.amber.shade700;

      markers.add(
        Marker(
          point: LatLng(lat!, lng!),
          width: 46,
          height: 46,
          child: GestureDetector(
            onTap: () => setState(() => _selectedMember = m),
            child: Column(
              children: [
                Container(
                  width: 32,
                  height: 32,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: markerColor,
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.white, width: 2),
                  ),
                  child: Text(
                    (m['name']?.toString() ?? 'U').substring(0, 1).toUpperCase(),
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 13),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(op != null ? 'Team Map • ${op['name']}' : 'Team Map'),
        actions: [
          if (hasOfflineRegion && provider.isSocketConnected)
            IconButton(
              icon: _downloadingMap
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.download_for_offline_outlined),
              tooltip: 'Download Offline Map',
              onPressed: _downloadingMap ? null : _downloadOfflineMap,
            ),
          IconButton(
            icon: const Icon(Icons.fit_screen_rounded),
            tooltip: 'Fit All Markers',
            onPressed: _fitCameraToMarkers,
          ),
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh Locations',
            onPressed: () {
              _tileFetchState.osmReachable = true;
              setState(() => _tilesOffline = false);
              provider.fieldOps.refreshAdminLocation().catchError((_) {});
              _loadLocations(fitCamera: true);
            },
          ),
        ],
      ),
      body: Column(
        children: [
          if (ops.gpsStatus == 'Permission Denied')
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              color: Colors.red.shade50,
              child: const Text(
                'Location permission denied. Enable GPS permission in Android Settings to broadcast your position.',
                style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Colors.red),
              ),
            )
          else if (_tilesOffline && _offlineDir == null)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              color: Colors.amber.shade100,
              child: const Text(
                'Offline map tiles unavailable without internet. GPS coordinates and member markers remain active.',
                style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
              ),
            ),
          Expanded(
            child: Stack(
              children: [
                Container(color: const Color(0xFFF3F1EC)),
                FlutterMap(
                  mapController: _mapController,
                  options: MapOptions(
                    initialCenter: initialCenter,
                    initialZoom: initialZoom,
                    onMapReady: () {
                      _mapReady = true;
                      if (!_hasFittedInitial && _collectValidPoints().isNotEmpty) {
                        _hasFittedInitial = true;
                        _fitCameraToMarkers();
                      }
                    },
                  ),
                  children: [
                    TileLayer(
                      urlTemplate: '{z}/{x}/{y}.png',
                      tileProvider: _LocalAndLanTileProvider(
                        localDir: _offlineDir,
                        lanBaseUrl: lanTileUrl,
                        allowOsmFallback: ops.wifi.connected || provider.isSocketConnected,
                        fetchState: _tileFetchState,
                        onOsmOffline: () {
                          if (mounted && !_tilesOffline) {
                            setState(() => _tilesOffline = true);
                          }
                        },
                      ),
                    ),
                    CircleLayer(
                      circles: [
                        if (_isValidCoord(adminLat, adminLng) && adminLoc?['accuracy'] != null)
                          CircleMarker(
                            point: LatLng(adminLat!, adminLng!),
                            radius: (adminLoc!['accuracy'] as num).toDouble(),
                            useRadiusInMeter: true,
                            color: Colors.amber.withValues(alpha: 0.10),
                            borderColor: Colors.amber.shade700,
                            borderStrokeWidth: 1.5,
                          ),
                        if (selfPos != null && _isValidCoord(selfPos.latitude, selfPos.longitude))
                          CircleMarker(
                            point: LatLng(selfPos.latitude, selfPos.longitude),
                            radius: selfPos.accuracy,
                            useRadiusInMeter: true,
                            color: NexoraTheme.primaryGreen.withValues(alpha: 0.14),
                            borderColor: NexoraTheme.primaryGreen,
                            borderStrokeWidth: 1.5,
                          ),
                        if (_selectedMember != null &&
                            _isValidCoord(
                              (_selectedMember!['latitude'] as num?)?.toDouble(),
                              (_selectedMember!['longitude'] as num?)?.toDouble(),
                            ) &&
                            _selectedMember!['accuracy'] != null)
                          CircleMarker(
                            point: LatLng(
                              (_selectedMember!['latitude'] as num).toDouble(),
                              (_selectedMember!['longitude'] as num).toDouble(),
                            ),
                            radius: (_selectedMember!['accuracy'] as num).toDouble(),
                            useRadiusInMeter: true,
                            color: const Color(0xFF1D5CE5).withValues(alpha: 0.12),
                            borderColor: const Color(0xFF1D5CE5),
                            borderStrokeWidth: 1.5,
                          ),
                      ],
                    ),
                    MarkerLayer(markers: markers),
                  ],
                ),
                if (_loading)
                  const Positioned(
                    top: 12,
                    right: 12,
                    child: Card(
                      child: Padding(
                        padding: EdgeInsets.all(8),
                        child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
                      ),
                    ),
                  ),
                if (selfPos != null && _isValidCoord(selfPos.latitude, selfPos.longitude))
                  Positioned(
                    bottom: _selectedMember != null ? 170 : 16,
                    right: 16,
                    child: FloatingActionButton.small(
                      backgroundColor: Colors.white,
                      foregroundColor: NexoraTheme.primaryGreen,
                      onPressed: () => _mapController.move(LatLng(selfPos.latitude, selfPos.longitude), 15),
                      child: const Icon(Icons.my_location_rounded),
                    ),
                  ),
                if (_selectedMember != null)
                  Positioned(
                    left: 12,
                    right: 12,
                    bottom: 12,
                    child: _buildSelectedMemberCard(_selectedMember!, selfPos),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSelectedMemberCard(Map<String, dynamic> m, Position? selfPos) {
    final lat = (m['latitude'] as num?)?.toDouble();
    final lng = (m['longitude'] as num?)?.toDouble();
    String distLabel = 'Distance unavailable';
    if (selfPos != null && _isValidCoord(lat, lng)) {
      final meters = Geolocator.distanceBetween(selfPos.latitude, selfPos.longitude, lat!, lng!);
      distLabel = meters >= 1000
          ? '${(meters / 1000).toStringAsFixed(2)} km away'
          : '${meters.round()} m away';
    }
    final status = m['locationStatus']?.toString() ?? '';
    final isLive = status == 'live';
    final hasEmergency = m['activeEmergency'] != null;

    return Card(
      elevation: 4,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    '${m['name']} ${m['teamName']?.toString().isNotEmpty == true ? "• ${m['teamName']}" : ""}',
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close, size: 18),
                  onPressed: () => setState(() => _selectedMember = null),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Wrap(
              spacing: 8,
              runSpacing: 4,
              children: [
                Chip(
                  label: Text(
                    hasEmergency ? 'EMERGENCY SOS' : isLive ? 'LIVE' : status == 'stale' ? 'STALE' : 'LAST KNOWN',
                    style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Colors.white),
                  ),
                  backgroundColor: hasEmergency
                      ? NexoraTheme.dangerRed
                      : isLive
                          ? NexoraTheme.primaryGreen
                          : status == 'stale'
                              ? Colors.grey.shade600
                              : Colors.amber.shade700,
                  visualDensity: VisualDensity.compact,
                ),
                Text(distLabel, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                if (m['accuracy'] != null)
                  Text('± ${(m['accuracy'] as num).round()} m', style: const TextStyle(fontSize: 12)),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              'Captured: ${m['capturedAt'] != null ? formatTimeShort(m['capturedAt'].toString()) : 'Never'}',
              style: const TextStyle(fontSize: 11, color: NexoraTheme.textSecondary),
            ),
          ],
        ),
      ),
    );
  }
}
