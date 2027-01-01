# NEXORA Architecture

## System Overview

NEXORA is an offline-first, local-network communication platform designed to run on a single local Wi-Fi or LAN network with zero internet or cloud dependencies.

```
┌──────────────────────────────────┐       ┌──────────────────────────────────┐
│   Admin Website (Next.js 16)     │       │   Future Flutter Mobile App      │
│   http://localhost:3000          │       │   Android APK on same Wi-Fi/LAN  │
└───────────────┬──────────────────┘       └───────────────┬──────────────────┘
                │ HTTP REST + Socket.IO (JWT)              │ HTTP REST + Socket.IO + UDP Radar
                └────────────────────┬─────────────────────┘
                                     ▼
                ┌──────────────────────────────────────────┐
                │   Central Backend Server (Node.js)       │
                │   Express + Socket.IO + NEXORA Radar     │
                │   0.0.0.0:5000 (LAN IP auto-detected)    │
                └──────────┬──────────────────┬────────────┘
                           │                  │
                           ▼                  ▼
                ┌──────────────────┐  ┌──────────────────┐
                │ MongoDB Community│  │ Local Filesystem │
                │ 127.0.0.1:27017  │  │ Admin/server/    │
                │ DB: nexora       │  │ uploads/         │
                └──────────────────┘  └──────────────────┘
```

## Key Architectural Principles

1. **Single Central Backend**: Both the Next.js Admin Website and future Flutter Mobile Application communicate with `Admin/server` on port `5000`.
2. **Local Persistence**: All structured data is stored in MongoDB (`mongodb://127.0.0.1:27017/nexora`), and all uploaded files are stored on the local disk in `Admin/server/uploads/`.
3. **Authenticated Real-Time**: Socket.IO authenticates every connection via JWT in `io.use()`. Admin rooms are granted strictly from verified JWT claims.
4. **NEXORA Radar Discovery**: UDP broadcast on port `41234` announces the central server on the LAN and detects nearby NEXORA apps in real time without auto-pairing.
5. **WebRTC Peer Media**: Voice and video media flow peer-to-peer via WebRTC; the central server handles SDP/ICE signalling and call session logging.
