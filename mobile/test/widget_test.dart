import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/utils/formatters.dart';
import 'package:mobile/shared/widgets/nexora_logo.dart';

void main() {
  testWidgets('NexoraLogo renders brand title', (WidgetTester tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(body: NexoraLogo(showText: true, showSubtitle: true)),
      ),
    );

    expect(find.text('NEXORA'), findsOneWidget);
    expect(find.text('Offline Communication Platform'), findsOneWidget);
  });

  test('formatters format bytes and duration accurately', () {
    expect(formatBytes(0), '0 B');
    expect(formatBytes(1024), '1.0 KB');
    expect(formatDuration(125), '02:05');
  });
}
