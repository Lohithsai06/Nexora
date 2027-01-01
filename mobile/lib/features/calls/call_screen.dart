import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:provider/provider.dart';
import 'package:wakelock_plus/wakelock_plus.dart';
import '../../app/theme.dart';
import '../../core/utils/formatters.dart';
import '../../providers/app_provider.dart';
import '../../shared/widgets/avatar_badge.dart';

class CallScreen extends StatefulWidget {
  const CallScreen({super.key});

  @override
  State<CallScreen> createState() => _CallScreenState();
}

class _CallScreenState extends State<CallScreen> {
  bool _popped = false;

  @override
  void initState() {
    super.initState();
    WakelockPlus.enable().catchError((_) {});
  }

  @override
  void dispose() {
    WakelockPlus.disable().catchError((_) {});
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();

    if (provider.callPhase == CallPhase.idle && !_popped) {
      _popped = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && Navigator.of(context).canPop()) {
          Navigator.of(context).pop();
        }
      });
    }

    final isVideo = provider.activeCallIsVideo;
    final phase = provider.callPhase;
    final statusText = switch (phase) {
      CallPhase.outgoing => 'Calling...',
      CallPhase.incoming => isVideo ? 'Incoming Video Call' : 'Incoming Voice Call',
      CallPhase.connecting => 'Connecting...',
      CallPhase.connected => formatDuration(provider.callSeconds),
      CallPhase.idle => 'Ended',
    };

    if (isVideo && phase != CallPhase.incoming) {
      return Scaffold(
        backgroundColor: Colors.black,
        body: Stack(
          children: [
            Positioned.fill(
              child: RTCVideoView(
                provider.webrtc.remoteRenderer,
                objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
              ),
            ),
            Positioned(
              top: 48,
              left: 16,
              right: 16,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                    decoration: BoxDecoration(
                      color: Colors.black54,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          provider.activePeerName,
                          style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
                        ),
                        Text(
                          statusText,
                          style: const TextStyle(color: Colors.white70, fontSize: 12),
                        ),
                      ],
                    ),
                  ),
                  if (provider.supervisorConnected)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.black54,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: Colors.white24),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.visibility_outlined, color: Colors.white70, size: 13),
                          const SizedBox(width: 5),
                          Text(
                            '${provider.supervisorName.isNotEmpty ? provider.supervisorName : provider.adminName} · Supervisor connected · View only',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 11,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
            // Local PiP Preview
            Positioned(
              right: 16,
              bottom: 120,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: Container(
                  width: 110,
                  height: 155,
                  color: Colors.grey.shade900,
                  child: RTCVideoView(
                    provider.webrtc.localRenderer,
                    mirror: true,
                    objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover,
                  ),
                ),
              ),
            ),
            // Controls
            Positioned(
              left: 16,
              right: 16,
              bottom: 32,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: [
                  _CallBtn(
                    icon: provider.webrtc.isMuted ? Icons.mic_off_rounded : Icons.mic_rounded,
                    bg: provider.webrtc.isMuted ? Colors.white : Colors.white24,
                    fg: provider.webrtc.isMuted ? Colors.black : Colors.white,
                    onTap: () {
                      setState(() => provider.webrtc.toggleMute());
                    },
                  ),
                  _CallBtn(
                    icon: provider.webrtc.isCameraEnabled
                        ? Icons.videocam_rounded
                        : Icons.videocam_off_rounded,
                    bg: provider.webrtc.isCameraEnabled ? Colors.white24 : Colors.white,
                    fg: provider.webrtc.isCameraEnabled ? Colors.white : Colors.black,
                    onTap: () {
                      setState(() => provider.webrtc.toggleCamera());
                    },
                  ),
                  _CallBtn(
                    icon: Icons.cameraswitch_rounded,
                    bg: Colors.white24,
                    fg: Colors.white,
                    onTap: () => provider.webrtc.switchCamera(),
                  ),
                  _CallBtn(
                    icon: provider.webrtc.isScreenSharing
                        ? Icons.stop_screen_share_rounded
                        : Icons.screen_share_rounded,
                    bg: provider.webrtc.isScreenSharing ? Colors.white : Colors.white24,
                    fg: provider.webrtc.isScreenSharing ? Colors.black : Colors.white,
                    onTap: () => provider.toggleScreenShare(),
                  ),
                  _CallBtn(
                    icon: Icons.call_end_rounded,
                    bg: NexoraTheme.dangerRed,
                    fg: Colors.white,
                    onTap: () => provider.endCurrentCall(),
                  ),
                ],
              ),
            ),
          ],
        ),
      );
    }

    // Audio Call / Incoming Call Screen
    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                children: [
                  const SizedBox(height: 24),
                  Text(
                    statusText,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: NexoraTheme.primaryGreen,
                    ),
                  ),
                  const SizedBox(height: 28),
                  AvatarBadge(name: provider.activePeerName, radius: 52, isOnline: true),
                  const SizedBox(height: 18),
                  Text(
                    provider.activePeerName,
                    style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'NEXORA Local Encrypted P2P',
                    style: TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                  ),
                  if (provider.supervisorConnected) ...[
                    const SizedBox(height: 12),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: NexoraTheme.bgWarm,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: NexoraTheme.borderLight),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.visibility_outlined, size: 14, color: NexoraTheme.textSecondary),
                          const SizedBox(width: 6),
                          Text(
                            '${provider.supervisorName.isNotEmpty ? provider.supervisorName : provider.adminName} · Supervisor connected · View only',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: NexoraTheme.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
              if (phase == CallPhase.incoming)
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    _CallBtn(
                      icon: Icons.call_end_rounded,
                      bg: NexoraTheme.dangerRed,
                      fg: Colors.white,
                      size: 64,
                      onTap: () => provider.rejectIncomingCall(),
                    ),
                    _CallBtn(
                      icon: isVideo ? Icons.videocam_rounded : Icons.call_rounded,
                      bg: NexoraTheme.primaryGreen,
                      fg: Colors.white,
                      size: 64,
                      onTap: () => provider.acceptIncomingCall(),
                    ),
                  ],
                )
              else
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    _CallBtn(
                      icon: provider.webrtc.isMuted ? Icons.mic_off_rounded : Icons.mic_rounded,
                      bg: provider.webrtc.isMuted
                          ? NexoraTheme.textPrimary
                          : NexoraTheme.bgWarm,
                      fg: provider.webrtc.isMuted ? Colors.white : NexoraTheme.textPrimary,
                      onTap: () {
                        setState(() => provider.webrtc.toggleMute());
                      },
                    ),
                    _CallBtn(
                      icon: provider.webrtc.isSpeakerOn
                          ? Icons.volume_up_rounded
                          : Icons.hearing_rounded,
                      bg: provider.webrtc.isSpeakerOn
                          ? NexoraTheme.primaryGreenSoft
                          : NexoraTheme.bgWarm,
                      fg: provider.webrtc.isSpeakerOn
                          ? NexoraTheme.primaryGreenDark
                          : NexoraTheme.textPrimary,
                      onTap: () async {
                        await provider.webrtc.toggleSpeaker();
                        if (mounted) setState(() {});
                      },
                    ),
                    _CallBtn(
                      icon: Icons.call_end_rounded,
                      bg: NexoraTheme.dangerRed,
                      fg: Colors.white,
                      onTap: () => provider.endCurrentCall(),
                    ),
                  ],
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CallBtn extends StatelessWidget {
  final IconData icon;
  final Color bg;
  final Color fg;
  final double size;
  final VoidCallback onTap;

  const _CallBtn({
    required this.icon,
    required this.bg,
    required this.fg,
    this.size = 56,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(size / 2),
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
        child: Icon(icon, color: fg, size: size * 0.45),
      ),
    );
  }
}
