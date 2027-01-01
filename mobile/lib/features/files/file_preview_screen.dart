import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';
import 'package:provider/provider.dart';
import 'package:video_player/video_player.dart';
import '../../app/theme.dart';
import '../../core/utils/formatters.dart';
import '../../providers/app_provider.dart';

class FilePreviewScreen extends StatefulWidget {
  final String fileId;
  final String fileName;
  final String mimeType;
  final String category;
  final int size;
  final String uploaderName;

  const FilePreviewScreen({
    super.key,
    required this.fileId,
    required this.fileName,
    this.mimeType = '',
    this.category = 'others',
    this.size = 0,
    this.uploaderName = '',
  });

  @override
  State<FilePreviewScreen> createState() => _FilePreviewScreenState();
}

class _FilePreviewScreenState extends State<FilePreviewScreen> {
  final TransformationController _zoomController = TransformationController();
  VideoPlayerController? _videoController;
  bool _videoInitialized = false;
  String _videoError = '';
  bool _downloading = false;

  bool get _isImage {
    final lower = widget.fileName.toLowerCase();
    return widget.category == 'images' ||
        widget.mimeType.startsWith('image/') ||
        lower.endsWith('.png') ||
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg') ||
        lower.endsWith('.webp');
  }

  bool get _isVideo {
    final lower = widget.fileName.toLowerCase();
    return widget.category == 'videos' ||
        widget.mimeType.startsWith('video/') ||
        lower.endsWith('.mp4') ||
        lower.endsWith('.mov') ||
        lower.endsWith('.webm');
  }

  @override
  void initState() {
    super.initState();
    if (_isVideo) {
      _initVideo();
    }
  }

  Future<void> _initVideo() async {
    final provider = context.read<AppProvider>();
    final url = provider.api.getFilePreviewUrl(widget.fileId, provider.authToken);
    try {
      final ctrl = VideoPlayerController.networkUrl(Uri.parse(url));
      _videoController = ctrl;
      await ctrl.initialize();
      if (mounted) {
        setState(() => _videoInitialized = true);
      }
    } catch (e) {
      if (mounted) {
        setState(() => _videoError = 'Could not load video preview ($e)');
      }
    }
  }

  @override
  void dispose() {
    _zoomController.dispose();
    _videoController?.dispose();
    super.dispose();
  }

  Future<void> _downloadFile() async {
    if (_downloading) return;
    setState(() => _downloading = true);
    try {
      final saved = await context.read<AppProvider>().api.downloadFile(widget.fileId, widget.fileName);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Saved ${widget.fileName}'),
          action: SnackBarAction(
            label: 'Open',
            onPressed: () => OpenFilex.open(saved.path),
          ),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Download failed: $e')));
      }
    } finally {
      if (mounted) setState(() => _downloading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.read<AppProvider>();
    final streamUrl = provider.api.getFilePreviewUrl(widget.fileId, provider.authToken);

    return Scaffold(
      backgroundColor: _isImage || _isVideo ? Colors.black : NexoraTheme.bgWarm,
      appBar: AppBar(
        backgroundColor: _isImage || _isVideo ? Colors.black : Colors.white,
        foregroundColor: _isImage || _isVideo ? Colors.white : NexoraTheme.textPrimary,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.fileName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15)),
            if (widget.uploaderName.isNotEmpty)
              Text(
                'Shared by ${widget.uploaderName} • ${formatBytes(widget.size)}',
                style: TextStyle(
                  fontSize: 11,
                  color: _isImage || _isVideo ? Colors.white70 : NexoraTheme.textSecondary,
                ),
              ),
          ],
        ),
        actions: [
          IconButton(
            icon: _downloading
                ? SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: _isImage || _isVideo ? Colors.white : NexoraTheme.primaryGreen,
                    ),
                  )
                : const Icon(Icons.download_rounded),
            tooltip: 'Download',
            onPressed: _downloading ? null : _downloadFile,
          ),
        ],
      ),
      body: Center(
        child: _isImage
            ? GestureDetector(
                onDoubleTap: () {
                  if (_zoomController.value != Matrix4.identity()) {
                    _zoomController.value = Matrix4.identity();
                  } else {
                    _zoomController.value = Matrix4.diagonal3Values(2.2, 2.2, 1.0);
                  }
                },
                child: InteractiveViewer(
                  transformationController: _zoomController,
                  minScale: 0.8,
                  maxScale: 4.5,
                  child: Image.network(
                    streamUrl,
                    fit: BoxFit.contain,
                    loadingBuilder: (_, child, progress) => progress == null
                        ? child
                        : const CircularProgressIndicator(color: NexoraTheme.primaryGreen),
                    errorBuilder: (_, _, _) => const Text(
                      'Failed to load image preview.',
                      style: TextStyle(color: Colors.white70),
                    ),
                  ),
                ),
              )
            : _isVideo
                ? _videoError.isNotEmpty
                    ? Padding(
                        padding: const EdgeInsets.all(24),
                        child: Text(_videoError, style: const TextStyle(color: Colors.white70)),
                      )
                    : !_videoInitialized
                        ? const CircularProgressIndicator(color: NexoraTheme.primaryGreen)
                        : Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              AspectRatio(
                                aspectRatio: _videoController!.value.aspectRatio,
                                child: VideoPlayer(_videoController!),
                              ),
                              const SizedBox(height: 16),
                              IconButton.filled(
                                style: IconButton.styleFrom(backgroundColor: NexoraTheme.primaryGreen),
                                icon: Icon(
                                  _videoController!.value.isPlaying
                                      ? Icons.pause_rounded
                                      : Icons.play_arrow_rounded,
                                  color: Colors.white,
                                  size: 32,
                                ),
                                onPressed: () {
                                  setState(() {
                                    _videoController!.value.isPlaying
                                        ? _videoController!.pause()
                                        : _videoController!.play();
                                  });
                                },
                              ),
                            ],
                          )
                : Padding(
                    padding: const EdgeInsets.all(24),
                    child: Card(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.insert_drive_file_rounded, size: 64, color: NexoraTheme.primaryGreen),
                            const SizedBox(height: 14),
                            Text(
                              widget.fileName,
                              textAlign: TextAlign.center,
                              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              '${formatBytes(widget.size)} • Shared by ${widget.uploaderName.isNotEmpty ? widget.uploaderName : "User"}',
                              style: const TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                            ),
                            const SizedBox(height: 20),
                            ElevatedButton.icon(
                              onPressed: _downloading ? null : _downloadFile,
                              icon: const Icon(Icons.download_rounded),
                              label: Text(_downloading ? 'Downloading...' : 'Download & Open'),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
      ),
    );
  }
}
