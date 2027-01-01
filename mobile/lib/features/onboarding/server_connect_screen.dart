import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../providers/app_provider.dart';
import '../../shared/widgets/nexora_logo.dart';
import 'qr_scanner_screen.dart';

class ServerConnectScreen extends StatefulWidget {
  const ServerConnectScreen({super.key});

  @override
  State<ServerConnectScreen> createState() => _ServerConnectScreenState();
}

class _ServerConnectScreenState extends State<ServerConnectScreen> {
  final _ipController = TextEditingController();
  bool _connecting = false;
  String _error = '';
  Timer? _retryTimer;

  @override
  void initState() {
    super.initState();
    final provider = context.read<AppProvider>();
    if (provider.serverUrl.isNotEmpty &&
        (provider.connectionState == ServerConnectionState.connected ||
            provider.connectionState == ServerConnectionState.authRequired)) {
      _ipController.text = provider.serverUrl.replaceFirst(RegExp(r'^https?://'), '');
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      context.read<AppProvider>().scanNearbyServers();
    });
    _retryTimer = Timer.periodic(const Duration(seconds: 9), (_) {
      if (!mounted) return;
      final p = context.read<AppProvider>();
      if (p.discoveredServers.isEmpty && !p.isScanningServers) {
        p.scanNearbyServers();
      }
    });
  }

  @override
  void dispose() {
    _retryTimer?.cancel();
    _ipController.dispose();
    super.dispose();
  }

  Future<void> _connect(String url) async {
    if (url.trim().isEmpty) {
      setState(() => _error = 'Please enter the NEXORA server IP and port (e.g. 192.168.1.10:5000).');
      return;
    }
    setState(() {
      _connecting = true;
      _error = '';
    });
    try {
      await context.read<AppProvider>().connectToServer(url);
      if (!mounted) return;
      Navigator.of(context).pushReplacementNamed('/login');
    } catch (e) {
      setState(() => _error = 'Could not reach NEXORA server. Ensure both devices are on the same Wi-Fi.\n($e)');
    } finally {
      if (mounted) setState(() => _connecting = false);
    }
  }

  Future<void> _scanQrToConnect() async {
    final raw = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const QrScannerScreen()),
    );
    if (raw == null || raw.isEmpty || !mounted) return;

    try {
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      final serverUrl = decoded['serverUrl']?.toString() ?? '';
      if (serverUrl.isNotEmpty) {
        await context.read<AppProvider>().connectToServer(serverUrl);
        if (!mounted) return;
        Navigator.of(context).pushReplacementNamed('/pair', arguments: decoded);
        return;
      }
    } catch (_) {
      // Fallback if QR is a plain URL
      await _connect(raw);
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final servers = provider.discoveredServers;

    return Scaffold(
      backgroundColor: NexoraTheme.bgWarm,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 16),
              const NexoraLogo(size: 56, showText: true, showSubtitle: true),
              const SizedBox(height: 28),

              // Discovered Servers via NEXORA Radar
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.radar_rounded, color: NexoraTheme.primaryGreen, size: 20),
                          const SizedBox(width: 8),
                          const Expanded(
                            child: Text(
                              'Nearby NEXORA Servers',
                              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                            ),
                          ),
                          Text(
                            '${servers.length} found',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: NexoraTheme.primaryGreen,
                            ),
                          ),
                          const SizedBox(width: 4),
                          IconButton(
                            onPressed: provider.isScanningServers ? null : () => provider.scanNearbyServers(),
                            icon: provider.isScanningServers
                                ? const SizedBox(
                                    width: 16,
                                    height: 16,
                                    child: CircularProgressIndicator(strokeWidth: 2),
                                  )
                                : const Icon(Icons.refresh_rounded, size: 18, color: NexoraTheme.primaryGreen),
                            tooltip: 'Refresh LAN discovery',
                            visualDensity: VisualDensity.compact,
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      if (servers.isEmpty)
                        Text(
                          provider.isScanningServers
                              ? 'Searching Wi-Fi network for NEXORA Central Server...'
                              : 'No NEXORA server found on this Wi-Fi network. Retrying automatically — or connect manually / scan the admin QR code.',
                          style: const TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                        )
                      else
                        ...servers.map(
                          (s) => ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: const CircleAvatar(
                              backgroundColor: NexoraTheme.primaryGreenSoft,
                              child: Icon(Icons.dns_rounded, color: NexoraTheme.primaryGreen),
                            ),
                            title: Text(s.serverName, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
                            subtitle: Text('${s.ip}:${s.port}', style: const TextStyle(fontSize: 12)),
                            trailing: ElevatedButton(
                              onPressed: _connecting ? null : () => _connect(s.serverUrl),
                              style: ElevatedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8)),
                              child: const Text('Connect'),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),

              const SizedBox(height: 16),

              // Manual Connection Card
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text(
                        'Manual Server Connection',
                        style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                      ),
                      const SizedBox(height: 6),
                      const Text(
                        'Enter the LAN IP shown on the NEXORA Admin Dashboard (do not use localhost on a physical phone).',
                        style: TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _ipController,
                        keyboardType: TextInputType.url,
                        decoration: const InputDecoration(
                          labelText: 'Server IP : Port',
                          hintText: '192.168.1.10:5000',
                          prefixIcon: Icon(Icons.wifi_rounded),
                        ),
                      ),
                      if (_error.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: Colors.red.shade50,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: Colors.red.shade200),
                          ),
                          child: Text(
                            _error,
                            style: TextStyle(fontSize: 12, color: Colors.red.shade800),
                          ),
                        ),
                      ],
                      const SizedBox(height: 14),
                      ElevatedButton(
                        onPressed: _connecting ? null : () => _connect(_ipController.text),
                        child: _connecting
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : const Text('Connect to Server'),
                      ),
                      const SizedBox(height: 10),
                      OutlinedButton.icon(
                        onPressed: _connecting ? null : _scanQrToConnect,
                        icon: const Icon(Icons.qr_code_scanner_rounded),
                        label: const Text('Scan Admin QR Code'),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
