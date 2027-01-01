# NEXORA Mobile App Guide

## 1. Architecture
- **Location**: `D:\All projects\Nexora\mobile`
- **State Management**: `Provider` (`lib/providers/app_provider.dart`)
- **Theme**: Clean white / warm-white (`#F6F7F5`) with primary green (`#16A34A`), matching `Mobile apk UI.png`.
- **Structure**:
  - `lib/app/`: `app.dart`, `theme.dart`
  - `lib/core/`: `storage/local_storage.dart`, `permissions/permission_service.dart`, `utils/formatters.dart`
  - `lib/models/`: `models.dart`
  - `lib/services/`: `api_service.dart`, `discovery_service.dart`, `socket_service.dart`, `webrtc_service.dart`
  - `lib/features/`: `onboarding/`, `authentication/`, `home/`, `chats/`, `devices/`, `files/`, `calls/`, `groups/`, `profile/`

## 2. Implemented Screens & Features
- **Splash & Server Connection**: Automatic LAN discovery via `NEXORA_RADAR_V1` UDP (port `41234`), manual IP:Port entry, and QR scanner (`mobile_scanner`).
- **Authentication & Device Pairing**: Local user login/register (`/api/auth/login`, `/api/auth/register`) + QR / `NEX-XXXXX` code pairing (`/api/pairing/request`, `/api/pairing/status/:sessionId`).
- **Home**: Real network summary (`/api/mobile/overview`), Socket.IO status, and quick actions.
- **Chats & 1-to-1 / Group Messaging**: Real-time messaging via Socket.IO (`message:new`, `room:join`) + REST (`/api/messages/*`) with `clientId` deduplication and file/image/video attachments.
- **Devices & Nearby Radar**: Paired device list (`/api/mobile/devices`) + live Radar discoveries (`/api/mobile/radar`) with direct Chat / Voice Call / Video Call actions.
- **Files**: Upload & download documents, images, and videos (`/api/files/upload`, `/api/files/:fileId/download`) and open locally via `open_filex`.
- **Groups**: List and create groups (`/api/mobile/groups`).
- **Audio & Video Calling (WebRTC)**: 1-to-1 P2P audio and video calls via `flutter_webrtc` with Socket.IO signalling (`call:offer`, `call:incoming`, `call:answer`, `call:accepted`, `call:candidate`, `call:reject`, `call:end`), LAN-only host ICE candidates (`iceServers: []`), candidate buffering, mute/speaker/camera/switch-camera controls, and call history (`/api/calls`).

## 3. Android Permissions (`android/app/src/main/AndroidManifest.xml`)
- `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `CHANGE_WIFI_MULTICAST_STATE`
- `CAMERA`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`
- `POST_NOTIFICATIONS`
- `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_EXTERNAL_STORAGE` (maxSdkVersion 32)
- `android:usesCleartextTraffic="true"` for local LAN HTTP communication.

## 4. Building & Installing the APK
```bash
cd "D:\All projects\Nexora\mobile"
flutter pub get
flutter analyze
flutter test
flutter build apk --debug
flutter build apk --release
```
Output APK:
`D:\All projects\Nexora\mobile\build\app\outputs\flutter-apk\app-release.apk`

## 5. Testing with Two Physical Android Phones
1. Start the central backend on your PC (`cd "D:\All projects\Nexora\Admin" && npm run dev`).
2. Connect Phone A and Phone B to the same Wi-Fi network as the PC.
3. Install `app-release.apk` on both phones.
4. Open NEXORA on both phones: select the discovered server (or enter `<PC_LAN_IP>:5000`), pair via QR/code or log in as two different users.
5. Verify both devices appear in **Devices**, exchange text/file messages in **Chats**, and test **Audio Call** and **Video Call** from a chat or device menu.

## 6. Known Limitations
- **Group Audio/Video Calling**: Not supported in the current backend (1-to-1 WebRTC signalling only).
- **Wi-Fi Client Isolation**: Some public/guest Wi-Fi routers block UDP broadcasts and direct device-to-device P2P packets; manual IP entry + HTTP Radar fallback handle discovery, while P2P WebRTC requires a standard LAN without client isolation.
- **Physical Device Verification**: Two-phone physical call/media testing requires installing the generated APK on two Android devices on the same Wi-Fi.
