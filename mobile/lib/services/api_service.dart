import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import '../core/storage/local_storage.dart';
import '../models/models.dart';

class ApiException implements Exception {
  final String message;
  final int? statusCode;
  ApiException(this.message, [this.statusCode]);

  @override
  String toString() => message;
}

class ApiService {
  final LocalStorage _storage;
  String _baseUrl = '';

  ApiService(this._storage);

  String get baseUrl => _baseUrl;

  void setBaseUrl(String url) {
    _baseUrl = url.replaceAll(RegExp(r'/+$'), '');
  }

  Future<Map<String, String>> _headers({bool jsonBody = true}) async {
    final token = await _storage.getToken();
    return {
      if (jsonBody) 'Content-Type': 'application/json',
      if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
    };
  }

  dynamic _decodeResponse(http.Response res) {
    final body = res.body.isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return body;
    }
    final msg = (body is Map && body['message'] != null)
        ? body['message'].toString()
        : 'Request failed (${res.statusCode})';
    throw ApiException(msg, res.statusCode);
  }

  Future<Map<String, dynamic>> checkServer(String url) async {
    final clean = url.replaceAll(RegExp(r'/+$'), '');
    final res = await http
        .get(Uri.parse('$clean/api/server/discovery'))
        .timeout(const Duration(seconds: 4));
    final data = Map<String, dynamic>.from(_decodeResponse(res));
    if (data['service'] != 'NEXORA' && data['platform'] != 'NEXORA') {
      throw ApiException('Endpoint is not a valid NEXORA server');
    }
    return data;
  }

  Future<Map<String, dynamic>?> verifyNexoraServer(
    String url, {
    Duration timeout = const Duration(seconds: 2),
  }) async {
    try {
      final clean = url.replaceAll(RegExp(r'/+$'), '');
      final res = await http
          .get(Uri.parse('$clean/api/server/discovery'))
          .timeout(timeout);
      if (res.statusCode != 200) return null;
      final data = jsonDecode(res.body);
      if (data is Map && (data['service'] == 'NEXORA' || data['platform'] == 'NEXORA')) {
        return Map<String, dynamic>.from(data);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  Future<Map<String, dynamic>> health() async {
    final res = await http
        .get(Uri.parse('$_baseUrl/health'))
        .timeout(const Duration(seconds: 4));
    return Map<String, dynamic>.from(_decodeResponse(res));
  }

  Future<Map<String, dynamic>> login(String username, String password) async {
    final res = await http.post(
      Uri.parse('$_baseUrl/api/auth/login'),
      headers: await _headers(),
      body: jsonEncode({'username': username, 'password': password}),
    );
    return Map<String, dynamic>.from(_decodeResponse(res));
  }

  Future<Map<String, dynamic>> register({
    required String username,
    required String name,
    required String password,
    String email = '',
  }) async {
    final res = await http.post(
      Uri.parse('$_baseUrl/api/auth/register'),
      headers: await _headers(),
      body: jsonEncode({
        'username': username,
        'name': name,
        'email': email,
        'password': password,
      }),
    );
    return Map<String, dynamic>.from(_decodeResponse(res));
  }

  Future<Map<String, dynamic>> requestPairing({
    String? code,
    String? qrToken,
    required String deviceId,
    required String name,
    required String platform,
    String userName = '',
  }) async {
    final res = await http.post(
      Uri.parse('$_baseUrl/api/pairing/request'),
      headers: await _headers(),
      body: jsonEncode({
        if (code != null && code.isNotEmpty) 'code': code,
        if (qrToken != null && qrToken.isNotEmpty) 'qrToken': qrToken,
        'deviceId': deviceId,
        'name': name,
        'platform': platform,
        'userName': userName,
      }),
    );
    return Map<String, dynamic>.from(_decodeResponse(res));
  }

  Future<Map<String, dynamic>> pollPairingStatus(String sessionId, String deviceId) async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/pairing/status/$sessionId?deviceId=$deviceId'),
      headers: await _headers(),
    );
    return Map<String, dynamic>.from(_decodeResponse(res));
  }

  Future<void> announceRadar({
    required String deviceId,
    required String name,
    required String platform,
  }) async {
    if (_baseUrl.isEmpty) return;
    await http
        .post(
          Uri.parse('$_baseUrl/api/radar/announce'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({
            'deviceId': deviceId,
            'name': name,
            'platform': platform,
          }),
        )
        .timeout(const Duration(seconds: 3));
  }

  Future<void> linkDeviceToUser(String deviceId) async {
    await http.post(
      Uri.parse('$_baseUrl/api/mobile/device/link'),
      headers: await _headers(),
      body: jsonEncode({'deviceId': deviceId}),
    );
  }

  Future<Map<String, dynamic>> getOverview() async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/mobile/overview'),
      headers: await _headers(),
    );
    return Map<String, dynamic>.from(_decodeResponse(res));
  }

  Future<Map<String, dynamic>?> getAdminInfo() async {
    try {
      final res = await http.get(
        Uri.parse('$_baseUrl/api/mobile/admin-info'),
        headers: await _headers(),
      );
      final data = _decodeResponse(res);
      if (data is Map && data['admin'] is Map) {
        return Map<String, dynamic>.from(data['admin'] as Map);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  Future<List<NexoraUser>> getUsers({String search = ''}) async {
    final qs = search.isNotEmpty ? '?search=${Uri.encodeComponent(search)}' : '';
    final res = await http.get(
      Uri.parse('$_baseUrl/api/mobile/users$qs'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return (data['users'] as List<dynamic>? ?? [])
        .map((e) => NexoraUser.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<NexoraDevice>> getDevices({String status = 'all', String search = ''}) async {
    final res = await http.get(
      Uri.parse(
          '$_baseUrl/api/mobile/devices?status=$status&search=${Uri.encodeComponent(search)}'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return (data['devices'] as List<dynamic>? ?? [])
        .map((e) => NexoraDevice.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<Map<String, dynamic>>> getNearbyRadar() async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/mobile/radar'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return List<Map<String, dynamic>>.from(data['devices'] ?? []);
  }

  Future<List<BroadcastModel>> getBroadcasts() async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/messages/broadcasts'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return (data['broadcasts'] as List<dynamic>? ?? [])
        .map((e) => BroadcastModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  String getFilePreviewUrl(String fileId, String? token) {
    final tok = token != null && token.isNotEmpty ? '?token=${Uri.encodeComponent(token)}' : '';
    return '$_baseUrl/api/files/$fileId/download$tok';
  }

  Future<List<ConversationModel>> getConversations({String filter = 'all', String search = ''}) async {
    final res = await http.get(
      Uri.parse(
          '$_baseUrl/api/messages/conversations?filter=$filter&search=${Uri.encodeComponent(search)}'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return (data['conversations'] as List<dynamic>? ?? [])
        .map((e) => ConversationModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<MessageModel>> getMessages(String roomId, {int page = 1}) async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/messages/conversation/${Uri.encodeComponent(roomId)}?page=$page'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return (data['messages'] as List<dynamic>? ?? [])
        .map((e) => MessageModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<MessageModel> sendMessage({
    String? roomId,
    String? receiverId,
    String type = 'text',
    String content = '',
    String fileId = '',
    String fileName = '',
    int fileSize = 0,
    String clientId = '',
  }) async {
    final res = await http.post(
      Uri.parse('$_baseUrl/api/messages/send'),
      headers: await _headers(),
      body: jsonEncode({
        'roomId': ?roomId,
        'receiverId': ?receiverId,
        'type': type,
        'content': content,
        'fileId': fileId,
        'fileName': fileName,
        'fileSize': fileSize,
        'clientId': clientId,
      }),
    );
    final data = _decodeResponse(res);
    return MessageModel.fromJson(data['message'] as Map<String, dynamic>);
  }

  Future<void> markConversationRead(String roomId) async {
    await http.post(
      Uri.parse('$_baseUrl/api/messages/conversation/${Uri.encodeComponent(roomId)}/read'),
      headers: await _headers(),
    );
  }

  Future<List<FileModel>> getFiles({String category = 'all', String search = ''}) async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/files?category=$category&search=${Uri.encodeComponent(search)}'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return (data['files'] as List<dynamic>? ?? [])
        .map((e) => FileModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<FileModel> uploadFile(File file, {String roomId = '', String receiverId = ''}) async {
    final token = await _storage.getToken();
    final req = http.MultipartRequest('POST', Uri.parse('$_baseUrl/api/files/upload'));
    if (token != null && token.isNotEmpty) {
      req.headers['Authorization'] = 'Bearer $token';
    }
    if (roomId.isNotEmpty) req.fields['roomId'] = roomId;
    if (receiverId.isNotEmpty) req.fields['receiverId'] = receiverId;
    req.files.add(await http.MultipartFile.fromPath('file', file.path));

    final streamed = await req.send();
    final res = await http.Response.fromStream(streamed);
    final data = _decodeResponse(res);
    return FileModel.fromJson(data['file'] as Map<String, dynamic>);
  }

  Future<File> downloadFile(String fileId, String filename) async {
    final token = await _storage.getToken();
    final dir = await getApplicationDocumentsDirectory();
    final safeName = filename.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    final target = File('${dir.path}/$safeName');

    final res = await http.get(
      Uri.parse('$_baseUrl/api/files/$fileId/download?download=true'),
      headers: {if (token != null) 'Authorization': 'Bearer $token'},
    );
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiException('Failed to download file (${res.statusCode})');
    }
    await target.writeAsBytes(res.bodyBytes);
    return target;
  }

  Future<List<GroupModel>> getGroups() async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/mobile/groups'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return (data['groups'] as List<dynamic>? ?? [])
        .map((e) => GroupModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<GroupModel> createGroup({
    required String name,
    String description = '',
    List<String> memberIds = const [],
  }) async {
    final res = await http.post(
      Uri.parse('$_baseUrl/api/mobile/groups'),
      headers: await _headers(),
      body: jsonEncode({
        'name': name,
        'description': description,
        'memberIds': memberIds,
      }),
    );
    final data = _decodeResponse(res);
    return GroupModel.fromJson(data['group'] as Map<String, dynamic>);
  }

  Future<List<CallRecordModel>> getCalls({String type = 'all'}) async {
    final qs = type == 'missed'
        ? '?status=missed'
        : type != 'all'
            ? '?type=$type'
            : '';
    final res = await http.get(
      Uri.parse('$_baseUrl/api/calls$qs'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return (data['calls'] as List<dynamic>? ?? [])
        .map((e) => CallRecordModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  // --- Field Operations, Locations, SOS, Check-Ins, Offline Maps ---

  Future<Map<String, dynamic>> getMyActiveOperation() async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/operations/my-active'),
      headers: await _headers(),
    );
    return _decodeResponse(res);
  }

  Future<Map<String, dynamic>> postLocationUpdate(Map<String, dynamic> payload) async {
    final res = await http.post(
      Uri.parse('$_baseUrl/api/locations/update'),
      headers: await _headers(),
      body: jsonEncode(payload),
    );
    return _decodeResponse(res);
  }

  Future<Map<String, dynamic>> postLocationBatch(List<Map<String, dynamic>> locations) async {
    final res = await http.post(
      Uri.parse('$_baseUrl/api/locations/batch'),
      headers: await _headers(),
      body: jsonEncode({'locations': locations}),
    );
    return _decodeResponse(res);
  }

  Future<List<Map<String, dynamic>>> getLiveLocations({String operationId = ''}) async {
    final qs = operationId.isNotEmpty ? '?operationId=${Uri.encodeComponent(operationId)}' : '';
    final res = await http.get(
      Uri.parse('$_baseUrl/api/locations/live$qs'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return (data['members'] as List<dynamic>? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
  }

  Future<Map<String, dynamic>?> getAdminLocation() async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/locations/admin'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    final adm = data['adminLocation'];
    return adm is Map ? Map<String, dynamic>.from(adm) : null;
  }

  Future<Map<String, dynamic>> triggerSos(Map<String, dynamic> payload) async {
    final res = await http.post(
      Uri.parse('$_baseUrl/api/emergencies/sos'),
      headers: await _headers(),
      body: jsonEncode(payload),
    );
    return _decodeResponse(res);
  }

  Future<Map<String, dynamic>> cancelSos(String emergencyId, {String note = ''}) async {
    final res = await http.post(
      Uri.parse('$_baseUrl/api/emergencies/${Uri.encodeComponent(emergencyId)}/cancel'),
      headers: await _headers(),
      body: jsonEncode({'note': note}),
    );
    return _decodeResponse(res);
  }

  Future<List<Map<String, dynamic>>> getEmergencies() async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/emergencies'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return (data['emergencies'] as List<dynamic>? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
  }

  Future<Map<String, dynamic>> createCheckIn(Map<String, dynamic> payload) async {
    final res = await http.post(
      Uri.parse('$_baseUrl/api/checkins'),
      headers: await _headers(),
      body: jsonEncode(payload),
    );
    return _decodeResponse(res);
  }

  Future<List<Map<String, dynamic>>> getMapRegionManifest(String regionId) async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/maps/regions/${Uri.encodeComponent(regionId)}/manifest'),
      headers: await _headers(),
    );
    final data = _decodeResponse(res);
    return (data['tiles'] as List<dynamic>? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
  }

  Future<List<int>> downloadMapTileBytes(String regionId, int z, int x, int y) async {
    final res = await http.get(
      Uri.parse('$_baseUrl/api/maps/tiles/${Uri.encodeComponent(regionId)}/$z/$x/$y.png'),
    );
    if (res.statusCode != 200) {
      throw ApiException('Tile $z/$x/$y unavailable (${res.statusCode})');
    }
    return res.bodyBytes;
  }
}
