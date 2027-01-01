import 'dart:async';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';
import '../../app/theme.dart';
import '../../core/utils/formatters.dart';
import '../../models/models.dart';
import '../../providers/app_provider.dart';
import '../../shared/widgets/avatar_badge.dart';
import '../calls/call_screen.dart';
import '../files/file_preview_screen.dart';

class ChatScreen extends StatefulWidget {
  final String roomId;
  final String title;
  final String peerId;
  final bool isGroup;

  const ChatScreen({
    super.key,
    required this.roomId,
    required this.title,
    required this.peerId,
    required this.isGroup,
  });

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> with WidgetsBindingObserver {
  final _textController = TextEditingController();
  final _scrollController = ScrollController();
  List<MessageModel> _messages = [];
  bool _loading = true;
  bool _sending = false;
  bool _uploading = false;
  StreamSubscription? _msgSub;
  StreamSubscription? _statusSub;
  StreamSubscription? _deletedSub;
  StreamSubscription? _adminProfSub;
  late AppProvider _provider;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _provider = context.read<AppProvider>();
    _provider.activeChatRoomId = widget.roomId;
    _provider.socket.joinRoom(widget.roomId);
    _loadMessages();

    _msgSub = _provider.socket.messageStream.listen((msg) {
      if (msg.roomId != widget.roomId) return;
      _appendDeduplicated(msg);
      final selfId = _provider.userId.isNotEmpty ? _provider.userId : _provider.deviceId;
      if (msg.senderId != selfId && msg.senderId != _provider.deviceId) {
        _provider.socket.emitMessageRead(widget.roomId);
      }
    });

    _statusSub = _provider.socket.messageStatusStream.listen((st) {
      if (st['roomId'] != widget.roomId || !mounted) return;
      final msgId = st['messageId']?.toString();
      final newStatus = st['status']?.toString() ?? 'delivered';
      setState(() {
        _messages = _messages.map((m) {
          if (msgId != null && msgId.isNotEmpty && m.id == msgId) {
            return m.copyWith(status: newStatus, delivered: true, read: newStatus == 'read');
          }
          if ((msgId == null || msgId.isEmpty) && newStatus == 'read') {
            return m.copyWith(status: 'read', delivered: true, read: true);
          }
          return m;
        }).toList();
      });
    });

    _deletedSub = _provider.socket.messageDeletedStream.listen((data) {
      final deletedId = data['messageId']?.toString();
      if (deletedId == null || deletedId.isEmpty || !mounted) return;
      setState(() {
        _messages = _messages.where((m) => m.id != deletedId).toList();
      });
    });

    _adminProfSub = _provider.socket.adminProfileUpdatedStream.listen((_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) {
      _provider.api.markConversationRead(widget.roomId).catchError((_) {});
      _provider.socket.emitMessageRead(widget.roomId);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    if (_provider.activeChatRoomId == widget.roomId) {
      _provider.activeChatRoomId = '';
    }
    _msgSub?.cancel();
    _statusSub?.cancel();
    _deletedSub?.cancel();
    _adminProfSub?.cancel();
    _textController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _appendDeduplicated(MessageModel msg) {
    final exists = _messages.any(
      (m) =>
          (m.id.isNotEmpty && m.id == msg.id) ||
          (msg.clientId.isNotEmpty && m.clientId == msg.clientId),
    );
    if (!exists && mounted) {
      setState(() => _messages = [..._messages, msg]);
      _scrollToBottom();
    }
  }

  Future<void> _loadMessages() async {
    try {
      final api = _provider.api;
      final list = await api.getMessages(widget.roomId);
      await api.markConversationRead(widget.roomId).catchError((_) {});
      _provider.socket.emitMessageRead(widget.roomId);
      if (mounted) {
        setState(() {
          _messages = list;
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

  Future<void> _sendText() async {
    final text = _textController.text.trim();
    if (text.isEmpty || _sending) return;

    setState(() => _sending = true);
    final clientId = const Uuid().v4();
    try {
      final msg = await _provider.api.sendMessage(
            roomId: widget.roomId,
            receiverId: widget.isGroup ? null : widget.peerId,
            type: 'text',
            content: text,
            clientId: clientId,
          );
      _textController.clear();
      _appendDeduplicated(msg);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Send failed: $e')));
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _pickAndSendFile({required bool isImage, required bool isVideo}) async {
    File? selectedFile;
    if (isImage || isVideo) {
      final picker = ImagePicker();
      final picked = isImage
          ? await picker.pickImage(source: ImageSource.gallery, imageQuality: 85)
          : await picker.pickVideo(source: ImageSource.gallery);
      if (picked != null) selectedFile = File(picked.path);
    } else {
      final res = await FilePicker.pickFiles();
      if (res.isNotEmpty && res.first.path != null) {
        selectedFile = File(res.first.path!);
      }
    }
    if (selectedFile == null || !mounted) return;

    setState(() => _uploading = true);
    try {
      final api = _provider.api;
      final uploaded = await api.uploadFile(
        selectedFile,
        roomId: widget.roomId,
        receiverId: widget.isGroup ? '' : widget.peerId,
      );
      final msg = await api.sendMessage(
        roomId: widget.roomId,
        receiverId: widget.isGroup ? null : widget.peerId,
        type: isImage ? 'image' : isVideo ? 'video' : 'file',
        content: 'Shared ${uploaded.originalName}',
        fileId: uploaded.fileId,
        fileName: uploaded.originalName,
        fileSize: uploaded.size,
        clientId: const Uuid().v4(),
      );
      _appendDeduplicated(msg);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Upload failed: $e')));
      }
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  void _showAttachmentMenu() {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _AttachOption(
                icon: Icons.image_rounded,
                label: 'Image',
                onTap: () {
                  Navigator.pop(ctx);
                  _pickAndSendFile(isImage: true, isVideo: false);
                },
              ),
              _AttachOption(
                icon: Icons.videocam_rounded,
                label: 'Video',
                onTap: () {
                  Navigator.pop(ctx);
                  _pickAndSendFile(isImage: false, isVideo: true);
                },
              ),
              _AttachOption(
                icon: Icons.insert_drive_file_rounded,
                label: 'Document',
                onTap: () {
                  Navigator.pop(ctx);
                  _pickAndSendFile(isImage: false, isVideo: false);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _initiateCall(bool isVideo) async {
    if (widget.isGroup || widget.peerId.isEmpty) return;
    final ok = await _provider.startCall(
      peerId: widget.peerId,
      peerName: widget.title,
      isVideo: isVideo,
    );
    if (!mounted) return;
    if (!ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Microphone/camera permission is required for calls.')),
      );
      return;
    }
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CallScreen()));
  }

  void _openAttachmentPreview(MessageModel msg) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => FilePreviewScreen(
          fileId: msg.fileId,
          fileName: msg.fileName.isNotEmpty ? msg.fileName : 'Attachment',
          category: msg.type == 'image' ? 'images' : msg.type == 'video' ? 'videos' : 'documents',
          size: msg.fileSize,
          uploaderName: msg.senderName,
        ),
      ),
    );
  }

  Widget _buildStatusTick(MessageModel m) {
    if (m.status == 'read' || m.read) {
      return const Icon(Icons.done_all_rounded, size: 15, color: Color(0xFFFDE047));
    }
    if (m.status == 'delivered' || m.delivered) {
      return const Icon(Icons.done_all_rounded, size: 15, color: Colors.white70);
    }
    return const Icon(Icons.check_rounded, size: 14, color: Colors.white70);
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final selfId = provider.userId.isNotEmpty ? provider.userId : provider.deviceId;
    final headerTitle =
        (!widget.isGroup && provider.adminId.isNotEmpty && widget.peerId == provider.adminId)
            ? provider.adminName
            : widget.title;

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Row(
          children: [
            AvatarBadge(name: headerTitle, radius: 18, isGroup: widget.isGroup),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(headerTitle, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                  Text(
                    widget.isGroup ? 'Group Chat' : 'Local Network',
                    style: const TextStyle(fontSize: 11, color: NexoraTheme.primaryGreen),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          if (!widget.isGroup && widget.peerId.isNotEmpty) ...[
            IconButton(
              icon: const Icon(Icons.call_outlined),
              onPressed: () => _initiateCall(false),
            ),
            IconButton(
              icon: const Icon(Icons.videocam_outlined),
              onPressed: () => _initiateCall(true),
            ),
          ],
        ],
      ),
      body: Column(
        children: [
          if (_uploading)
            const LinearProgressIndicator(color: NexoraTheme.primaryGreen),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator(color: NexoraTheme.primaryGreen))
                : _messages.isEmpty
                    ? const Center(
                        child: Text(
                          'No messages yet. Say hello!',
                          style: TextStyle(color: NexoraTheme.textSecondary),
                        ),
                      )
                    : ListView.builder(
                        controller: _scrollController,
                        padding: const EdgeInsets.all(14),
                        itemCount: _messages.length,
                        itemBuilder: (_, i) {
                          final m = _messages[i];

                          if (m.type == 'call_event') {
                            return Center(
                              child: Container(
                                margin: const EdgeInsets.symmetric(vertical: 8),
                                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(20),
                                  border: Border.all(color: NexoraTheme.borderLight),
                                ),
                                child: Text(
                                  '📞 ${m.content} • ${formatTimeShort(m.timestamp)}',
                                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: NexoraTheme.textSecondary),
                                ),
                              ),
                            );
                          }

                          final isSelf = m.senderId == selfId || m.senderId == provider.deviceId;
                          return Align(
                            alignment: isSelf ? Alignment.centerRight : Alignment.centerLeft,
                            child: Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                              constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.76),
                              decoration: BoxDecoration(
                                color: isSelf ? NexoraTheme.primaryGreen : Colors.white,
                                borderRadius: BorderRadius.circular(16),
                                border: isSelf ? null : Border.all(color: NexoraTheme.borderLight),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  if (!isSelf && (widget.isGroup || m.isAdminMessage))
                                    Padding(
                                      padding: const EdgeInsets.only(bottom: 3),
                                      child: Text(
                                        m.isAdminMessage ||
                                                (provider.adminId.isNotEmpty &&
                                                    m.senderId == provider.adminId)
                                            ? 'ADMIN (${provider.adminName})'
                                            : m.senderName,
                                        style: const TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                          color: NexoraTheme.primaryGreen,
                                        ),
                                      ),
                                    ),
                                  if (m.content.isNotEmpty)
                                    Text(
                                      m.content,
                                      style: TextStyle(
                                        color: isSelf ? Colors.white : NexoraTheme.textPrimary,
                                        fontSize: 14,
                                      ),
                                    ),
                                  if (m.fileId.isNotEmpty) ...[
                                    const SizedBox(height: 8),
                                    InkWell(
                                      onTap: () => _openAttachmentPreview(m),
                                      child: m.type == 'image'
                                          ? ClipRRect(
                                              borderRadius: BorderRadius.circular(10),
                                              child: Image.network(
                                                provider.api.getFilePreviewUrl(m.fileId, provider.authToken),
                                                width: 200,
                                                height: 140,
                                                fit: BoxFit.cover,
                                                errorBuilder: (_, _, _) => const Icon(Icons.broken_image_rounded),
                                              ),
                                            )
                                          : Container(
                                              padding: const EdgeInsets.all(10),
                                              decoration: BoxDecoration(
                                                color: isSelf ? Colors.white.withValues(alpha: 0.16) : NexoraTheme.bgWarm,
                                                borderRadius: BorderRadius.circular(10),
                                              ),
                                              child: Row(
                                                mainAxisSize: MainAxisSize.min,
                                                children: [
                                                  Icon(
                                                    m.type == 'video'
                                                        ? Icons.play_circle_fill_rounded
                                                        : Icons.insert_drive_file_rounded,
                                                    size: 22,
                                                    color: isSelf ? Colors.white : NexoraTheme.primaryGreen,
                                                  ),
                                                  const SizedBox(width: 8),
                                                  Flexible(
                                                    child: Column(
                                                      crossAxisAlignment: CrossAxisAlignment.start,
                                                      children: [
                                                        Text(
                                                          m.fileName.isNotEmpty ? m.fileName : 'Attachment',
                                                          maxLines: 1,
                                                          overflow: TextOverflow.ellipsis,
                                                          style: TextStyle(
                                                            fontSize: 12,
                                                            fontWeight: FontWeight.w700,
                                                            color: isSelf ? Colors.white : NexoraTheme.textPrimary,
                                                          ),
                                                        ),
                                                        Text(
                                                          '${formatBytes(m.fileSize)} • Tap to preview',
                                                          style: TextStyle(
                                                            fontSize: 10,
                                                            color: isSelf ? Colors.white70 : NexoraTheme.textSecondary,
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                    ),
                                  ],
                                  const SizedBox(height: 4),
                                  Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text(
                                        formatTimeShort(m.timestamp),
                                        style: TextStyle(
                                          fontSize: 10,
                                          color: isSelf ? Colors.white70 : NexoraTheme.textSecondary,
                                        ),
                                      ),
                                      if (isSelf) ...[
                                        const SizedBox(width: 4),
                                        _buildStatusTick(m),
                                      ],
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
          ),
          SafeArea(
            child: Container(
              padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(top: BorderSide(color: NexoraTheme.borderLight)),
              ),
              child: Row(
                children: [
                  IconButton(
                    icon: const Icon(Icons.add_circle_outline_rounded, color: NexoraTheme.textSecondary),
                    onPressed: _uploading ? null : _showAttachmentMenu,
                  ),
                  Expanded(
                    child: TextField(
                      controller: _textController,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _sendText(),
                      decoration: const InputDecoration(
                        hintText: 'Type a message...',
                        isDense: true,
                        border: InputBorder.none,
                        enabledBorder: InputBorder.none,
                        focusedBorder: InputBorder.none,
                      ),
                    ),
                  ),
                  CircleAvatar(
                    backgroundColor: NexoraTheme.primaryGreen,
                    child: IconButton(
                      icon: const Icon(Icons.send_rounded, color: Colors.white, size: 18),
                      onPressed: _sending ? null : _sendText,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _AttachOption extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  const _AttachOption({required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            CircleAvatar(
              radius: 24,
              backgroundColor: NexoraTheme.primaryGreenSoft,
              child: Icon(icon, color: NexoraTheme.primaryGreen),
            ),
            const SizedBox(height: 6),
            Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
          ],
        ),
      ),
    );
  }
}
