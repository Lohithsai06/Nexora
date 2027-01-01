import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/services.dart';
import '../models/models.dart';

class DiscoveryService {
  static const int radarUdpPort = 41234;
  static const MethodChannel _telemetryChannel = MethodChannel('nexora/device_telemetry');

  RawDatagramSocket? _socket;
  RawDatagramSocket? _probeSocket;
  final Map<String, DiscoveredServer> _servers = {};
  final _serversController = StreamController<List<DiscoveredServer>>.broadcast();
  Timer? _heartbeatTimer;
  Timer? _pruneTimer;
  bool _subnetScanRunning = false;

  Stream<List<DiscoveredServer>> get serversStream => _serversController.stream;
  List<DiscoveredServer> get currentServers => _servers.values.toList();

  Future<void> _acquireMulticastLock() async {
    if (!Platform.isAndroid) return;
    try {
      await _telemetryChannel.invokeMethod('acquireMulticastLock');
    } catch (_) {}
  }

  Future<void> _releaseMulticastLock() async {
    if (!Platform.isAndroid) return;
    try {
      await _telemetryChannel.invokeMethod('releaseMulticastLock');
    } catch (_) {}
  }

  void _handleDatagram(Datagram dg, String deviceId, String deviceName, String platform) {
    try {
      final text = utf8.decode(dg.data);
      final json = jsonDecode(text) as Map<String, dynamic>;
      if (json['protocol'] != 'NEXORA_RADAR_V1') return;

      final type = json['type']?.toString();
      if (type == 'SERVER_ANNOUNCE' || type == 'SERVER_PROBE') {
        final server = DiscoveredServer.fromJson(json);
        if (server.serverUrl.isNotEmpty) {
          _servers[server.serverUrl] = server;
          _serversController.add(_servers.values.toList());
        }
        if (type == 'SERVER_PROBE') {
          sendDeviceHello(deviceId: deviceId, deviceName: deviceName, platform: platform);
        }
      }
    } catch (_) {
      // Ignore unrelated UDP packets
    }
  }

  Future<void> start({
    required String deviceId,
    required String deviceName,
    String platform = 'Android',
  }) async {
    await _acquireMulticastLock();

    if (_socket == null) {
      try {
        _socket = await RawDatagramSocket.bind(
          InternetAddress.anyIPv4,
          radarUdpPort,
          reuseAddress: true,
        );
        _socket!.broadcastEnabled = true;

        _socket!.listen((event) {
          if (event != RawSocketEvent.read) return;
          final dg = _socket?.receive();
          if (dg != null) _handleDatagram(dg, deviceId, deviceName, platform);
        });
      } catch (_) {
        // Port 41234 bind may fail on restricted OEMs; ephemeral probe socket still works
      }
    }

    if (_probeSocket == null) {
      try {
        _probeSocket = await RawDatagramSocket.bind(InternetAddress.anyIPv4, 0);
        _probeSocket!.broadcastEnabled = true;
        _probeSocket!.listen((event) {
          if (event != RawSocketEvent.read) return;
          final dg = _probeSocket?.receive();
          if (dg != null) _handleDatagram(dg, deviceId, deviceName, platform);
        });
      } catch (_) {}
    }

    await sendServerDiscover();
    sendDeviceHello(deviceId: deviceId, deviceName: deviceName, platform: platform);

    _heartbeatTimer?.cancel();
    _heartbeatTimer = Timer.periodic(const Duration(seconds: 6), (_) {
      sendDeviceHello(deviceId: deviceId, deviceName: deviceName, platform: platform);
    });

    _pruneTimer?.cancel();
    _pruneTimer = Timer.periodic(const Duration(seconds: 8), (_) {
      final now = DateTime.now();
      _servers.removeWhere((_, s) => now.difference(s.detectedAt).inSeconds > 20);
      _serversController.add(_servers.values.toList());
    });
  }

  void clearDiscoveredServers() {
    _servers.clear();
    _serversController.add(const []);
  }

  Future<List<InternetAddress>> _getBroadcastTargets() async {
    final targets = <String>{'255.255.255.255'};
    try {
      final ifaces = await NetworkInterface.list(type: InternetAddressType.IPv4);
      for (final iface in ifaces) {
        for (final addr in iface.addresses) {
          final parts = addr.address.split('.');
          if (parts.length == 4 && addr.address != '127.0.0.1' && !addr.address.startsWith('169.254.')) {
            targets.add('${parts[0]}.${parts[1]}.${parts[2]}.255');
          }
        }
      }
    } catch (_) {}
    return targets.map((ip) => InternetAddress(ip)).toList();
  }

  Future<List<String>> _getLocalSubnetsAndSelfIps() async {
    final subnets = <String>{};
    try {
      final ifaces = await NetworkInterface.list(type: InternetAddressType.IPv4);
      for (final iface in ifaces) {
        final lname = iface.name.toLowerCase();
        if (lname.contains('tun') || lname.contains('tap') || lname.contains('vpn') || lname.contains('rmnet')) {
          continue;
        }
        for (final addr in iface.addresses) {
          final ip = addr.address;
          if (ip == '127.0.0.1' || ip.startsWith('169.254.')) continue;
          final parts = ip.split('.');
          if (parts.length == 4) {
            subnets.add('${parts[0]}.${parts[1]}.${parts[2]}|$ip');
          }
        }
      }
    } catch (_) {}
    return subnets.toList();
  }

