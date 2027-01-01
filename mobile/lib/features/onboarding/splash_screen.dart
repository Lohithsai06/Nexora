import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../providers/app_provider.dart';
import '../../shared/widgets/nexora_logo.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    _bootstrap();
  }

  Future<void> _bootstrap() async {
    final provider = context.read<AppProvider>();
    await provider.init();
    await Future.delayed(const Duration(milliseconds: 900));
    if (!mounted) return;

    if (provider.isAuthenticated && provider.serverUrl.isNotEmpty) {
      Navigator.of(context).pushReplacementNamed('/home');
    } else if (provider.serverUrl.isNotEmpty) {
      Navigator.of(context).pushReplacementNamed('/login');
    } else {
      Navigator.of(context).pushReplacementNamed('/connect');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: Stack(
        children: [
          Positioned(
            bottom: 0,
            left: 0,
            right: 0,
            child: Container(
              height: 140,
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [
                    Colors.white,
                    NexoraTheme.primaryGreenSoft.withValues(alpha: 0.7),
                  ],
                ),
              ),
            ),
          ),
          SafeArea(
            child: Center(
              child: Padding(
                padding: const EdgeInsets.all(32),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    const NexoraLogo(size: 72, showText: true, showSubtitle: false),
                    const SizedBox(height: 16),
                    const Text(
                      'Connect, Share and\nCollaborate Locally',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w500,
                        color: NexoraTheme.textPrimary,
                        height: 1.4,
                      ),
                    ),
                    const SizedBox(height: 36),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: NexoraTheme.bgWarm,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: NexoraTheme.borderLight),
                          ),
                          child: const Icon(
                            Icons.laptop_mac_rounded,
                            size: 44,
                            color: NexoraTheme.primaryGreen,
                          ),
                        ),
                        const SizedBox(width: 14),
                        const Icon(Icons.sync_alt_rounded, color: NexoraTheme.primaryGreen),
                        const SizedBox(width: 14),
                        Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: NexoraTheme.bgWarm,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(color: NexoraTheme.borderLight),
                          ),
                          child: const Icon(
                            Icons.smartphone_rounded,
                            size: 44,
                            color: NexoraTheme.primaryGreen,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 40),
                    const SizedBox(
                      width: 24,
                      height: 24,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.5,
                        color: NexoraTheme.primaryGreen,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
