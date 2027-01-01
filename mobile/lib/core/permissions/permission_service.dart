import 'package:permission_handler/permission_handler.dart';

class PermissionService {
  static Future<bool> requestAudioCallPermissions() async {
    final mic = await Permission.microphone.request();
    return mic.isGranted;
  }

  static Future<bool> requestVideoCallPermissions() async {
    final statuses = await [
      Permission.microphone,
      Permission.camera,
    ].request();
    return (statuses[Permission.microphone]?.isGranted ?? false) &&
        (statuses[Permission.camera]?.isGranted ?? false);
  }

  static Future<bool> requestCameraPermission() async {
    final cam = await Permission.camera.request();
    return cam.isGranted;
  }

  static Future<void> requestNotificationPermission() async {
    if (await Permission.notification.isDenied) {
      await Permission.notification.request();
    }
  }

  static Future<bool> isPermanentlyDenied(Permission permission) async {
    return await permission.isPermanentlyDenied;
  }
}