  Future<void> sendServerDiscover() async {
    await _acquireMulticastLock();
    final payload = utf8.encode(jsonEncode({
      'protocol': 'NEXORA_RADAR_V1',
      'type': 'SERVER_DISCOVER',
      'timestamp': DateTime.now().toIso8601String(),
    }));
    final targets = await _getBroadcastTargets();
    for (final target in targets) {
      try {
        _probeSocket?.send(payload, target, radarUdpPort);
      } catch (_) {}
      try {
        _socket?.send(payload, target, radarUdpPort);
      } catch (_) {}
    }
  }

  Future<List<DiscoveredServer>> scanLanSubnets({
    required Future<Map<String, dynamic>?> Function(String url) verifyUrl,
    List<int> ports = const [5000, 5001, 5002],
  }) async {
    if (_subnetScanRunning) return currentServers;
    _subnetScanRunning = true;
    try {
      final entries = await _getLocalSubnetsAndSelfIps();
      if (entries.isEmpty) return currentServers;

      final found = <DiscoveredServer>[];
      for (final port in ports) {
        for (final entry in entries) {
          final parts = entry.split('|');
          final prefix = parts[0];
          final selfIp = parts[1];

          final hosts = <String>[];
          for (var i = 1; i <= 254; i++) {
            final candidate = '$prefix.$i';
            if (candidate != selfIp) hosts.add(candidate);
          }

          const batchSize = 32;
          for (var offset = 0; offset < hosts.length; offset += batchSize) {
            final batch = hosts.skip(offset).take(batchSize).toList();
            await Future.wait(batch.map((host) async {
              final url = 'http://$host:$port';
              final info = await verifyUrl(url);
              if (info != null) {
                final server = DiscoveredServer.fromJson({...info, 'serverUrl': url});
                if (server.serverUrl.isNotEmpty) {
                  _servers[server.serverUrl] = server;
                  found.add(server);
                  _serversController.add(_servers.values.toList());
                }
              }
            }));
            if (found.isNotEmpty) return found;
          }
        }
      }
      return found;
    } finally {
      _subnetScanRunning = false;
    }
  }

  Future<DiscoveredServer?> discoverBestServer({
    String? expectedServerId,
    required Future<Map<String, dynamic>?> Function(String url) verifyUrl,
    Duration timeout = const Duration(seconds: 7),
    int preferredPort = 5000,
  }) async {
    await _acquireMulticastLock();
    clearDiscoveredServers();
    final deadline = DateTime.now().add(timeout);

    final completer = Completer<DiscoveredServer?>();
    late StreamSubscription sub;
    Timer? probeTimer;

    sub = serversStream.listen((list) async {
      for (final s in list) {
        if (completer.isCompleted) return;
        final urlsToTry = <String>[
          s.serverUrl,
          ...s.candidateHosts.map((h) => 'http://$h:${s.port}'),
        ];
        for (final u in urlsToTry) {
          final info = await verifyUrl(u);
          if (info != null && !completer.isCompleted) {
            final sid = info['serverId']?.toString() ?? '';
            if (expectedServerId == null || expectedServerId.isEmpty || sid.isEmpty || sid == expectedServerId) {
              completer.complete(DiscoveredServer.fromJson({...info, 'serverUrl': u}));
              return;
            }
          }
        }
      }
    });

    await sendServerDiscover();
    probeTimer = Timer.periodic(const Duration(milliseconds: 1100), (_) {
      if (DateTime.now().isAfter(deadline)) {
        if (!completer.isCompleted) completer.complete(null);
      } else {
        sendServerDiscover();
      }
    });

    // Wait up to 2.8s for fast UDP response before also launching HTTP /24 subnet fallback
    var result = await completer.future.timeout(
      const Duration(milliseconds: 2800),
      onTimeout: () => null,
    );

    if (result == null) {
      final portsToCheck = <int>{preferredPort, 5000, 5001, 5002}.toList();
      final scanned = await scanLanSubnets(verifyUrl: verifyUrl, ports: portsToCheck);
      for (final s in scanned) {
        if (expectedServerId == null || expectedServerId.isEmpty || s.serverId.isEmpty || s.serverId == expectedServerId) {
          result = s;
          break;
        }
      }
      if (result == null && !completer.isCompleted) {
        final remaining = deadline.difference(DateTime.now());
        if (remaining > Duration.zero) {
          result = await completer.future.timeout(remaining, onTimeout: () => null);
        }
      }
    }

    probeTimer.cancel();
    await sub.cancel();
    await _releaseMulticastLock();
    return result;
  }

  void sendDeviceHello({
    required String deviceId,
    required String deviceName,
    String platform = 'Android',
  }) {
    final payload = utf8.encode(jsonEncode({
      'protocol': 'NEXORA_RADAR_V1',
      'type': 'DEVICE_HELLO',
      'deviceId': deviceId,
      'name': deviceName,
      'platform': platform,
      'timestamp': DateTime.now().toIso8601String(),
    }));
    final socket = _probeSocket ?? _socket;
    if (socket == null) return;
    try {
      socket.send(payload, InternetAddress('255.255.255.255'), radarUdpPort);
    } catch (_) {}
  }

  void stop() {
    _heartbeatTimer?.cancel();
    _pruneTimer?.cancel();
    _socket?.close();
    _probeSocket?.close();
    _socket = null;
    _probeSocket = null;
    _releaseMulticastLock();
  }

  void dispose() {
    stop();
    if (!_serversController.isClosed) {
      _serversController.close();
    }
  }
}
