import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';

class LocalStorage {
  static const _tokenKey = 'nexora_auth_token';
  static const _serverUrlKey = 'nexora_server_url';
  static const _serverIdKey = 'nexora_server_id';
  static const _deviceIdKey = 'nexora_device_id';
  static const _deviceNameKey = 'nexora_device_name';
  static const _userIdKey = 'nexora_user_id';
  static const _userNameKey = 'nexora_user_name';
  static const _usernameKey = 'nexora_username';
  static const _notifEnabledKey = 'nexora_notif_enabled';

  final FlutterSecureStorage _secure = const FlutterSecureStorage();

  Future<String?> getToken() async {
    try {
      return await _secure.read(key: _tokenKey);
    } catch (_) {
      return null;
    }
  }

  Future<void> setToken(String? token) async {
    try {
      if (token == null || token.isEmpty) {
        await _secure.delete(key: _tokenKey);
      } else {
        await _secure.write(key: _tokenKey, value: token);
      }
    } catch (_) {}
  }

  Future<String?> getServerUrl() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_serverUrlKey);
  }

  Future<void> setServerUrl(String? url) async {
    final prefs = await SharedPreferences.getInstance();
    if (url == null || url.isEmpty) {
      await prefs.remove(_serverUrlKey);
    } else {
      await prefs.setString(_serverUrlKey, url);
    }
  }

  Future<String?> getServerId() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_serverIdKey);
  }

  Future<void> setServerId(String? id) async {
    final prefs = await SharedPreferences.getInstance();
    if (id == null || id.isEmpty) {
      await prefs.remove(_serverIdKey);
    } else {
      await prefs.setString(_serverIdKey, id);
    }
  }

  Future<String> getOrCreateDeviceId() async {
    final prefs = await SharedPreferences.getInstance();
    var id = prefs.getString(_deviceIdKey);
    if (id == null || id.isEmpty) {
      id = 'nexora-dev-${const Uuid().v4().substring(0, 8)}';
      await prefs.setString(_deviceIdKey, id);
    }
    return id;
  }

  Future<void> saveUserProfile({
    required String userId,
    required String name,
    required String username,
    String? deviceName,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_userIdKey, userId);
    await prefs.setString(_userNameKey, name);
    await prefs.setString(_usernameKey, username);
    if (deviceName != null) {
      await prefs.setString(_deviceNameKey, deviceName);
    }
  }

  Future<Map<String, String?>> getUserProfile() async {
    final prefs = await SharedPreferences.getInstance();
    return {
      'userId': prefs.getString(_userIdKey),
      'name': prefs.getString(_userNameKey),
      'username': prefs.getString(_usernameKey),
      'deviceName': prefs.getString(_deviceNameKey),
    };
  }

  Future<bool> getNotificationsEnabled() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_notifEnabledKey) ?? true;
  }

  Future<void> setNotificationsEnabled(bool value) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_notifEnabledKey, value);
  }

  Future<void> clearSession({bool keepServer = true}) async {
    await _secure.delete(key: _tokenKey);
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_userIdKey);
    await prefs.remove(_userNameKey);
    await prefs.remove(_usernameKey);
    if (!keepServer) {
      await prefs.remove(_serverUrlKey);
    }
  }
}
