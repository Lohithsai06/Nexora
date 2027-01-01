import 'dart:async';
import 'package:flutter_webrtc/flutter_webrtc.dart';

class WebRTCService {
  RTCPeerConnection? _peerConnection;
  MediaStream? _localStream;
  MediaStream? _remoteStream;

  final RTCVideoRenderer localRenderer = RTCVideoRenderer();
  final RTCVideoRenderer remoteRenderer = RTCVideoRenderer();
  bool _renderersInitialized = false;

  bool _remoteDescriptionSet = false;
  final List<RTCIceCandidate> _pendingCandidates = [];
  final Set<String> _seenCandidateStrings = {};

  // Separate send-only peer connections for authorized Admin Supervisor monitoring
  final Map<String, RTCPeerConnection> _supervisorPeers = {};
  final Map<String, bool> _supervisorRemoteSet = {};
  final Map<String, List<RTCIceCandidate>> _supervisorPendingCandidates = {};

  final _connectionStateController = StreamController<RTCPeerConnectionState>.broadcast();
  final _remoteStreamReadyController = StreamController<bool>.broadcast();

  Stream<RTCPeerConnectionState> get connectionStateStream => _connectionStateController.stream;
  Stream<bool> get remoteStreamReadyStream => _remoteStreamReadyController.stream;

  bool isMuted = false;
  bool isSpeakerOn = true;
  bool isCameraEnabled = true;
  bool isScreenSharing = false;
  MediaStream? _screenStream;

  Future<void> initRenderers() async {
    if (_renderersInitialized) return;
    await localRenderer.initialize();
    await remoteRenderer.initialize();
    _renderersInitialized = true;
  }

  Future<void> startLocalMedia({required bool isVideo}) async {
    if (_peerConnection != null || _localStream != null) {
      await endCall();
    }
    await initRenderers();
    isCameraEnabled = isVideo;

    final constraints = <String, dynamic>{
      'audio': {
        'echoCancellation': true,
        'noiseSuppression': true,
        'autoGainControl': true,
      },
      'video': isVideo
          ? {
              'facingMode': 'user',
              'width': {'ideal': 640},
              'height': {'ideal': 480},
              'frameRate': {'ideal': 30},
            }
          : false,
    };

    _localStream = await navigator.mediaDevices.getUserMedia(constraints);
    localRenderer.srcObject = _localStream;
    await Helper.setSpeakerphoneOn(isVideo);
    isSpeakerOn = isVideo;
  }

  Future<void> createPeer({
    required void Function(Map<String, dynamic> candidateMap) onIceCandidate,
  }) async {
    // LAN-first configuration: empty ICE servers for direct host-candidate P2P
    final config = <String, dynamic>{
      'iceServers': <Map<String, dynamic>>[],
      'sdpSemantics': 'unified-plan',
    };

    _remoteDescriptionSet = false;
    _pendingCandidates.clear();
    _seenCandidateStrings.clear();

    _peerConnection = await createPeerConnection(config);

    if (_localStream != null) {
      for (final track in _localStream!.getTracks()) {
        await _peerConnection!.addTrack(track, _localStream!);
      }
    }

    _peerConnection!.onIceCandidate = (RTCIceCandidate candidate) {
      if (candidate.candidate != null) {
        onIceCandidate({
          'candidate': candidate.candidate,
          'sdpMid': candidate.sdpMid,
          'sdpMLineIndex': candidate.sdpMLineIndex,
        });
      }
    };

    _peerConnection!.onTrack = (RTCTrackEvent event) async {
      if (event.streams.isNotEmpty) {
        _remoteStream = event.streams[0];
        remoteRenderer.srcObject = _remoteStream;
        _remoteStreamReadyController.add(true);
      } else {
        _remoteStream ??= await createLocalMediaStream('remote');
        await _remoteStream!.addTrack(event.track);
        remoteRenderer.srcObject = _remoteStream;
        _remoteStreamReadyController.add(true);
      }
    };

    _peerConnection!.onConnectionState = (RTCPeerConnectionState state) {
      _connectionStateController.add(state);
    };
  }

  Future<Map<String, dynamic>> createOffer() async {
    final offer = await _peerConnection!.createOffer();
    await _peerConnection!.setLocalDescription(offer);
    return {'sdp': offer.sdp, 'type': offer.type};
  }

