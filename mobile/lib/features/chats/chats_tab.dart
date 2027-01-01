import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../core/utils/formatters.dart';
import '../../models/models.dart';
import '../../providers/app_provider.dart';
import '../../shared/widgets/avatar_badge.dart';
import 'broadcast_screen.dart';
import 'chat_screen.dart';

class ChatsTab extends StatefulWidget {
  const ChatsTab({super.key});

  @override
  State<ChatsTab> createState() => _ChatsTabState();
}

class _ChatsTabState extends State<ChatsTab> {
  Map<String, dynamic>? _adminInfo;
  List<NexoraUser> _users = [];
  List<ConversationModel> _conversations = [];
  List<BroadcastModel> _broadcasts = [];
  String _filter = 'all';
  String _search = '';
  bool _loading = true;
  StreamSubscription? _msgSub;
  StreamSubscription? _bcastSub;
  StreamSubscription? _adminSub;

  @override
  void initState() {
    super.initState();
    _load();
    final sock = context.read<AppProvider>().socket;
    _msgSub = sock.messageStream.listen((_) => _load());
    _bcastSub = sock.broadcastStream.listen((_) => _load());
    _adminSub = sock.adminProfileUpdatedStream.listen((_) => _load());
  }

  @override
  void dispose() {
    _msgSub?.cancel();
    _bcastSub?.cancel();
    _adminSub?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final provider = context.read<AppProvider>();
      final results = await Future.wait([
        provider.api.getAdminInfo(),
        provider.api.getUsers(search: _search),
        provider.api.getConversations(filter: _filter, search: _search),
        provider.api.getBroadcasts().catchError((_) => <BroadcastModel>[]),
      ]);
      if (mounted) {
        setState(() {
          _adminInfo = results[0] as Map<String, dynamic>?;
          _users = results[1] as List<NexoraUser>;
          _conversations = results[2] as List<ConversationModel>;
          _broadcasts = results[3] as List<BroadcastModel>;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final selfId = provider.userId.isNotEmpty ? provider.userId : provider.deviceId;
    final adminId = _adminInfo?['id']?.toString() ?? '';
    final adminName = _adminInfo?['name']?.toString() ?? 'Admin';

    final otherUsers = _users.where((u) => u.id != selfId && u.id != adminId).toList();

    final convByPeer = <String, ConversationModel>{};
    for (final c in _conversations) {
      if (c.type == 'direct' && c.peerId.isNotEmpty) {
        convByPeer[c.peerId] = c;
      }
    }
    final adminConv = adminId.isNotEmpty ? convByPeer[adminId] : null;
    final groupConvs = _conversations.where((c) => c.type == 'group').toList();

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: TextField(
            onChanged: (v) {
              _search = v;
              _load();
            },
            decoration: const InputDecoration(
              hintText: 'Search personnel or groups...',
              prefixIcon: Icon(Icons.search_rounded),
              isDense: true,
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: Row(
            children: [
              for (final f in ['all', 'unread', 'groups']) ...[
                ChoiceChip(
                  label: Text(f[0].toUpperCase() + f.substring(1)),
                  selected: _filter == f,
                  selectedColor: NexoraTheme.primaryGreen,
                  labelStyle: TextStyle(
                    color: _filter == f ? Colors.white : NexoraTheme.textPrimary,
                    fontWeight: FontWeight.w600,
                    fontSize: 12,
                  ),
                  onSelected: (_) {
                    setState(() => _filter = f);
                    _load();
                  },
                ),
                const SizedBox(width: 8),
              ],
            ],
          ),
        ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator(color: NexoraTheme.primaryGreen))
              : RefreshIndicator(
                  color: NexoraTheme.primaryGreen,
                  onRefresh: _load,
                  child: ListView(
                    children: [
                      // 1. Pinned Official Admin Chat
                      if (_filter != 'groups' &&
                          adminId.isNotEmpty &&
                          (_filter != 'unread' || (adminConv?.unreadCount ?? 0) > 0))
                        Container(
                          margin: const EdgeInsets.fromLTRB(12, 6, 12, 4),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: NexoraTheme.primaryGreen.withValues(alpha: 0.4)),
                          ),
                          child: ListTile(
                            leading: const CircleAvatar(
                              radius: 22,
                              backgroundColor: NexoraTheme.primaryGreen,
                              child: Icon(Icons.admin_panel_settings_rounded, color: Colors.white),
                            ),
                            title: Row(
                              children: [
                                Flexible(
                                  child: Text(
                                    adminName,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontWeight: FontWeight.w800),
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                  decoration: BoxDecoration(
                                    color: NexoraTheme.primaryGreenSoft,
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: const Text(
                                    'ADMIN',
                                    style: TextStyle(
                                      fontSize: 9,
                                      fontWeight: FontWeight.w900,
                                      color: NexoraTheme.primaryGreenDark,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            subtitle: Text(
                              adminConv != null && adminConv.lastContent.isNotEmpty
                                  ? adminConv.lastContent
                                  : 'Official communication with Command Center',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                            ),
                            trailing: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  formatTimeShort(adminConv?.lastTimestamp),
                                  style: const TextStyle(fontSize: 11, color: NexoraTheme.textSecondary),
                                ),
                                if ((adminConv?.unreadCount ?? 0) > 0) ...[
                                  const SizedBox(height: 4),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: NexoraTheme.primaryGreen,
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: Text(
                                      '${adminConv!.unreadCount}',
                                      style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w700),
                                    ),
                                  ),
                                ],
                              ],
                            ),
                            onTap: () {
                              final ids = [selfId, adminId]..sort();
                              final roomId = adminConv?.roomId ?? '${ids[0]}_${ids[1]}';
                              Navigator.of(context).push(
                                MaterialPageRoute(
                                  builder: (_) => ChatScreen(
                                    roomId: roomId,
                                    title: adminName,
                                    peerId: adminId,
                                    isGroup: false,
                                  ),
                                ),
                              ).then((_) => _load());
                            },
                          ),
                        ),

                      // 2. Pinned Admin Broadcast Chatroom
                      if (_filter == 'all')
                        Container(
                          margin: const EdgeInsets.fromLTRB(12, 4, 12, 8),
                          decoration: BoxDecoration(
                            color: NexoraTheme.primaryGreenSoft.withValues(alpha: 0.65),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: NexoraTheme.primaryGreen.withValues(alpha: 0.35)),
                          ),
                          child: ListTile(
                            leading: const CircleAvatar(
                              radius: 22,
                              backgroundColor: NexoraTheme.primaryGreenDark,
                              child: Icon(Icons.campaign_rounded, color: Colors.white),
                            ),
                            title: const Text(
                              'Admin Broadcast',
                              style: TextStyle(fontWeight: FontWeight.w800),
                            ),
                            subtitle: Text(
                              _broadcasts.isNotEmpty
                                  ? '${_broadcasts.first.senderName}: ${_broadcasts.first.content.isNotEmpty ? _broadcasts.first.content : _broadcasts.first.fileName}'
                                  : 'Tap to view operational announcements',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 12, color: NexoraTheme.textPrimary),
                            ),
                            trailing: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                if (_broadcasts.isNotEmpty)
                                  Text(
                                    formatTimeShort(_broadcasts.first.createdAt),
                                    style: const TextStyle(fontSize: 11, color: NexoraTheme.primaryGreenDark),
                                  ),
                                if (_broadcasts.isNotEmpty)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 4),
                                    child: Text(
                                      '${_broadcasts.length} msg',
                                      style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: NexoraTheme.primaryGreenDark),
                                    ),
                                  ),
                              ],
                            ),
                            onTap: () {
                              Navigator.of(context).push(
                                MaterialPageRoute(builder: (_) => const BroadcastScreen()),
                              ).then((_) => _load());
                            },
                          ),
                        ),

