# NEXORA LAN & Nearby Discovery Setup

## How Mobile Devices Connect Over Local Wi-Fi

1. **Same Network**: Connect the host computer running NEXORA Admin/Server and all Android devices to the same Wi-Fi router or local hotspot.
2. **Server Binding**: The central server binds to `0.0.0.0:5000` and dynamically detects the host's LAN IPv4 address (e.g., `192.168.0.105:5000`). Never use `localhost` from an Android phone.
3. **Windows Firewall**: Ensure inbound TCP port `5000` (HTTP + Socket.IO) and UDP port `41234` (NEXORA Radar) are allowed on your Private/LAN network profile.
4. **NEXORA Radar Protocol (`NEXORA_RADAR_V1`)**:
   - The server broadcasts `SERVER_ANNOUNCE` JSON packets every 4 seconds on UDP port `41234` to each LAN subnet's broadcast address.
   - Mobile apps listening on UDP `41234` discover the server's `serverUrl` automatically, and reply with `DEVICE_HELLO` / `DEVICE_HEARTBEAT` packets (or call `POST /api/radar/announce` if UDP broadcast is blocked by router AP/client isolation).
   - Discovered devices appear on the Admin Dashboard's **NEXORA Radar** panel, but remain untrusted until paired via a single-use QR code or `NEX-XXXXX` pairing code.
