# NEXORA Socket.IO Events

Socket.IO server runs on the same HTTP server (`http://<LAN_IP>:5000`).

## Authentication Handshake

Clients must pass a valid JWT in `auth.token`:
```js
io(SOCKET_URL, { auth: { token: "<JWT>" } })
```
Unauthenticated connections are rejected. Admins automatically join the `admin` room; devices join `<deviceId>`.

## Room & Messaging Events
- `room:join` (`{ roomId }`) — Join a direct or group conversation room.
- `room:leave` (`{ roomId }`) — Leave a conversation room.
- `message:send` (`{ roomId, to, type, content, fileId, fileName, fileSize, fileUrl, clientId }`) — Persist and broadcast message.
- `message:new` (Server → Clients) — Emitted to `roomId`, `admin`, and recipient.
- `message:read` (`{ roomId }`) — Marks messages in room as read.
- `message:deleted` (Server → Clients) — `{ messageId, roomId }`.
- `message:error` (Server → Client) — `{ message }`.

## Device & Pairing Events
- `device:paired` (Server → `admin`) — New device paired.
- `device:updated` (Server → `admin`) — Device online/offline/revoked status change.
- `device:revoked` (Server → `<deviceId>`) — Notifies device that access was revoked.
- `pairing:request` (Server → `admin`) — New pairing request awaiting approval.
- `pairing:approved` (Server → `<deviceId>`) — `{ device, token }`.
- `pairing:rejected` (Server → `<deviceId>`) — `{ sessionId, reason }`.

## NEXORA Radar Events
- `radar:devices` (Server → `admin`) — Full list of currently discovered LAN devices.
- `radar:device-discovered` (Server → `admin`) — Newly detected nearby device.
- `radar:scan` (`admin` → Server) — Triggers immediate UDP `SERVER_PROBE` broadcast.
- `radar:scanning` (Server → `admin`) — `{ timestamp }`.

## WebRTC Signalling Events
- `call:offer` (`{ to, receiverName, offer, type, roomId }`)
- `call:incoming` (Server → `to`) — `{ callId, from, callerName, to, offer, type }`
- `call:answer` (`{ callId, to, answer }`)
- `call:accepted` (Server → `to`) — `{ callId, from, answer }`
- `call:candidate` (`{ callId, to, candidate }`)
- `call:reject` (`{ callId, to }`)
- `call:rejected` (Server → `to`) — `{ callId, from }`
- `call:end` (`{ callId, to }`)
- `call:ended` (Server → peer) — `{ callId, from, reason? }`
- `call:update` (Server → `admin`) — Updated `Call` document.
- `admin:forceEndCall` (`admin` → Server) — `{ callId, callerId, receiverId }`.

## Admin Monitoring & Notifications
- `notification:new` (Server → `admin`) — New persistent notification.
- `activity:new` (Server → `admin`) — New `ActivityLog` entry.
- `file:new` (Server → `admin` / `roomId`) — Newly uploaded file metadata.
- `group:created` (Server → `admin`) — Newly created group.
