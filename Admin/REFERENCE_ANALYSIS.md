# NEXORA Reference Analysis

Analysis of the legacy `D:\All projects\offline-communication-system` implementation and architectural decisions for the new `D:\All projects\Nexora\Admin` platform.

---

## 1. Old Project Architecture

The legacy project (`offline-communication-system`) is a monorepo containing three main parts:
- **`server/`**: Node.js + Express 5 + Socket.IO 4.8 + MongoDB (Mongoose 9) backend listening on `0.0.0.0:5000`.
- **`apps/admin/`**: Flutter desktop/web admin application (dark UI) that polled REST endpoints and joined the `admin` Socket.IO room. Being replaced by the new Next.js Admin Website.
- **`apps/mobile/`**: Flutter mobile client using `http`, `socket_io_client`, `shared_preferences`, `sqflite` (offline SQLite cache), and `mobile_scanner` for QR scanning.

---

## 2. Existing Backend Structure (`server/src/`)

- `server.js`: Creates `http.Server`, attaches Socket.IO, detects LAN IPv4 via `os.networkInterfaces()`, stores `global.serverInfo`, binds `0.0.0.0:PORT`, and connects to MongoDB.
- `app.js`: Configures `cors({ origin: '*' })`, `express.json()`, `/health`, and mounts route modules.
- `config/db.js`: Mongoose connection with fallback warning if MongoDB is unavailable.
- `models/`: `User.js`, `Message.js`, `File.js`, `CallSession.js`, `Location.js`, `Checkpoint.js`.
- `controllers/`: `auth.controller.js`, `admin.controller.js`, `message.controller.js`, `upload.controller.js`, `location.controller.js`.
- `services/`: `message.service.js` (message persistence with 60s duplicate window & deterministic `roomId`).
- `sockets/`: `index.js`, `message.socket.js`, `webrtc.socket.js`, `admin.socket.js`, `location.socket.js`.
- `utils/`: `network.js` (`getLocalIpv4()`).

---

## 3. Existing Mobile Architecture (`apps/mobile/lib/`)

- **Connection**: `ConnectToServerPage` + `QRScannerPage` scan a QR code or accept `IP:PORT`, call `GET /server-info`, and store `SERVER_IP` in `SharedPreferences`.
- **Auth**: `AuthService` calls `POST /auth/login` and `POST /auth/register`, persisting JWT token and `UserModel`.
- **Real-Time**: `MobileSocketService` connects with `deviceId` in handshake query, emits `message:send`, `file:send`, `room:join`, and listens to `message:new`, `message:deleted`, `file:new`, `call:incoming`, `call:accepted`, `call:candidate`, `call:rejected`, `call:ended`.
- **Offline Cache**: `chat_database.dart` (SQLite) stores messages locally.
- **Chunked File Transfer**: Calls `POST /upload/init`, sends 500 KB raw binary chunks to `POST /upload/:fileId/chunk`, and streams/downloads via `GET /files/:fileId` with HTTP `Range` support.

---

## 4. Existing Admin Architecture (`apps/admin/lib/`)

- Dark-themed Flutter app (`admin_shell.dart`) with pages for Dashboard, Users, All Messages, Messages Monitor, Files Manager, Calls Monitor, Alerts, Real-Time Map, Server Connection (QR generator), and Admin Settings.
- Replaced in NEXORA by the Next.js Admin Website matching `D:\All projects\Nexora\Admin Ui design.png`.

---

## 5. Features Already Implemented (Verified in Source)

- Express + HTTP + Socket.IO single-server bootstrap on `0.0.0.0:5000`.
- LAN IPv4 detection (`getLocalIpv4()`).
- User registration/login with `bcryptjs` and `jsonwebtoken`.
- Chunked binary file upload (`.part` -> `.final` on local filesystem) + HTTP `206 Partial Content` range streaming.
- 1-to-1 messaging with deterministic `roomId` (`sortedIds.join('_')`) and Socket.IO `message:new`.
- WebRTC call signalling (`call:offer`, `call:answer`, `call:candidate`, `call:reject`, `call:end`, `admin:forceEndCall`) backed by `CallSession` in MongoDB.
- Basic `/health`, `/server-info`, and `/stats/overview` endpoints.

---

## 6. APIs & Socket.IO Events Already Available