  Future<Map<String, dynamic>> createAnswer(Map<String, dynamic> offerMap) async {
    final remoteDesc = RTCSessionDescription(
      offerMap['sdp']?.toString(),
      offerMap['type']?.toString() ?? 'offer',
    );
    await _peerConnection!.setRemoteDescription(remoteDesc);
    _remoteDescriptionSet = true;
    await _drainPendingCandidates();

    final answer = await _peerConnection!.createAnswer();
    await _peerConnection!.setLocalDescription(answer);
    return {'sdp': answer.sdp, 'type': answer.type};
  }

  Future<void> applyAnswer(Map<String, dynamic> answerMap) async {
    final remoteDesc = RTCSessionDescription(
      answerMap['sdp']?.toString(),
      answerMap['type']?.toString() ?? 'answer',
    );
    await _peerConnection!.setRemoteDescription(remoteDesc);
    _remoteDescriptionSet = true;
    await _drainPendingCandidates();
  }

  Future<void> addIceCandidate(Map<String, dynamic> candMap) async {
    final candStr = candMap['candidate']?.toString() ?? '';
    if (candStr.isEmpty || _seenCandidateStrings.contains(candStr)) return;
    _seenCandidateStrings.add(candStr);

    final candidate = RTCIceCandidate(
      candStr,
      candMap['sdpMid']?.toString(),
      candMap['sdpMLineIndex'] is int
          ? candMap['sdpMLineIndex'] as int
          : int.tryParse(candMap['sdpMLineIndex']?.toString() ?? '0'),
    );

    if (_peerConnection == null || !_remoteDescriptionSet) {
      _pendingCandidates.add(candidate);
      return;
    }
    try {
      await _peerConnection!.addCandidate(candidate);
    } catch (_) {}
  }

  Future<void> _drainPendingCandidates() async {
    for (final c in _pendingCandidates) {
      try {
        await _peerConnection?.addCandidate(c);
      } catch (_) {}
    }
    _pendingCandidates.clear();
  }

  void toggleMute() {
    isMuted = !isMuted;
    _localStream?.getAudioTracks().forEach((t) => t.enabled = !isMuted);
  }

  Future<void> toggleSpeaker() async {
    isSpeakerOn = !isSpeakerOn;
    await Helper.setSpeakerphoneOn(isSpeakerOn);
  }

  void toggleCamera() {
    isCameraEnabled = !isCameraEnabled;
    _localStream?.getVideoTracks().forEach((t) => t.enabled = isCameraEnabled);
  }

  Future<void> switchCamera() async {
    final tracks = _localStream?.getVideoTracks() ?? [];
    if (tracks.isNotEmpty) {
      await Helper.switchCamera(tracks.first);
    }
  }

  Future<Map<String, dynamic>?> startScreenShare() async {
    if (_peerConnection == null) return null;
    _screenStream = await navigator.mediaDevices.getDisplayMedia({'video': true});
    final screenTracks = _screenStream?.getVideoTracks() ?? [];
    if (screenTracks.isEmpty) return null;

    final screenTrack = screenTracks.first;
    final senders = await _peerConnection!.getSenders();
    RTCRtpSender? videoSender;
    for (final s in senders) {
      if (s.track?.kind == 'video') {
        videoSender = s;
        break;
      }
    }

    if (videoSender != null) {
      await videoSender.replaceTrack(screenTrack);
    } else {
      await _peerConnection!.addTrack(screenTrack, _screenStream!);
    }
    localRenderer.srcObject = _screenStream;
    isScreenSharing = true;

    final offer = await _peerConnection!.createOffer();
    await _peerConnection!.setLocalDescription(offer);
    return {'sdp': offer.sdp, 'type': offer.type};
  }

  Future<Map<String, dynamic>?> stopScreenShare() async {
    isScreenSharing = false;
    try {
      _screenStream?.getTracks().forEach((t) => t.stop());
      await _screenStream?.dispose();
    } catch (_) {}
    _screenStream = null;

    if (_peerConnection == null) return null;
    final camTracks = _localStream?.getVideoTracks() ?? [];
    final senders = await _peerConnection!.getSenders();
    for (final s in senders) {
      if (s.track?.kind == 'video') {
        await s.replaceTrack(camTracks.isNotEmpty ? camTracks.first : null);
      }
    }
    localRenderer.srcObject = _localStream;

    final offer = await _peerConnection!.createOffer();
    await _peerConnection!.setLocalDescription(offer);
    return {'sdp': offer.sdp, 'type': offer.type};
  }

  Future<Map<String, dynamic>> handleRemoteRenegotiate(Map<String, dynamic> offerMap) async {
    final desc = RTCSessionDescription(
      offerMap['sdp']?.toString(),
      offerMap['type']?.toString() ?? 'offer',
    );
    await _peerConnection!.setRemoteDescription(desc);
    final answer = await _peerConnection!.createAnswer();
    await _peerConnection!.setLocalDescription(answer);
    return {'sdp': answer.sdp, 'type': answer.type};
  }

