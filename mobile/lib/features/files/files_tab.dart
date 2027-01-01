import 'dart:async';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';
import 'package:provider/provider.dart';
import '../../app/theme.dart';
import '../../core/utils/formatters.dart';
import '../../models/models.dart';
import '../../providers/app_provider.dart';
import 'file_preview_screen.dart';

class FilesTab extends StatefulWidget {
  const FilesTab({super.key});

  @override
  State<FilesTab> createState() => _FilesTabState();
}

class _FilesTabState extends State<FilesTab> {
  List<FileModel> _files = [];
  String _category = 'all';
  String _search = '';
  bool _loading = true;
  bool _uploading = false;
  StreamSubscription? _fileSub;
  StreamSubscription? _fileDelSub;
  StreamSubscription? _adminProfSub;

  @override
  void initState() {
    super.initState();
    _load();
    final socket = context.read<AppProvider>().socket;
    _fileSub = socket.fileStream.listen((_) => _load());
    _fileDelSub = socket.fileDeletedStream.listen((_) => _load());
    _adminProfSub = socket.adminProfileUpdatedStream.listen((_) => _load());
  }

  @override
  void dispose() {
    _fileSub?.cancel();
    _fileDelSub?.cancel();
    _adminProfSub?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final list = await context.read<AppProvider>().api.getFiles(
            category: _category,
            search: _search,
          );
      if (mounted) {
        setState(() {
          _files = list;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _upload() async {
    final res = await FilePicker.pickFiles();
    if (res.isEmpty || res.first.path == null || !mounted) return;
    setState(() => _uploading = true);
    try {
      await context.read<AppProvider>().api.uploadFile(File(res.first.path!));
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Upload failed: $e')));
      }
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _download(FileModel f) async {
    try {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Downloading ${f.originalName}...')));
      final saved = await context.read<AppProvider>().api.downloadFile(f.fileId, f.originalName);
      await OpenFilex.open(saved.path);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Download failed: $e')));
      }
    }
  }

  Color _badgeColor(String cat) {
    if (cat == 'documents') return const Color(0xFFDC2626);
    if (cat == 'images') return const Color(0xFF7C3AED);
    if (cat == 'videos') return const Color(0xFF2563EB);
    return const Color(0xFFD97706);
  }

  Widget _buildThumbnail(FileModel f, AppProvider provider) {
    if (f.category == 'images') {
      final url = provider.api.getFilePreviewUrl(f.fileId, provider.authToken);
      return ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: Image.network(
          url,
          width: 46,
          height: 46,
          fit: BoxFit.cover,
          errorBuilder: (_, _, _) => _extBadge(f),
        ),
      );
    }
    if (f.category == 'videos') {
      return Container(
        width: 46,
        height: 46,
        decoration: BoxDecoration(
          color: const Color(0xFFDBEAFE),
          borderRadius: BorderRadius.circular(10),
        ),
        child: const Icon(Icons.play_circle_fill_rounded, color: Color(0xFF2563EB), size: 28),
      );
    }
    return _extBadge(f);
  }

  Widget _extBadge(FileModel f) {
    final ext = f.originalName.contains('.')
        ? f.originalName.split('.').last.toUpperCase()
        : 'FILE';
    return Container(
      width: 46,
      height: 46,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: _badgeColor(f.category).withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Text(
        ext.length > 4 ? ext.substring(0, 4) : ext,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w800,
          color: _badgeColor(f.category),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    const cats = [
      ('all', 'All'),
      ('documents', 'Docs'),
      ('images', 'Images'),
      ('videos', 'Videos'),
    ];

    return Scaffold(
      floatingActionButton: FloatingActionButton(
        heroTag: 'upload_file_fab',
        backgroundColor: NexoraTheme.primaryGreen,
        foregroundColor: Colors.white,
        onPressed: _uploading ? null : _upload,
        child: _uploading
            ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
            : const Icon(Icons.upload_rounded),
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              onChanged: (v) {
                _search = v;
                _load();
              },
              decoration: const InputDecoration(
                hintText: 'Search files...',
                prefixIcon: Icon(Icons.search_rounded),
                isDense: true,
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Row(
              children: [
                for (final c in cats) ...[
                  ChoiceChip(
                    label: Text(c.$2),
                    selected: _category == c.$1,
                    selectedColor: NexoraTheme.primaryGreen,
                    labelStyle: TextStyle(
                      color: _category == c.$1 ? Colors.white : NexoraTheme.textPrimary,
                      fontWeight: FontWeight.w600,
                      fontSize: 12,
                    ),
                    onSelected: (_) {
                      setState(() => _category = c.$1);
                      _load();
                    },
                  ),
                  const SizedBox(width: 8),
                ],
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator(color: NexoraTheme.primaryGreen))
                : _files.isEmpty
                    ? const Center(
                        child: Text(
                          'No files shared yet.',
                          style: TextStyle(color: NexoraTheme.textSecondary),
                        ),
                      )
                    : RefreshIndicator(
                        color: NexoraTheme.primaryGreen,
                        onRefresh: _load,
                        child: ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _files.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 8),
                          itemBuilder: (_, i) {
                            final f = _files[i];
                            return Card(
                              child: ListTile(
                                leading: _buildThumbnail(f, provider),
                                title: Text(
                                  f.originalName,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                                ),
                                subtitle: Text(
                                  '${formatBytes(f.size)} • By ${f.uploaderName} • ${formatRelative(f.createdAt)}',
                                  style: const TextStyle(fontSize: 12, color: NexoraTheme.textSecondary),
                                ),
                                trailing: IconButton(
                                  icon: const Icon(Icons.download_rounded, color: NexoraTheme.primaryGreen),
                                  onPressed: () => _download(f),
                                ),
                                onTap: () {
                                  Navigator.of(context).push(
                                    MaterialPageRoute(
                                      builder: (_) => FilePreviewScreen(
                                        fileId: f.fileId,
                                        fileName: f.originalName,
                                        mimeType: f.mimeType,
                                        category: f.category,
                                        size: f.size,
                                        uploaderName: f.uploaderName,
                                      ),
                                    ),
                                  );
                                },
                              ),
                            );
                          },
                        ),
                      ),
          ),
        ],
      ),
    );
  }
}
