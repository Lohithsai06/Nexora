import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../core/permissions/permission_service.dart';
import '../../providers/app_provider.dart';
import 'qr_scanner_screen.dart';

class PairDeviceScreen extends StatefulWidget {
  final Map<String, dynamic>? initialQrData;
  const PairDeviceScreen({super.key, this.initialQrData});

  @override
  State<PairDeviceScreen> createState() => _PairDeviceScreenState();
}

class _PairDeviceScreenState extends State<PairDeviceScreen> {
  final _codeController = TextEditingController();
  final _nameController = TextEditingController();
  bool _submitting = false;
  bool _waitingApproval = false;
  String _error = '';
  Timer? _pollTimer;

  @override
  void initState() {
    super.initState();
    final qr = widget.initialQrData;
    if (qr != null) {
      _codeController.text = qr['code']?.toString() ?? '';
      if (qr['qrToken'] != null) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          _submitPairing(qrToken: qr['qrToken']?.toString());
        });
      }
    }
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _codeController.dispose();
    _nameController.dispose();
    super.dispose();
  }

  Future<void> _scanQr() async {
    final granted = await PermissionService.requestCameraPermission();
    if (!granted && mounted) {
      setState(() => _error = 'Camera permission is required to scan QR codes.');
      return;
    }
    if (!mounted) return;
    final raw = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const QrScannerScreen()),
    );
    if (raw == null || raw.isEmpty || !mounted) return;

    try {
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      final serverUrl = decoded['serverUrl']?.toString() ?? '';
      if (serverUrl.isNotEmpty) {
        await context.read<AppProvider>().connectToServer(serverUrl);
      }
      _codeController.text = decoded['code']?.toString() ?? '';
      await _submitPairing(qrToken: decoded['qrToken']?.toString());
    } catch (_) {
      _codeController.text = raw.trim();
      await _submitPairing();
    }
  }

  Future<void> _submitPairing({String? qrToken}) async {
    final code = _codeController.text.trim().toUpperCase();
    if ((qrToken == null || qrToken.isEmpty) && code.isEmpty) {
      setState(() => _error = 'Enter a pairing code (e.g. NEX-7F3D9) or scan a QR code.');
      return;
    }

    setState(() {
      _submitting = true;
      _error = '';
    });

    try {
      final provider = context.read<AppProvider>();
      final pendingSessionId = await provider.completePairing(
        code: code.isNotEmpty ? code : null,
        qrToken: qrToken,
        displayUser: _nameController.text.trim(),
      );

      if (!mounted) return;

      if (pendingSessionId != null) {
        setState(() {
          _waitingApproval = true;
          _submitting = false;
        });
        _startPolling(pendingSessionId);
      } else {
        Navigator.of(context).pushNamedAndRemoveUntil('/home', (_) => false);
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _submitting = false;
        });
      }
    }
  }

  void _startPolling(String sessionId) {
    _pollTimer?.cancel();
    _pollTimer = Timer.periodic(const Duration(seconds: 2), (_) async {
      try {
        final approved = await context.read<AppProvider>().checkPendingPairing(sessionId);
        if (approved && mounted) {
          _pollTimer?.cancel();
          Navigator.of(context).pushNamedAndRemoveUntil('/home', (_) => false);
        }
      } catch (e) {
        _pollTimer?.cancel();
        if (mounted) {
          setState(() {
            _waitingApproval = false;
            _error = e.toString();
          });
        }
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();

    return Scaffold(
      appBar: AppBar(title: const Text('Pair Device')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  children: [
                    Container(
                      width: 68,
                      height: 68,
                      decoration: BoxDecoration(
                        color: NexoraTheme.primaryGreenSoft,
                        borderRadius: BorderRadius.circular(18),
                      ),
                      child: const Icon(Icons.qr_code_2_rounded, size: 38, color: NexoraTheme.primaryGreen),
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'Connect to NEXORA Network',
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Server: ${provider.serverUrl.isNotEmpty ? provider.serverUrl : "Not connected"}',
                      style: const TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                    ),
                    const SizedBox(height: 20),

                    if (_waitingApproval) ...[
                      const CircularProgressIndicator(color: NexoraTheme.primaryGreen),
                      const SizedBox(height: 14),
                      const Text(
                        'Waiting for Administrator Approval...',
                        style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                      ),
                      const SizedBox(height: 4),
                      const Text(
                        'Ask the admin to click Approve on the Pair Device page.',
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                      ),
                    ] else ...[
                      TextField(
                        controller: _nameController,
                        decoration: const InputDecoration(
                          labelText: 'Your Display Name (optional)',
                          hintText: 'e.g. Sahana R',
                          prefixIcon: Icon(Icons.person_outline_rounded),
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _codeController,
                        textCapitalization: TextCapitalization.characters,
                        decoration: const InputDecoration(
                          labelText: 'Pairing Code',
                          hintText: 'NEX-7F3D9',
                          prefixIcon: Icon(Icons.pin_outlined),
                        ),
                      ),
                      if (_error.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        Text(
                          _error,
                          style: const TextStyle(color: NexoraTheme.dangerRed, fontSize: 12, fontWeight: FontWeight.w600),
                        ),
                      ],
                      const SizedBox(height: 16),
                      SizedBox(
                        width: double.infinity,
                        child: ElevatedButton(
                          onPressed: _submitting ? null : () => _submitPairing(),
                          child: _submitting
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                                )
                              : const Text('Pair with Code'),
                        ),
                      ),
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          onPressed: _submitting ? null : _scanQr,
                          icon: const Icon(Icons.qr_code_scanner_rounded),
                          label: const Text('Scan QR Code'),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