  Future<Map<String, dynamic>?> createSupervisorOffer(
    String supervisorId, {
    required void Function(Map<String, dynamic> candidateMap) onIceCandidate,
  }) async {
    if (_localStream == null) return null;
    await closeSupervisorPeer(supervisorId);

    final config = <String, dynamic>{
      'iceServers': <Map<String, dynamic>>[],
      'sdpSemantics': 'unified-plan',
    };

    final pc = await createPeerConnection(config);
    _supervisorPeers[supervisorId] = pc;
    _supervisorRemoteSet[supervisorId] = false;
    _supervisorPendingCandidates[supervisorId] = [];

    for (final track in _localStream!.getTracks()) {
      await pc.addTrack(track, _localStream!);
    }

    pc.onIceCandidate = (RTCIceCandidate candidate) {
      if (candidate.candidate != null) {
        onIceCandidate({
          'candidate': candidate.candidate,
          'sdpMid': candidate.sdpMid,
          'sdpMLineIndex': candidate.sdpMLineIndex,
        });
      }
    };

    final offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    return {'sdp': offer.sdp, 'type': offer.type};
  }

  Future<void> applySupervisorAnswer(String supervisorId, Map<String, dynamic> answerMap) async {
    final pc = _supervisorPeers[supervisorId];
    if (pc == null) return;
    final remoteDesc = RTCSessionDescription(
      answerMap['sdp']?.toString(),
      answerMap['type']?.toString() ?? 'answer',
    );
    await pc.setRemoteDescription(remoteDesc);
    _supervisorRemoteSet[supervisorId] = true;
    for (final c in _supervisorPendingCandidates[supervisorId] ?? const <RTCIceCandidate>[]) {
      await pc.addCandidate(c);
    }
    _supervisorPendingCandidates[supervisorId]?.clear();
  }

  Future<void> addSupervisorIceCandidate(String supervisorId, Map<String, dynamic> candMap) async {
    final candidate = RTCIceCandidate(
      candMap['candidate']?.toString(),
      candMap['sdpMid']?.toString(),
      candMap['sdpMLineIndex'] is int
          ? candMap['sdpMLineIndex'] as int
          : int.tryParse(candMap['sdpMLineIndex']?.toString() ?? '0'),
    );
    final pc = _supervisorPeers[supervisorId];
    if (pc == null || _supervisorRemoteSet[supervisorId] != true) {
      _supervisorPendingCandidates.putIfAbsent(supervisorId, () => []).add(candidate);
      return;
    }
    await pc.addCandidate(candidate);
  }

  Future<void> closeSupervisorPeer(String supervisorId) async {
    final pc = _supervisorPeers.remove(supervisorId);
    _supervisorRemoteSet.remove(supervisorId);
    _supervisorPendingCandidates.remove(supervisorId);
    try {
      await pc?.close();
      await pc?.dispose();
    } catch (_) {}
  }

  Future<void> closeAllSupervisorPeers() async {
    final ids = _supervisorPeers.keys.toList();
    for (final id in ids) {
      await closeSupervisorPeer(id);
    }
  }

  Future<void> endCall() async {
    await closeAllSupervisorPeers();
    _pendingCandidates.clear();
    _seenCandidateStrings.clear();
    _remoteDescriptionSet = false;
    isScreenSharing = false;

    if (_renderersInitialized) {
      localRenderer.srcObject = null;
      remoteRenderer.srcObject = null;
    }

    try {
      _screenStream?.getTracks().forEach((t) => t.stop());
      await _screenStream?.dispose();
    } catch (_) {}
    _screenStream = null;

    try {
      _localStream?.getTracks().forEach((t) => t.stop());
      await _localStream?.dispose();
    } catch (_) {}
    _localStream = null;

    try {
      _remoteStream?.getTracks().forEach((t) => t.stop());
      await _remoteStream?.dispose();
    } catch (_) {}
    _remoteStream = null;

    try {
      await _peerConnection?.close();
      await _peerConnection?.dispose();
    } catch (_) {}
    _peerConnection = null;

    try {
      await Helper.setSpeakerphoneOn(false);
    } catch (_) {}
    isSpeakerOn = false;
    isMuted = false;
  }

  Future<void> dispose() async {
    await endCall();
    if (_renderersInitialized) {
      await localRenderer.dispose();
      await remoteRenderer.dispose();
      _renderersInitialized = false;
    }
    await _connectionStateController.close();
    await _remoteStreamReadyController.close();
  }
}
