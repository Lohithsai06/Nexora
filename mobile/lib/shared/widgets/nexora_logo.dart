import 'package:flutter/material.dart';
import '../../app/theme.dart';

class NexoraLogo extends StatelessWidget {
  final double size;
  final bool showText;
  final bool showSubtitle;

  const NexoraLogo({
    super.key,
    this.size = 44,
    this.showText = true,
    this.showSubtitle = false,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
            color: NexoraTheme.primaryGreen,
            borderRadius: BorderRadius.circular(size * 0.25),
            boxShadow: [
              BoxShadow(
                color: NexoraTheme.primaryGreen.withValues(alpha: 0.25),
                blurRadius: 10,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          alignment: Alignment.center,
          child: Text(
            'N',
            style: TextStyle(
              color: Colors.white,
              fontSize: size * 0.56,
              fontWeight: FontWeight.w900,
            ),
          ),
        ),
        if (showText) ...[
          const SizedBox(height: 10),
          const Text(
            'NEXORA',
            style: TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.w900,
              letterSpacing: 0.5,
              color: NexoraTheme.textPrimary,
            ),
          ),
        ],
        if (showSubtitle) ...[
          const SizedBox(height: 2),
          const Text(
            'Offline Communication Platform',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w500,
              color: NexoraTheme.textSecondary,
            ),
          ),
        ],
      ],
    );
  }
}
