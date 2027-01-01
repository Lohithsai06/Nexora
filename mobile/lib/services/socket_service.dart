import 'dart:async';
import 'package:socket_io_client/socket_io_client.dart' as io;
import '../models/models.dart';

class SocketService {
  io.Socket? _socket;

  final _connectionController = StreamController<bool>.broadcast();
  final _messageController = StreamController<MessageModel>.broadcast();
  final _messageStatusController = StreamController<Map<String, dynamic>>.broadcast();
  final _messageDeletedController = StreamController<Map<String, dynamic>>.broadcast();
  final _broadcastController = StreamController<BroadcastModel>.broadcast();
  final _deviceUpdatedController = StreamController<Map<String, dynamic>>.broadcast();
  final _deviceRevokedController = StreamController<String>.broadcast();
  final _adminProfileUpdatedController = StreamController<Map<String, dynamic>>.broadcast();
  final _fileController = StreamController<Map<String, dynamic>>.broadcast();
  final _fileDeletedController = StreamController<Map<String, dynamic>>.broadcast();

  final _callIncomingController = StreamController<Map<String, dynamic>>.broadcast();
  final _callAcceptedController = StreamController<Map<String, dynamic>>.broadcast();
  final _callCandidateController = StreamController<Map<String, dynamic>>.broadcast();
  final _callRenegotiateController = StreamController<Map<String, dynamic>>.broadcast();
  final _callRenegotiateAnswerController = StreamController<Map<String, dynamic>>.broadcast();
  final _callRejectedController = StreamController<Map<String, dynamic>>.broadcast();
  final _callEndedController = StreamController<Map<String, dynamic>>.broadcast();
  final _supervisorJoinedController = StreamController<Map<String, dynamic>>.broadcast();
  final _supervisorLeftController = StreamController<Map<String, dynamic>>.broadcast();
  final _supervisorAnswerController = StreamController<Map<String, dynamic>>.broadcast();
  final _supervisorCandidateController = StreamController<Map<String, dynamic>>.broadcast();
  final _locationLatestController = StreamController<Map<String, dynamic>>.broadcast();
  final _adminLocationUpdatedController = StreamController<Map<String, dynamic>>.broadcast();
  final _operationUpdatedController = StreamController<Map<String, dynamic>>.broadcast();
  final _operationDeletedController = StreamController<Map<String, dynamic>>.broadcast();
  final _checkInCreatedController = StreamController<Map<String, dynamic>>.broadcast();
  final _checkInAcknowledgedController = StreamController<Map<String, dynamic>>.broadcast();
  final _emergencyCreatedController = StreamController<Map<String, dynamic>>.broadcast();
  final _emergencyUpdatedController = StreamController<Map<String, dynamic>>.broadcast();

  bool get isConnected => _socket?.connected ?? false;

  Stream<bool> get connectionStream => _connectionController.stream;
  Stream<MessageModel> get messageStream => _messageController.stream;
  Stream<Map<String, dynamic>> get messageStatusStream => _messageStatusController.stream;
  Stream<Map<String, dynamic>> get messageDeletedStream => _messageDeletedController.stream;
  Stream<BroadcastModel> get broadcastStream => _broadcastController.stream;
  Stream<Map<String, dynamic>> get deviceUpdatedStream => _deviceUpdatedController.stream;
  Stream<String> get deviceRevokedStream => _deviceRevokedController.stream;
  Stream<Map<String, dynamic>> get adminProfileUpdatedStream => _adminProfileUpdatedController.stream;
  Stream<Map<String, dynamic>> get fileStream => _fileController.stream;
  Stream<Map<String, dynamic>> get fileDeletedStream => _fileDeletedController.stream;

