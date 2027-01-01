# NEXORA Fixes and Run Guide

## 1. Problems Identified
1. **React Hydration Warning** on `<body>` (`cz-shortcut-listen="true"`).
2. **Backend Crash Recovery**: `nodemon` alone halts on crash (`app crashed - waiting for file changes`) and does not auto-restart on unexpected exits.
3. **Missing Navbar Restart Control**: No authenticated UI control to perform a controlled backend restart.
4. **`RadarWidget` Maximum Update Depth Error**: `components/RadarWidget.tsx` triggered an infinite render loop (`Maximum update depth exceeded`).
5. **Development Scripts**: Missing `npm run dev:web` alias in `Admin/package.json`.
6. **`/devices` Page Navigation & Route Aliases**: Infinite re-renders in `RadarWidget` blocked UI interactions on `/devices`, and `/dashboard`, `/pair-device`, `/activity-logs` were not aliased.

---

## 2. Root Causes
1. **Hydration (`cz-shortcut-listen="true"`)**: Injected into `<body>` by an external browser extension (e.g. ColorZilla) before React hydration. Audited `app/layout.tsx`, `AdminShell.tsx`, and pages — no application-caused SSR/client HTML mismatch exists.
   - **How to verify**: Open `http://localhost:3000` in an Incognito/Private window or clean browser profile with extensions disabled; the warning disappears.
2. **Backend Auto-Restart**: `nodemon` pauses on non-zero exits instead of respawning.
3. **RadarWidget Infinite Loop**: `initialDevices = []` created a new array reference on every render, causing `useEffect(() => setDevices(initialDevices), [initialDevices])` to re-run indefinitely.
4. **Devices Navigation Freeze**: Caused directly by `RadarWidget` looping on `/devices` (`<RadarWidget />` with default `[]`), plus missing route aliases for `/dashboard`, `/pair-device`, and `/activity-logs`.

---

## 3. Changes Implemented
- **Backend Process Supervisor (`Admin/server/src/supervisor.js`)**:
  - Spawns `src/server.js` as a single supervised child process (`NEXORA_SUPERVISED=1`).
  - Automatically restarts on unexpected crashes with backoff and a crash-loop guard (max 5 crashes in 15s).
  - Watches `src/` and `.env` for file changes and performs graceful restarts.
  - Handles controlled restart exit code `75` (`POST /api/system/restart`) and exits cleanly on `EADDRINUSE` (`78`) without spawning duplicate instances.
  - Forwards `SIGINT`/`SIGTERM` for clean HTTP, Socket.IO, Radar, and MongoDB shutdown.
- **MongoDB Retry & Graceful Shutdown (`Admin/server/src/server.js`)**:
  - Retries MongoDB connection every 5 seconds on startup failure while keeping `/health` at `503 degraded` until connected.
- **Authenticated Controlled Restart API (`POST /api/system/restart`)**:
  - Protected by `authenticate` + `requireAdmin`.
  - Logs `SERVER_RESTART_REQUESTED`, emits `server:restarting` to `admin` sockets, and triggers graceful shutdown with exit code `75`.
- **Navbar Restart Button (`AdminShell.tsx` & `services/api.ts`)**:
  - Added compact `RotateCw` button with `Restart Server` tooltip, confirmation dialog, and live status banner (`Restart requested` → `Server restarting...` → `Server online again` / `Restart failed`).
- **`RadarWidget.tsx` Fix**:
  - Replaced inline `[]` default with `EMPTY_DEVICES` constant and added `getDevicesSignature()` ref comparison so `setDevices` only runs when device data actually changes.
- **Route Aliases & Scripts**:
  - Added `/dashboard`, `/pair-device`, and `/activity-logs` pages and updated active-link matching in `AdminShell.tsx`.
  - Added `dev:web` script in `Admin/package.json`.

---

## 4. Files Modified / Created
- `Admin/package.json`
- `Admin/server/package.json`
- `Admin/server/src/supervisor.js` (created)
- `Admin/server/src/server.js`
- `Admin/server/src/controllers/system.controller.js`
- `Admin/server/src/routes/system.routes.js`
- `Admin/website/components/RadarWidget.tsx`
- `Admin/website/components/AdminShell.tsx`
- `Admin/website/services/api.ts`
- `Admin/website/app/dashboard/page.tsx` (created)
- `Admin/website/app/pair-device/page.tsx` (created)
- `Admin/website/app/activity-logs/page.tsx` (created)

---

## 5. How Automatic Server Restart Works
- Running `npm run dev` or `npm run dev:server` launches `src/supervisor.js`, which manages `src/server.js`.
- **Crash**: Non-zero exit triggers automatic respawn (1.5s–5s backoff, halted if 5 crashes occur within 15s).
- **Code Change**: Edits in `server/src/` or `server/.env` trigger graceful `SIGTERM` + respawn.
- **Manual Shutdown**: `Ctrl+C` forwards `SIGINT` to the child, closes HTTP/Socket.IO/Radar/MongoDB, and exits without restarting.

---

## 6. How to Use the Navbar Restart Button
1. Click the circular **Restart Server** icon (`↻`) next to the `Live` / `Offline` pill in the top navbar.
2. Review the warning in the confirmation dialog and click **Confirm Restart**.
3. The UI displays `Restart requested...` → `Server restarting...` and polls `GET /health` until the backend is back online, then refreshes automatically.

---

## 7. Startup Instructions

### Option A — Combined Development Mode (Recommended for daily use)
```bash
cd /d "D:\All projects\Nexora\Admin"
npm run dev
```
Starts both `SERVER` (port `5000`) and `WEBSITE` (port `3000`) in one terminal via `concurrently --kill-others-on-fail`.

### Option B — Separate Development Terminals (Recommended when debugging backend logs heavily)
**Terminal 1 (Backend):**
```bash
cd /d "D:\All projects\Nexora\Admin"
npm run dev:server
```
**Terminal 2 (Website):**
```bash
cd /d "D:\All projects\Nexora\Admin"
npm run dev:web
```

---

## 8. Known Limitations
- Controlled restart (`POST /api/system/restart`) requires running the backend under `supervisor.js` (`npm run dev` or `npm run dev:server`). If started directly via `node src/server.js`, the endpoint safely returns `409 Conflict` rather than killing the process without a supervisor.
- `cz-shortcut-listen="true"` warnings in Chrome come from browser extensions and cannot be removed from server HTML without disabling the extension or using Incognito mode.

---

## 9. Testing Results
- `npm --prefix "D:\All projects\Nexora\Admin\website" run build`: Passed (0 errors, 19 routes built).
- Combined `npm run dev` live test:
  - `GET /health`: `status: "ok"`, MongoDB `nexora` connected.
  - `POST /api/system/restart`: `restarting: true`, backend respawned cleanly (`restartedUptime: 3.58s`, `restartedHealth: "ok"`).
  - All 12 routes (`/dashboard`, `/messages`, `/devices`, `/files`, `/pair-device`, `/calls`, `/groups`, `/users`, `/analytics`, `/activity-logs`, `/settings`, `/about`) returned HTTP `200`.
