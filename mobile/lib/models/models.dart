class DiscoveredServer {
  final String serverId;
  final String serverName;
  final String ip;
  final int port;
  final String serverUrl;
  final List<String> candidateHosts;
  final DateTime detectedAt;

  DiscoveredServer({
    this.serverId = '',
    required this.serverName,
    required this.ip,
    required this.port,
    required this.serverUrl,
    this.candidateHosts = const [],
    required this.detectedAt,
  });

  factory DiscoveredServer.fromJson(Map<String, dynamic> json) {
    final ip = (json['ip'] ?? json['host'] ?? '').toString();
    final port = int.tryParse(json['port']?.toString() ?? '5000') ?? 5000;
    final url = (json['serverUrl'] ?? json['apiUrl'] ?? (ip.isNotEmpty ? 'http://$ip:$port' : '')).toString();
    final candidates = (json['candidateHosts'] as List<dynamic>? ?? [])
        .map((e) => e.toString())
        .where((e) => e.isNotEmpty)
        .toList();
    return DiscoveredServer(
      serverId: json['serverId']?.toString() ?? '',
      serverName: json['serverName']?.toString() ?? 'NEXORA Central Server',
      ip: ip,
      port: port,
      serverUrl: url,
      candidateHosts: candidates,
      detectedAt: DateTime.now(),
    );
  }
}

class NexoraUser {
  final String id;
  final String username;
  final String name;
  final String status;
  final String? lastSeen;

  NexoraUser({
    required this.id,
    required this.username,
    required this.name,
    required this.status,
    this.lastSeen,
  });

  factory NexoraUser.fromJson(Map<String, dynamic> json) {
    return NexoraUser(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      username: json['username']?.toString() ?? '',
      name: json['name']?.toString() ?? json['username']?.toString() ?? 'User',
      status: json['status']?.toString() ?? 'offline',
      lastSeen: json['lastSeen']?.toString(),
    );
  }
}

class NexoraDevice {
  final String id;
  final String deviceId;
  final String name;
  final String platform;
  final String ipAddress;
  final String ownerName;
  final String? userId;
  final String status;
  final String? lastActive;

  NexoraDevice({
    required this.id,
    required this.deviceId,
    required this.name,
    required this.platform,
    required this.ipAddress,
    required this.ownerName,
    this.userId,
    required this.status,
    this.lastActive,
  });

  factory NexoraDevice.fromJson(Map<String, dynamic> json) {
    return NexoraDevice(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      deviceId: json['deviceId']?.toString() ?? '',
      name: json['name']?.toString() ?? 'Device',
      platform: json['platform']?.toString() ?? 'Android',
      ipAddress: json['ipAddress']?.toString() ?? '',
      ownerName: json['ownerName']?.toString() ?? 'Unassigned',
      userId: json['userId']?.toString(),
      status: json['status']?.toString() ?? 'offline',
      lastActive: json['lastActive']?.toString(),
    );
  }
}

class ConversationModel {
  final String roomId;
  final String type;
  final String title;
  final String peerId;
  final String peerStatus;
  final List<String> participants;
  final String lastContent;
  final String lastSenderName;
  final String? lastTimestamp;
  final int unreadCount;

  ConversationModel({
    required this.roomId,
    required this.type,
    required this.title,
    this.peerId = '',
    this.peerStatus = 'offline',
    required this.participants,
    required this.lastContent,
    required this.lastSenderName,
    this.lastTimestamp,
    required this.unreadCount,
  });

  factory ConversationModel.fromJson(Map<String, dynamic> json) {
    final lastMsg = json['lastMessage'] as Map<String, dynamic>? ?? {};
    return ConversationModel(
      roomId: json['roomId']?.toString() ?? '',
      type: json['type']?.toString() ?? 'direct',
      title: json['title']?.toString() ?? json['roomId']?.toString() ?? 'Chat',
      peerId: json['peerId']?.toString() ?? '',
      peerStatus: json['peerStatus']?.toString() ?? 'offline',
      participants: (json['participants'] as List<dynamic>? ?? [])
          .map((e) => e.toString())
          .toList(),
      lastContent: lastMsg['content']?.toString() ?? '',
      lastSenderName: lastMsg['senderName']?.toString() ?? '',
      lastTimestamp: (lastMsg['timestamp'] ?? json['updatedAt'])?.toString(),
      unreadCount: int.tryParse(json['unreadCount']?.toString() ?? '0') ?? 0,
    );
  }
}

class BroadcastModel {
  final String broadcastId;
  final String senderName;
  final String content;
  final String fileId;
  final String fileName;
  final int fileSize;
  final String createdAt;

  BroadcastModel({
    required this.broadcastId,
    required this.senderName,
    required this.content,
    required this.fileId,
    required this.fileName,
    required this.fileSize,
    required this.createdAt,
  });

