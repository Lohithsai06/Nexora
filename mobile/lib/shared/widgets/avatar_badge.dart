import 'package:flutter/material.dart';
import '../../app/theme.dart';

class AvatarBadge extends StatelessWidget {
  final String name;
  final double radius;
  final bool isOnline;
  final bool isGroup;

  const AvatarBadge({
    super.key,
    required this.name,
    this.radius = 22,
    this.isOnline = false,
    this.isGroup = false,
  });

  @override
  Widget build(BuildContext context) {
    final initial = name.trim().isNotEmpty ? name.trim()[0].toUpperCase() : 'N';
    return Stack(
      children: [
        CircleAvatar(
          radius: radius,
          backgroundColor: isGroup
              ? const Color(0xFF1E3A8A)
              : NexoraTheme.primaryGreenSoft,
          child: isGroup
              ? Icon(Icons.groups_rounded, color: Colors.white, size: radius * 1.05)
              : Text(
                  initial,
                  style: TextStyle(
                    color: NexoraTheme.primaryGreenDark,
                    fontWeight: FontWeight.w800,
                    fontSize: radius * 0.85,
                  ),
                ),
        ),
        if (isOnline)
          Positioned(
            right: 0,
            bottom: 0,
            child: Container(
              width: radius * 0.55,
              height: radius * 0.55,
              decoration: BoxDecoration(
                color: NexoraTheme.primaryGreen,
                shape: BoxShape.circle,
                border: Border.all(color: Colors.white, width: 2),
              ),
            ),
          ),
      ],
    );
  }
}