- **REST**: `/health`, `/server-info`, `/auth/register`, `/auth/login`, `/auth/device-auth`, `/upload/init`, `/upload/:fileId/chunk`, `/files/:fileId`, `/messages/send`, `/messages/history/:user1/:user2`, `/messages/conversation/:roomId`, `/messages/latest`, `/admin/users`, `/admin/messages`, `/admin/files`, `/admin/files/:fileId`, `/admin/messages/:messageId`, `/stats/overview`, `/stats/messages`.
- **Socket.IO**: `join-room`, `room:join`, `room:leave`, `message:send`, `message:new`, `message:history`, `message:delete`, `message:deleted`, `file:send`, `file:new`, `file:uploaded`, `call:offer`, `call:incoming`, `call:answer`, `call:accepted`, `call:candidate`, `call:reject`, `call:rejected`, `call:end`, `call:ended`, `admin:forceEndCall`, `admin:request-stats`, `admin:stats`, `admin:join-room`, `admin:leave-room`.

---

## 7. Database Models Already Available

- `User`: `username`, `password`, `deviceId`, `name`, `role`, `lastSeen`, `battery`, `createdAt`.
- `Message`: `senderId`, `receiverId`, `from`, `to`, `senderName`, `receiverName`, `type`, `content`, `fileUrl`, `fileId`, `roomId`, `timestamp`, `delivered`, `read`.
- `File`: `fileId`, `filename`, `size`, `uploader`, `path`, `completed`, `target`, `clientId`, `timestamp`.
- `CallSession`: `callId`, `fromUserId`, `fromUserName`, `toUserId`, `toUserName`, `type`, `status`, `startedAt`, `endedAt`, `duration`, `createdAt`.

---

## 8. Features Needing Improvement or Rebuilding

1. **QR & Code Pairing**: Old version only encoded `http://IP:PORT` in QR. Must be rebuilt with expiring single-use `PairingSession`s (`NEX-XXXXX` code + QR payload), pending approval/rejection, device registration, and revocation.
2. **Device Management**: No `Device` model existed; devices were conflated with `User`. Must separate `Device` (name, platform, LAN IP, lastActive, status, revoked).
3. **Groups**: No `Group` model or group CRUD/messaging existed. Must implement `Group` model, member management, and group Socket.IO rooms.
4. **NEXORA Radar (Nearby Device Discovery)**: New feature using UDP broadcast discovery on LAN + heartbeat tracking + real-time Socket.IO updates to Admin dashboard.
5. **Notifications & Activity Logs**: New persistent `Notification` and `ActivityLog` collections.
6. **Server Settings & Analytics**: New `ServerSettings` collection and real aggregated analytics endpoints.
7. **File Sharing Security**: Add standard multipart upload alongside chunked upload, filename sanitization, path traversal protection, file size/type validation, and transfer state tracking.

---

## 9. Security Problems Discovered in Old Project

| Issue | Old Implementation | New NEXORA Fix |
|---|---|---|
| Hardcoded JWT secret | `process.env.JWT_SECRET \|\| 'supersecretkey'` | Require `JWT_SECRET` from `.env` (generate secure random secret on setup) |
| Privilege escalation | `register` accepted `role` from `req.body` | Always assign `role: 'user'` on public registration; separate `Admin` model/auth |
| Unauthenticated admin APIs | `/admin/*` and `/stats/*` had no auth middleware | Protect all admin routes with JWT + `requireAdmin` middleware |
| Unauthenticated admin sockets | Trusted `socket.handshake.query.role === 'admin'` | Verify JWT in `io.use()` middleware; derive `userId`/`role` from verified token |
| Wildcard CORS | `cors({ origin: '*' })` everywhere | Configurable allowed origins + LAN origin validation |
| Unprotected file downloads & path traversal | No auth check, unsanitized `filename` | Sanitize filenames, enforce `path.resolve` inside `UPLOAD_DIR`, validate sizes/types |
| Missing hardening | No `helmet`, no rate limiting | Add `helmet` and `express-rate-limit` on auth & pairing endpoints |

---

## 10. Reuse & Creation Plan

- **Reused/Adapted**:
  - Single-server Express + HTTP + Socket.IO pattern on `0.0.0.0:5000`
  - `getLocalIpv4()` LAN detection (improved to return all interfaces/subnet info)
  - Chunked upload + HTTP `206 Range` streaming logic + `message.service.js` deterministic `roomId`
  - WebRTC Socket.IO signalling event names (`call:offer`, `call:answer`, `call:candidate`, `call:reject`, `call:end`) for future Flutter compatibility
- **Created New**:
  - `D:\All projects\Nexora\Admin\package.json` (root monorepo runner with `concurrently`)
  - `D:\All projects\Nexora\Admin\server\` (complete modular Node.js backend + NEXORA Radar UDP discovery)
  - `D:\All projects\Nexora\Admin\website\` (complete Next.js 16 + Tailwind v4 + Lucide React Admin UI matching `Admin Ui design.png`)
  - Documentation suite in `D:\All projects\Nexora\Admin\`
