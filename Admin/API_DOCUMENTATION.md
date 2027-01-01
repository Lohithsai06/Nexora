# NEXORA REST API Documentation

Base URL: `http://localhost:5000` (or `http://<LAN_IP>:5000`)

All protected endpoints require header: `Authorization: Bearer <JWT_TOKEN>`

## Health & Discovery (Public)
- `GET /health` — Server and MongoDB connection status, uptime, LAN IP.
- `GET /server-info` — Public server metadata (`ip`, `port`, `url`, `radarUdpPort`).
- `POST /api/radar/announce` — HTTP fallback for LAN devices to announce presence (`{ deviceId, name, platform, ipAddress }`).

## Authentication (`/api/auth`)
- `POST /api/auth/admin/login` — `{ email, password }` → `{ token, admin }`.
- `GET /api/auth/admin/me` — (Admin) Current admin profile.
- `POST /api/auth/admin/logout` — (Admin) Logs logout event.
- `POST /api/auth/register` — `{ username, name, email, password }` → creates `'user'` account + JWT.
- `POST /api/auth/login` — `{ username, password }` → `{ token, user }`.

## Pairing (`/api/pairing`)
- `GET /api/pairing/current` — (Admin) Returns active pairing session + `qrPayload` (or generates one).
- `POST /api/pairing/generate` — (Admin) Invalidates old active codes and creates a new single-use `NEX-XXXXX` session.
- `GET /api/pairing/requests` — (Admin) Lists `pending` approval requests and recent `history`.
- `POST /api/pairing/request` — (Public, rate-limited) `{ code | qrToken, deviceId, name, platform, ipAddress, userName }`.
- `POST /api/pairing/:id/approve` — (Admin) Approves pending pairing request.
- `POST /api/pairing/:id/reject` — (Admin) Rejects pending pairing request.

## Devices (`/api/devices`, Admin)
- `GET /api/devices?search=&status=` — Lists devices + `{ total, online, offline, revoked }` stats.
- `GET /api/devices/:id` — Device details.
- `POST /api/devices/:id/revoke` — Revokes device access and emits `device:revoked`.
- `DELETE /api/devices/:id` — Removes device record.

## Users (`/api/users`, Admin)
- `GET /api/users?search=&status=` — Lists users + stats.
- `GET /api/users/:id` — User details + associated devices.
- `POST /api/users` — `{ username, name, email, password, role }`.
- `PATCH /api/users/:id/toggle-active` — Enables/disables user account.
- `DELETE /api/users/:id` — Deletes user.

## Groups (`/api/groups`, Admin)
- `GET /api/groups?search=` — Lists groups.
- `POST /api/groups` — `{ name, description, memberIds, permissions }`.
- `PUT /api/groups/:id` — Updates group name, description, or permissions.
- `POST /api/groups/:id/members` — `{ userId, role }`.
- `DELETE /api/groups/:id/members/:userId` — Removes member.
- `DELETE /api/groups/:id` — Deletes group and its conversation.

## Messages (`/api/messages`, Authenticated)
- `GET /api/messages/conversations?filter=all|unread|groups&search=`
- `GET /api/messages/conversation/:roomId?page=1&limit=50`
- `POST /api/messages/send` — `{ roomId, receiverId, type, content, fileId, fileName, fileSize }`
- `POST /api/messages/conversation/:roomId/read`
- `DELETE /api/messages/:id`

## Files (`/api/files`, Authenticated)
- `GET /api/files?category=all|documents|images|videos|others&search=`
- `POST /api/files/upload` — Multipart `form-data` (`file`, optional `roomId`, `receiverId`).
- `POST /api/files/init` — Chunked upload initialization (`{ filename, size, roomId }`).
- `POST /api/files/:fileId/chunk` — Raw binary chunk upload.
- `GET /api/files/:fileId/download?download=true` — Streams file with HTTP `206 Range` support.
- `DELETE /api/files/:fileId` — (Admin) Deletes file from DB and disk.

## Calls, Monitoring, Radar, Logs, Settings (Admin)
- `GET /api/calls?type=all|voice|video&status=&days=`
- `GET /api/dashboard/overview`
- `GET /api/analytics`
- `GET /api/settings` / `PUT /api/settings`
- `GET /api/notifications` / `PATCH /api/notifications/:id/read` / `POST /api/notifications/read-all`
- `GET /api/activity-logs?category=&status=&search=&page=1`
- `GET /api/radar/devices` / `POST /api/radar/scan`
