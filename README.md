# NEXORA — Offline Field Communication & Operational Monitoring Platform

NEXORA is an offline-first, local-network (Wi-Fi / LAN) communication and field operations platform designed for organizations and field teams operating in environments with limited or no internet access (e.g., forest surveys, archaeology, disaster response, search & rescue, medical camps, and security teams).

All devices on the same Wi-Fi/LAN connect to a single central NEXORA server running on an administrator's PC—without depending on public internet or cloud services.

---

## Architecture

```text
Nexora/
├── Admin/
│   ├── server/          # Central Node.js + Express + Socket.IO + MongoDB backend
│   ├── website/         # Next.js (App Router) Command & Monitoring Admin Website
│   └── package.json     # Unified scripts for running server + website
├── mobile/              # Flutter Android application for field personnel
├── Admin Ui design.png  # Admin UI design reference
└── Mobile apk UI.png    # Mobile UI design reference
```

---

## Key Features

- **Automatic LAN Server Discovery & Dynamic Port Allocation**
  - Backend detects the active LAN IPv4 interface automatically (filtering loopback, APIPA, and virtual/VPN adapters) and falls back cleanly if the preferred port is occupied.
  - UDP broadcast discovery (`NEXORA_RADAR_V1` on UDP `41234`) with Android `WifiManager.MulticastLock` support and `/24` HTTP subnet sweep fallback.
  - Automatic Wi-Fi router change detection and Socket.IO reconnection without re-pairing.
- **QR Code & Pairing Code Device Onboarding**
  - Secure device registration and admin approval workflow bound to a persistent `serverId`.
- **Real-Time Messaging & File Sharing**
  - One-to-one messaging, admin-to-operator messaging, broadcast alerts, delivery/read receipts, and in-app image/video/PDF previews.
- **WebRTC Audio, Video & Supervisor Monitoring**
  - LAN-first P2P audio calls, video calls, screen sharing, and view-only Admin Supervisor call monitoring.
- **Field Operations, Live GPS Map & Offline Maps**
  - Create and manage operations & teams, track live/last-known operator GPS positions, cache offline map tiles, and sync offline-queued locations & status updates (`Safe`, `Need Assistance`, `Returning`, `At Checkpoint`).
- **Global Emergency (SOS) & Assistance Alerts**
  - High-visibility modal popups across both the Admin Website and connected Flutter apps with acknowledgement synchronization and full audit history.

---

## Prerequisites

- **Node.js** `>= 18` and **npm**
- **MongoDB** (local instance running on `mongodb://127.0.0.1:27017/nexora`)
- **Flutter SDK** `>= 3.x` & Android SDK (for mobile development)

---

## Setup & Running

### 1. Environment Configuration

Create `Admin/server/.env` (never commit `.env` files to Git):

```env
PORT=5000
HOST=0.0.0.0
MONGO_URI=mongodb://127.0.0.1:27017/nexora
JWT_SECRET=replace_with_a_strong_random_secret_at_least_16_chars
RADAR_UDP_PORT=41234
DEFAULT_ADMIN_EMAIL=admin@nexora.local
DEFAULT_ADMIN_PASSWORD=Admin@123
DEFAULT_ADMIN_NAME=Admin
```

### 2. Install & Run Admin Backend + Website

```bash
cd Admin
npm install
npm run install:all

# Development mode (backend + Next.js website)
npm run dev

# Production mode
npm run prod
```

- Admin Website: `http://localhost:3000` (or `http://<YOUR_LAN_IP>:3000`)
- Central Backend API & Socket.IO: `http://<YOUR_LAN_IP>:5000`

### 3. Run Flutter Mobile App

```bash
cd mobile
flutter pub get
flutter run
```

---

## Windows Firewall (LAN Access)

To allow field Android devices on the same Wi-Fi network to discover and connect to the Windows host PC, allow the following on the **Private** network profile:

- **Inbound TCP `5000`** (or selected fallback API port): Central Node.js API & Socket.IO
- **Inbound TCP `3000`**: Next.js Admin Website
- **Inbound & Outbound UDP `41234`**: `NEXORA_RADAR_V1` LAN server discovery