                      // 3. Other Registered Field Personnel
                      if (_filter != 'groups') ...[
                        if (otherUsers.isEmpty)
                          const Padding(
                            padding: EdgeInsets.all(24),
                            child: Center(
                              child: Text(
                                'No other field personnel registered yet.',
                                style: TextStyle(color: NexoraTheme.textSecondary),
                              ),
                            ),
                          )
                        else
                          ...otherUsers.map((u) {
                            final conv = convByPeer[u.id];
                            if (_filter == 'unread' && (conv?.unreadCount ?? 0) == 0) {
                              return const SizedBox.shrink();
                            }
                            final ids = [selfId, u.id]..sort();
                            final roomId = conv?.roomId ?? '${ids[0]}_${ids[1]}';
                            return ListTile(
                              leading: AvatarBadge(name: u.name, isOnline: u.status == 'online'),
                              title: Text(u.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                              subtitle: Text(
                                conv != null && conv.lastContent.isNotEmpty
                                    ? conv.lastContent
                                    : '${u.status == 'online' ? 'Online' : 'Offline'} • Tap to start chat',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 13, color: NexoraTheme.textSecondary),
                              ),
                              trailing: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text(
                                    formatTimeShort(conv?.lastTimestamp ?? u.lastSeen),
                                    style: const TextStyle(fontSize: 11, color: NexoraTheme.textSecondary),
                                  ),
                                  if ((conv?.unreadCount ?? 0) > 0) ...[
                                    const SizedBox(height: 4),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                      decoration: BoxDecoration(
                                        color: NexoraTheme.primaryGreen,
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Text(
                                        '${conv!.unreadCount}',
                                        style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w700),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                              onTap: () {
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => ChatScreen(
                                      roomId: roomId,
                                      title: u.name,
                                      peerId: u.id,
                                      isGroup: false,
                                    ),
                                  ),
                                ).then((_) => _load());
                              },
                            );
                          }),
                      ],

                      // 4. Groups
                      if (_filter == 'all' || _filter == 'groups')
                        ...groupConvs.map(
                          (g) => ListTile(
                            leading: AvatarBadge(name: g.title, isGroup: true),
                            title: Text(g.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Text(
                              g.lastContent.isNotEmpty ? g.lastContent : 'Group conversation',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            trailing: Text(formatTimeShort(g.lastTimestamp), style: const TextStyle(fontSize: 11)),
                            onTap: () {
                              Navigator.of(context).push(
                                MaterialPageRoute(
                                  builder: (_) => ChatScreen(
                                    roomId: g.roomId,
                                    title: g.title,
                                    peerId: '',
                                    isGroup: true,
                                  ),
                                ),
                              ).then((_) => _load());
                            },
                          ),
                        ),
                    ],
                  ),
                ),
        ),
      ],
    );
  }
}