  Stream<Map<String, dynamic>> get callIncomingStream => _callIncomingController.stream;
  Stream<Map<String, dynamic>> get callAcceptedStream => _callAcceptedController.stream;
  Stream<Map<String, dynamic>> get callCandidateStream => _callCandidateController.stream;
  Stream<Map<String, dynamic>> get callRenegotiateStream => _callRenegotiateController.stream;
  Stream<Map<String, dynamic>> get callRenegotiateAnswerStream => _callRenegotiateAnswerController.stream;
  Stream<Map<String, dynamic>> get callRejectedStream => _callRejectedController.stream;
  Stream<Map<String, dynamic>> get callEndedStream => _callEndedController.stream;
  Stream<Map<String, dynamic>> get supervisorJoinedStream => _supervisorJoinedController.stream;
  Stream<Map<String, dynamic>> get supervisorLeftStream => _supervisorLeftController.stream;
  Stream<Map<String, dynamic>> get supervisorAnswerStream => _supervisorAnswerController.stream;
  Stream<Map<String, dynamic>> get supervisorCandidateStream => _supervisorCandidateController.stream;
  Stream<Map<String, dynamic>> get locationLatestStream => _locationLatestController.stream;
  Stream<Map<String, dynamic>> get adminLocationUpdatedStream => _adminLocationUpdatedController.stream;
  Stream<Map<String, dynamic>> get operationUpdatedStream => _operationUpdatedController.stream;
  Stream<Map<String, dynamic>> get operationDeletedStream => _operationDeletedController.stream;
  Stream<Map<String, dynamic>> get checkInCreatedStream => _checkInCreatedController.stream;
  Stream<Map<String, dynamic>> get checkInAcknowledgedStream => _checkInAcknowledgedController.stream;
  Stream<Map<String, dynamic>> get emergencyCreatedStream => _emergencyCreatedController.stream;
  Stream<Map<String, dynamic>> get emergencyUpdatedStream => _emergencyUpdatedController.stream;