  factory BroadcastModel.fromJson(Map<String, dynamic> json) {
    return BroadcastModel(
      broadcastId: json['broadcastId']?.toString() ?? '',
      senderName: json['senderName']?.toString() ?? 'Admin',
      content: json['content']?.toString() ?? '',
      fileId: json['fileId']?.toString() ?? '',
      fileName: json['fileName']?.toString() ?? '',
      fileSize: int.tryParse(json['fileSize']?.toString() ?? '0') ?? 0,
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}

class MessageModel {
  final String id;
  final String roomId;
  final String senderId;
  final String receiverId;
  final String senderName;
  final String type;
  final String content;
  final String fileId;
  final String fileName;
  final int fileSize;
  final String clientId;
  final bool isAdminMessage;
  final String status;
  final bool delivered;
  final bool read;
  final String callId;
  final String callType;
  final String callStatus;
  final int callDuration;
  final String timestamp;

  MessageModel({
    required this.id,
    required this.roomId,
    required this.senderId,
    required this.receiverId,
    required this.senderName,
    required this.type,
    required this.content,
    required this.fileId,
    required this.fileName,
    required this.fileSize,
    required this.clientId,
    this.isAdminMessage = false,
    this.status = 'sent',
    required this.delivered,
    required this.read,
    this.callId = '',
    this.callType = '',
    this.callStatus = '',
    this.callDuration = 0,
    required this.timestamp,
  });

  MessageModel copyWith({String? status, bool? delivered, bool? read}) {
    return MessageModel(
      id: id,
      roomId: roomId,
      senderId: senderId,
      receiverId: receiverId,
      senderName: senderName,
      type: type,
      content: content,
      fileId: fileId,
      fileName: fileName,
      fileSize: fileSize,
      clientId: clientId,
      isAdminMessage: isAdminMessage,
      status: status ?? this.status,
      delivered: delivered ?? this.delivered,
      read: read ?? this.read,
      callId: callId,
      callType: callType,
      callStatus: callStatus,
      callDuration: callDuration,
      timestamp: timestamp,
    );
  }

  factory MessageModel.fromJson(Map<String, dynamic> json) {
    final isRead = json['read'] == true;
    final isDelivered = json['delivered'] == true;
    final rawStatus = json['status']?.toString();
    final resolvedStatus = rawStatus != null && rawStatus.isNotEmpty
        ? rawStatus
        : isRead
            ? 'read'
            : isDelivered
                ? 'delivered'
                : 'sent';
    return MessageModel(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      roomId: json['roomId']?.toString() ?? '',
      senderId: json['senderId']?.toString() ?? '',
      receiverId: json['receiverId']?.toString() ?? '',
      senderName: json['senderName']?.toString() ?? 'User',
      type: json['type']?.toString() ?? 'text',
      content: json['content']?.toString() ?? '',
      fileId: json['fileId']?.toString() ?? '',
      fileName: json['fileName']?.toString() ?? '',
      fileSize: int.tryParse(json['fileSize']?.toString() ?? '0') ?? 0,
      clientId: json['clientId']?.toString() ?? '',
      isAdminMessage: json['isAdminMessage'] == true,
      status: resolvedStatus,
      delivered: isDelivered,
      read: isRead,
      callId: json['callId']?.toString() ?? '',
      callType: json['callType']?.toString() ?? '',
      callStatus: json['callStatus']?.toString() ?? '',
      callDuration: int.tryParse(json['callDuration']?.toString() ?? '0') ?? 0,
      timestamp: (json['timestamp'] ?? json['createdAt'] ?? '').toString(),
    );
  }
}

class FileModel {
  final String fileId;
  final String originalName;
  final String mimeType;
  final String category;
  final int size;
  final String uploaderName;
  final String createdAt;

  FileModel({
    required this.fileId,
    required this.originalName,
    required this.mimeType,
    required this.category,
    required this.size,
    required this.uploaderName,
    required this.createdAt,
  });

  factory FileModel.fromJson(Map<String, dynamic> json) {
    return FileModel(
      fileId: json['fileId']?.toString() ?? '',
      originalName: json['originalName']?.toString() ?? json['filename']?.toString() ?? 'File',
      mimeType: json['mimeType']?.toString() ?? 'application/octet-stream',
      category: json['category']?.toString() ?? 'others',
      size: int.tryParse(json['size']?.toString() ?? '0') ?? 0,
      uploaderName: json['uploaderName']?.toString() ?? 'User',
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}

class GroupModel {
  final String id;
  final String name;
  final String description;
  final String roomId;
  final int memberCount;

  GroupModel({
    required this.id,
    required this.name,
    required this.description,
    required this.roomId,
    required this.memberCount,
  });

  factory GroupModel.fromJson(Map<String, dynamic> json) {
    final members = json['members'] as List<dynamic>? ?? [];
    return GroupModel(
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      name: json['name']?.toString() ?? 'Group',
      description: json['description']?.toString() ?? '',
      roomId: json['roomId']?.toString() ?? '',
      memberCount: members.length,
    );
  }
}

class CallRecordModel {
  final String callId;
  final String callerId;
  final String callerName;
  final String receiverId;
  final String receiverName;
  final String type;
  final String status;
  final int duration;
  final String createdAt;

  CallRecordModel({
    required this.callId,
    required this.callerId,
    required this.callerName,
    required this.receiverId,
    required this.receiverName,
    required this.type,
    required this.status,
    required this.duration,
    required this.createdAt,
  });

  factory CallRecordModel.fromJson(Map<String, dynamic> json) {
    return CallRecordModel(
      callId: json['callId']?.toString() ?? '',
      callerId: json['callerId']?.toString() ?? '',
      callerName: json['callerName']?.toString() ?? 'Unknown',
      receiverId: json['receiverId']?.toString() ?? '',
      receiverName: json['receiverName']?.toString() ?? 'Unknown',
      type: json['type']?.toString() ?? 'voice',
      status: json['status']?.toString() ?? 'missed',
      duration: int.tryParse(json['duration']?.toString() ?? '0') ?? 0,
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}
