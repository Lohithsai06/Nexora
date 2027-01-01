# NEXORA Mobile — Backend Integration Analysis

## 1. Central Backend Overview
- **Location**: `D:\All projects\Nexora\Admin\server`
- **Protocol**: HTTP REST + Socket.IO on port `5000` (`0.0.0.0:5000`), plus UDP Radar discovery on port `41234`.
- **Database**: MongoDB (`mongodb://127.0.0.1:27017/nexora`).

## 2. Existing Endpoints Consumed by Mobile
- `GET /health` — Server & MongoDB health check.
- `GET /server-info` — Returns `{ ip, port, url, radarUdpPort }`.
- `POST /api/radar/announce` — HTTP fallback to announce mobile device presence (`{ deviceId, name, platform, ipAddress }`).
- `POST /api/auth/register` — Register new user (`{ username, name, email, password }`).
- `POST /api/auth/login` — User login (`{ username, password }`) → `{ token, user }`.
- `POST /api/pairing/request` — Submit QR `qrToken` or manual `code` (`NEX-XXXXX`) + device metadata (`deviceId, name, platform, ipAddress, userName`).
- `GET /api/messages/conversations` — Fetch conversations (`?filter=all|unread|groups&search=`).
- `GET /api/messages/conversation/:roomId` — Fetch message history + shared files.
- `POST /api/messages/send` — Send text or file message (`{ roomId, receiverId, type, content, fileId, fileName, fileSize, clientId }`).
- `POST /api/messages/conversation/:roomId/read` — Mark conversation read.
- `GET /api/files` — List shared files (`?category=all|documents|images|videos|others&search=`).
- `POST /api/files/upload` — Multipart upload (`file`, `roomId`, `receiverId`).
- `POST /api/files/init` & `POST /api/files/:fileId/chunk` — Chunked upload for large files.
- `GET /api/files/:fileId/download?download=true` — Stream/download file with `Range` support.
- `GET /api/calls` — Fetch call history (`?type=all|voice|video&status=&days=`).

## 3. Socket.IO Events Consumed by Mobile
- **Auth**: `io(url, { auth: { token } })`
- **Rooms & Chat**: `room:join`, `room:leave`, `message:send`, `message:new`, `message:read`, `message:deleted`
- **Devices & Pairing**: `device:paired`, `device:updated`, `device:revoked`, `pairing:approved`, `pairing:rejected`
- **WebRTC Signalling**: `call:offer`, `call:incoming`, `call:answer`, `call:accepted`, `call:candidate`, `call:reject`, `call:rejected`, `call:end`, `call:ended`

## 4. Identified Gaps & Small Compatible Extensions Added
Previously, `/api/users`, `/api/devices`, `/api/groups`, `/api/dashboard/overview`, and `/api/radar/devices` were restricted by `requireAdmin` middleware, which blocked paired mobile users/devices (`role: 'user'`) with `403`.

To preserve admin security while enabling mobile functionality, the following authenticated non-admin endpoints were added in `Admin/server`:
1. `GET /api/mobile/overview` — Safe network summary (user/device/file/message counts, server uptime, LAN IP).
2. `GET /api/mobile/users` — Non-sensitive active user list for starting chats/calls.
3. `GET /api/mobile/devices` — Paired non-revoked device list with online/offline status.
4. `GET /api/mobile/radar` — Currently discovered LAN devices from `radarService`.
5. `GET /api/mobile/groups` & `POST /api/mobile/groups` — List and create groups for mobile users.
6. `POST /api/mobile/device/link` — Associates a paired `deviceId` with a logged-in `userId`.
7. `GET /api/pairing/status/:sessionId` — Allows a pending mobile pairing request to check approval/rejection status and receive its device token upon approval.

## 5. Unsupported Features (Honest Scope)
- **Group Audio/Video Calling**: Current WebRTC signalling (`call:offer` / `call:answer`) is 1-to-1 peer-to-peer. Multi-party group calling (SFU/mesh) is not implemented in the backend and is not faked in the mobile app.
