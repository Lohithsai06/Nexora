import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../core/utils/formatters.dart';
import '../../models/models.dart';
import '../../providers/app_provider.dart';
import '../files/file_preview_screen.dart';

class BroadcastScreen extends StatefulWidget {
  const BroadcastScreen({super.key});

  @override
  State<BroadcastScreen> createState() => _BroadcastScreenState();
}

class _BroadcastScreenState extends State<BroadcastScreen> {
  final _scrollController = ScrollController();
  List<BroadcastModel> _broadcasts = [];
  bool _loading = true;
  StreamSubscription? _bcastSub;
  StreamSubscription? _adminSub;

  @override
  void initState() {
    super.initState();
    _load();
    final sock = context.read<AppProvider>().socket;
    _bcastSub = sock.broadcastStream.listen((b) {
      if (!mounted) return;
      final exists = _broadcasts.any((x) => x.broadcastId == b.broadcastId);
      if (!exists) {
        setState(() => _broadcasts = [..._broadcasts, b]);
        _scrollToBottom();
      }
    });
    _adminSub = sock.adminProfileUpdatedStream.listen((_) => _load());
  }

  @override
  void dispose() {
    _bcastSub?.cancel();
    _adminSub?.cancel();
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final list = await context.read<AppProvider>().api.getBroadcasts();
      // Backend returns newest first -> reverse to chronological order
      final chronological = list.reversed.toList();
      if (mounted) {
        setState(() {
          _broadcasts = chronological;
          _loading = false;
        });
        _scrollToBottom();
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: const Row(
          children: [
            CircleAvatar(
              radius: 18,
              backgroundColor: NexoraTheme.primaryGreenSoft,
              child: Icon(Icons.campaign_rounded, color: NexoraTheme.primaryGreenDark, size: 20),
            ),
            SizedBox(width: 10),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Admin Broadcast', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                Text(
                  'Official Operational Announcements',
                  style: TextStyle(fontSize: 11, color: NexoraTheme.primaryGreen),
                ),
              ],
            ),
          ],
        ),
      ),
      body: Column(
        children: [
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator(color: NexoraTheme.primaryGreen))
                : _broadcasts.isEmpty
                    ? const Center(
                        child: Text(
                          'No broadcasts received yet.',
                          style: TextStyle(color: NexoraTheme.textSecondary),
                        ),
                      )
                    : RefreshIndicator(
                        color: NexoraTheme.primaryGreen,
                        onRefresh: _load,
                        child: ListView.builder(
                          controller: _scrollController,
                          padding: const EdgeInsets.all(14),
                          itemCount: _broadcasts.length,
                          itemBuilder: (_, i) {
                            final b = _broadcasts[i];
                            return Align(
                              alignment: Alignment.centerLeft,
                              child: Container(
                                margin: const EdgeInsets.only(bottom: 10),
                                padding: const EdgeInsets.all(14),
                                constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.85),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(color: NexoraTheme.primaryGreen.withValues(alpha: 0.45)),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                          decoration: BoxDecoration(
                                            color: NexoraTheme.primaryGreenSoft,
                                            borderRadius: BorderRadius.circular(6),
                                          ),
                                          child: const Text(
                                            'BROADCAST',
                                            style: TextStyle(
                                              fontSize: 9,
                                              fontWeight: FontWeight.w800,
                                              color: NexoraTheme.primaryGreenDark,
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 6),
                                        Text(
                                          b.senderName,
                                          style: const TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                            color: NexoraTheme.primaryGreenDark,
                                          ),
                                        ),
                                      ],
                                    ),
                                    if (b.content.isNotEmpty) ...[
                                      const SizedBox(height: 6),
                                      Text(b.content, style: const TextStyle(fontSize: 14)),
                                    ],
                                    if (b.fileId.isNotEmpty) ...[
                                      const SizedBox(height: 8),
                                      InkWell(
                                        onTap: () {
                                          Navigator.of(context).push(
                                            MaterialPageRoute(
                                              builder: (_) => FilePreviewScreen(
                                                fileId: b.fileId,
                                                fileName: b.fileName.isNotEmpty ? b.fileName : 'Attachment',
                                                size: b.fileSize,
                                                uploaderName: b.senderName,
                                              ),
                                            ),
                                          );
                                        },
                                        child: Container(
                                          padding: const EdgeInsets.all(10),
                                          decoration: BoxDecoration(
                                            color: NexoraTheme.bgWarm,
                                            borderRadius: BorderRadius.circular(10),
                                          ),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              const Icon(Icons.insert_drive_file_rounded, color: NexoraTheme.primaryGreen, size: 18),
                                              const SizedBox(width: 8),
                                              Flexible(
                                                child: Text(
                                                  '${b.fileName} (${formatBytes(b.fileSize)})',
                                                  overflow: TextOverflow.ellipsis,
                                                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ),
                                    ],
                                    const SizedBox(height: 6),
                                    Text(
                                      formatTimeShort(b.createdAt),
                                      style: const TextStyle(fontSize: 10, color: NexoraTheme.textSecondary),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                      ),
          ),
          SafeArea(
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 16),
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(top: BorderSide(color: NexoraTheme.borderLight)),
              ),
              child: const Text(
                'Broadcasts are read-only operational announcements from Admin.',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
