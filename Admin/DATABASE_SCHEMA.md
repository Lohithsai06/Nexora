# NEXORA Database Schema (`nexora`)

Connection URI: `mongodb://127.0.0.1:27017/nexora`

## Collections

1. **`admins`**: `name`, `email` (unique), `passwordHash`, `role` (`superadmin` | `admin`), `isActive`, `lastLoginAt`, timestamps.
2. **`users`**: `username` (unique), `name`, `email`, `passwordHash`, `role` (`user` | `moderator` | `admin`), `status` (`online` | `offline`), `isActive`, `deviceIds` (`[ObjectId -> Device]`), `lastSeen`, timestamps.
3. **`devices`**: `deviceId` (unique), `name`, `platform`, `osVersion`, `appVersion`, `ipAddress`, `macAddress`, `userId` (`ObjectId -> User`), `ownerName`, `status` (`online` | `offline` | `revoked`), `isPaired`, `isRevoked`, `socketId`, `lastActive`, `pairedAt`, `revokedAt`, timestamps.
4. **`pairingsessions`**: `code` (unique, `NEX-XXXXX`), `qrToken` (unique), `serverUrl`, `status` (`active` | `pending_approval` | `approved` | `rejected` | `expired` | `used`), `expiresAt`, `requestedDevice`, `approvedBy`, `pairedDeviceId`, `usedAt`, timestamps.
5. **`conversations`**: `roomId` (unique), `type` (`direct` | `group`), `title`, `participants`, `groupId` (`ObjectId -> Group`), `lastMessage`, `unreadCounts` (Map), timestamps.
6. **`messages`**: `roomId` (indexed), `senderId`, `receiverId`, `groupId`, `senderName`, `receiverName`, `type` (`text` | `image` | `file` | `video` | `audio` | `system`), `content`, `fileId`, `fileName`, `fileSize`, `fileUrl`, `clientId`, `delivered`, `read`, `readBy`, `timestamp`.
7. **`groups`**: `name`, `description`, `roomId` (unique), `createdBy`, `members` (`[{ userId, name, role, joinedAt }]`), `permissions`, `isActive`, timestamps.
8. **`files`**: `fileId` (unique), `filename`, `originalName`, `mimeType`, `category`, `size`, `storagePath`, `uploaderId`, `uploaderName`, `receiverId`, `receiverName`, `roomId`, `completed`, `downloadCount`, `lastDownloadedAt`, timestamps.
9. **`transfers`**: `fileId`, `filename`, `size`, `bytesTransferred`, `progress`, `direction`, `status`, `senderId`, `receiverId`, timestamps.
10. **`calls`**: `callId` (unique), `callerId`, `callerName`, `receiverId`, `receiverName`, `roomId`, `type` (`voice` | `video`), `status` (`ringing` | `active` | `completed` | `missed` | `rejected` | `ended`), `startedAt`, `endedAt`, `duration`, timestamps.
11. **`notifications`**: `type`, `title`, `message`, `recipientId`, `isRead`, `metadata`, timestamps.
12. **`activitylogs`**: `category`, `action`, `description`, `actorId`, `actorName`, `deviceId`, `deviceName`, `status`, `ipAddress`, `metadata`, timestamps.
13. **`serversettings`**: `key` (`default`), `platformName`, `allowNewDeviceRegistration`, `requirePairingApproval`, `enableFileSharing`, `enableVoiceVideoCalls`, `saveChatHistory`, `radarDiscoveryEnabled`, `maxFileSizeMb`, `pairingExpirationMinutes`, `sessionTimeoutHours`, `allowedOrigins`.