  void connect(String serverUrl, String token) {
    disconnect();

    _socket = io.io(
      serverUrl,
      io.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .setAuth({'token': token})
          .enableReconnection()
          .setReconnectionDelay(1500)
          .build(),
    );

    _socket!.onConnect((_) => _connectionController.add(true));
    _socket!.onDisconnect((_) => _connectionController.add(false));
    _socket!.onConnectError((_) => _connectionController.add(false));

    _socket!.on('message:new', (data) {
      if (data is Map) {
        _messageController.add(MessageModel.fromJson(Map<String, dynamic>.from(data)));
      }
    });

    _socket!.on('message:status', (data) {
      if (data is Map) {
        _messageStatusController.add(Map<String, dynamic>.from(data));
      }
    });

    _socket!.on('message:deleted', (data) {
      if (data is Map) {
        _messageDeletedController.add(Map<String, dynamic>.from(data));
      }
    });

    _socket!.on('broadcast:new', (data) {
      if (data is Map) {
        _broadcastController.add(BroadcastModel.fromJson(Map<String, dynamic>.from(data)));
      }
    });

    _socket!.on('device:updated', (data) {
      if (data is Map) {
        _deviceUpdatedController.add(Map<String, dynamic>.from(data));
      }
    });

    _socket!.on('device:revoked', (data) {
      final msg = data is Map ? (data['message']?.toString() ?? 'Device revoked') : 'Device revoked';
      _deviceRevokedController.add(msg);
    });

    _socket!.on('admin:profile-updated', (data) {
      if (data is Map) {
        _adminProfileUpdatedController.add(Map<String, dynamic>.from(data));
      }
    });

    _socket!.on('file:new', (data) {
      if (data is Map) {
        _fileController.add(Map<String, dynamic>.from(data));
      }
    });
    _socket!.on('file:deleted', (data) {
      if (data is Map) {
        _fileDeletedController.add(Map<String, dynamic>.from(data));
      }
    });

    _socket!.on('call:incoming', (data) {
      if (data is Map) _callIncomingController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('call:accepted', (data) {
      if (data is Map) _callAcceptedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('call:candidate', (data) {
      if (data is Map) _callCandidateController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('call:renegotiate', (data) {
      if (data is Map) _callRenegotiateController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('call:renegotiate-answer', (data) {
      if (data is Map) _callRenegotiateAnswerController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('call:rejected', (data) {
      if (data is Map) _callRejectedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('call:ended', (data) {
      if (data is Map) _callEndedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('call:supervisor-joined', (data) {
      if (data is Map) _supervisorJoinedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('call:supervisor-left', (data) {
      if (data is Map) _supervisorLeftController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('call:supervisor-answer', (data) {
      if (data is Map) _supervisorAnswerController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('call:supervisor-candidate', (data) {
      if (data is Map) _supervisorCandidateController.add(Map<String, dynamic>.from(data));
    });

    _socket!.on('location:latest', (data) {
      if (data is Map) _locationLatestController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('admin:location-updated', (data) {
      if (data is Map) _adminLocationUpdatedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('operation:updated', (data) {
      if (data is Map) _operationUpdatedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('operation:deleted', (data) {
      if (data is Map) _operationDeletedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('checkin:created', (data) {
      if (data is Map) _checkInCreatedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('checkin:acknowledged', (data) {
      if (data is Map) _checkInAcknowledgedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('operation:activated', (data) {
      if (data is Map) _operationUpdatedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('operation:completed', (data) {
      if (data is Map) _operationUpdatedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('emergency:created', (data) {
      if (data is Map) _emergencyCreatedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('emergency:updated', (data) {
      if (data is Map) _emergencyUpdatedController.add(Map<String, dynamic>.from(data));
    });
    _socket!.on('emergency:cancelled', (data) {
      if (data is Map) _emergencyUpdatedController.add(Map<String, dynamic>.from(data));
    });
  }

  void joinRoom(String roomId) => _socket?.emit('room:join', {'roomId': roomId});
  void leaveRoom(String roomId) => _socket?.emit('room:leave', {'roomId': roomId});

  void emitMessageDelivered(String messageId, String roomId) {
    _socket?.emit('message:delivered', {'messageId': messageId, 'roomId': roomId});
  }

  void emitMessageRead(String roomId) {
    _socket?.emit('message:read', {'roomId': roomId});
  }

  void emitCallOffer(Map<String, dynamic> payload) => _socket?.emit('call:offer', payload);
  void emitCallAnswer(Map<String, dynamic> payload) => _socket?.emit('call:answer', payload);
  void emitCallCandidate(Map<String, dynamic> payload) => _socket?.emit('call:candidate', payload);
  void emitCallRenegotiate(Map<String, dynamic> payload) => _socket?.emit('call:renegotiate', payload);
  void emitCallRenegotiateAnswer(Map<String, dynamic> payload) => _socket?.emit('call:renegotiate-answer', payload);
  void emitCallReject(Map<String, dynamic> payload) => _socket?.emit('call:reject', payload);
  void emitCallEnd(Map<String, dynamic> payload) => _socket?.emit('call:end', payload);
  void emitCallHeartbeat(Map<String, dynamic> payload) => _socket?.emit('call:heartbeat', payload);
  void emitSupervisorOffer(Map<String, dynamic> payload) => _socket?.emit('call:supervisor-offer', payload);
  void emitSupervisorCandidate(Map<String, dynamic> payload) => _socket?.emit('call:supervisor-candidate', payload);

  void disconnect() {
    if (_socket != null) {
      _socket!.clearListeners();
      _socket!.disconnect();
      _socket!.dispose();
      _socket = null;
    }
    _connectionController.add(false);
  }

  void dispose() {
    disconnect();
    _connectionController.close();
    _messageController.close();
    _messageStatusController.close();
    _messageDeletedController.close();
    _broadcastController.close();
    _deviceUpdatedController.close();
    _deviceRevokedController.close();
    _adminProfileUpdatedController.close();
    _fileController.close();
    _fileDeletedController.close();
    _callIncomingController.close();
    _callAcceptedController.close();
    _callCandidateController.close();
    _callRenegotiateController.close();
    _callRenegotiateAnswerController.close();
    _callRejectedController.close();
    _callEndedController.close();
    _supervisorJoinedController.close();
    _supervisorLeftController.close();
    _supervisorAnswerController.close();
    _supervisorCandidateController.close();
    _locationLatestController.close();
    _adminLocationUpdatedController.close();
    _operationUpdatedController.close();
    _operationDeletedController.close();
    _checkInCreatedController.close();
    _checkInAcknowledgedController.close();
    _emergencyCreatedController.close();
    _emergencyUpdatedController.close();
  }
}
