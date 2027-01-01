const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mime = require('mime-types');
const File = require('../models/File');
const Transfer = require('../models/Transfer');
const User = require('../models/User');
const Admin = require('../models/Admin');
const config = require('../config/env');
const { logActivity, createNotification } = require('../services/activity.service');

if (!fs.existsSync(config.uploadDir)) {
  fs.mkdirSync(config.uploadDir, { recursive: true });
}

function sanitizeFilename(name) {
  return path.basename(String(name || 'file')).replace(/[^a-zA-Z0-9._-]/g, '_');
}

function categorizeMime(mimeType = '') {
  if (mimeType.startsWith('image/')) return 'images';
  if (mimeType.startsWith('video/')) return 'videos';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (
    mimeType.includes('pdf') ||
    mimeType.includes('document') ||
    mimeType.includes('msword') ||
    mimeType.includes('spreadsheet') ||
    mimeType.includes('presentation') ||
    mimeType.startsWith('text/')
  ) {
    return 'documents';
  }
  if (mimeType.includes('zip') || mimeType.includes('tar') || mimeType.includes('rar')) {
    return 'archives';
  }
  return 'others';
}

function resolveSafePath(targetPath) {
  const resolved = path.resolve(targetPath);
  const root = path.resolve(config.uploadDir);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

exports.getFiles = async (req, res, next) => {
  try {
    const { category = 'all', search = '' } = req.query;
    const query = { completed: true };

    if (category && category !== 'all') {
      query.category = category;
    }
    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [{ originalName: regex }, { uploaderName: regex }, { receiverName: regex }];
    }

    const [rawFiles, transfers, totalSizeAgg, admin] = await Promise.all([
      File.find(query).sort({ createdAt: -1 }).lean(),
      Transfer.find().sort({ createdAt: -1 }).limit(30).lean(),
      File.aggregate([{ $match: { completed: true } }, { $group: { _id: null, totalSize: { $sum: '$size' } } }]),
      Admin.findOne().select('_id name').lean().catch(() => null),
    ]);

    const adminId = admin?._id?.toString();
    const files = adminId
      ? rawFiles.map((f) => ({
          ...f,
          uploaderName: f.uploaderId === adminId ? admin.name : f.uploaderName,
        }))
      : rawFiles;

    const totalBytes = totalSizeAgg[0]?.totalSize || 0;
    return res.json({
      success: true,
      files,
      transfers,
      stats: {
        totalFiles: files.length,
        totalBytes,
      },
    });
  } catch (err) {
    return next(err);
  }
};

// Standard multipart upload (used by Admin Website & direct clients)
exports.uploadMultipart = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    const fileId = crypto.randomUUID();
    const safeName = sanitizeFilename(req.file.originalname);
    const mimeType = req.file.mimetype || mime.lookup(safeName) || 'application/octet-stream';
    const category = categorizeMime(mimeType);
    const finalPath = resolveSafePath(path.join(config.uploadDir, `${fileId}_${safeName}`));

    await fs.promises.rename(req.file.path, finalPath);

    const uploaderId = req.auth?.userId || req.auth?.id || 'admin';
    let uploaderName = req.auth?.name || '';
    if (!uploaderName) {
      if (req.auth?.type === 'admin') {
        const adm = await Admin.findById(req.auth.id).select('name').lean().catch(() => null);
        uploaderName = adm?.name || 'Admin';
      } else if (/^[a-f\d]{24}$/i.test(uploaderId)) {
        const usr = await User.findById(uploaderId).select('name username').lean().catch(() => null);
        uploaderName = usr?.name || usr?.username || 'Field User';
      } else {
        uploaderName = 'Field User';
      }
    }
    const receiverId = req.body.receiverId || '';
    const receiverName = req.body.receiverName || '';
    const roomId = req.body.roomId || '';

    const fileDoc = await File.create({
      fileId,
      filename: `${fileId}_${safeName}`,
      originalName: safeName,
      mimeType,
      category,
      size: req.file.size,
      storagePath: finalPath,
      uploaderId,
      uploaderName,
      receiverId,
      receiverName,
      roomId,
      completed: true,
    });

    await Transfer.create({
      fileId,
      filename: safeName,
      size: req.file.size,
      bytesTransferred: req.file.size,
      progress: 100,
      direction: 'upload',
      status: 'completed',
      senderId: uploaderId,
      senderName: uploaderName,
      receiverId,
      receiverName,
    });

    await logActivity({
      category: 'file',
      action: 'FILE_UPLOADED',
      description: `${uploaderName} uploaded "${safeName}" (${(req.file.size / 1024).toFixed(1)} KB)`,
      actorId: uploaderId,
      actorName: uploaderName,
      status: 'success',
    });

    await createNotification({
      type: 'file',
      title: 'New File Shared',
      message: `${uploaderName} shared "${safeName}"`,
      metadata: { fileId },
    });

    if (global.io) {
      const filePayload = fileDoc.toObject();
      if (!roomId && !receiverId) {
        global.io.emit('file:new', filePayload);
      } else {
        global.io.to('admin').emit('file:new', filePayload);
        if (roomId) global.io.to(roomId).emit('file:new', filePayload);
        if (receiverId) global.io.to(receiverId).emit('file:new', filePayload);
        if (uploaderId) global.io.to(uploaderId).emit('file:new', filePayload);
      }
    }

    return res.status(201).json({ success: true, file: fileDoc });
  } catch (err) {
    return next(err);
  }
};

// Chunked upload initialization (for future Flutter mobile client compatibility)
exports.initChunkUpload = async (req, res, next) => {
  try {
    const { filename, size, roomId = '', receiverId = '', receiverName = '' } = req.body;
    if (!filename || !size) {
      return res.status(400).json({ success: false, message: 'filename and size are required' });
    }
    if (Number(size) > config.maxFileSizeBytes) {
      return res.status(413).json({ success: false, message: 'File exceeds maximum allowed size' });
    }

    const fileId = crypto.randomUUID();
    const safeName = sanitizeFilename(filename);
    const mimeType = mime.lookup(safeName) || 'application/octet-stream';
    const partPath = resolveSafePath(path.join(config.uploadDir, `${fileId}.part`));
    fs.closeSync(fs.openSync(partPath, 'w'));

    const uploaderId = req.auth?.id || 'mobile';
    const uploaderName = req.auth?.name || 'Mobile User';

    await File.create({
      fileId,
      filename: `${fileId}_${safeName}`,
      originalName: safeName,
      mimeType,
      category: categorizeMime(mimeType),
      size: Number(size),
      storagePath: partPath,
      uploaderId,
      uploaderName,
      receiverId,
      receiverName,
      roomId,
      completed: false,
    });

    await Transfer.create({
      fileId,
      filename: safeName,
      size: Number(size),
      bytesTransferred: 0,
      progress: 0,
      direction: 'upload',
      status: 'in_progress',
      senderId: uploaderId,
      senderName: uploaderName,
      receiverId,
      receiverName,
    });

    return res.status(201).json({ success: true, fileId, chunkSize: 512000 });
  } catch (err) {
    return next(err);
  }
};

exports.uploadChunk = async (req, res, next) => {
  try {
    const { fileId } = req.params;
    const chunk = req.body;
    const fileDoc = await File.findOne({ fileId });
    if (!fileDoc) {
      return res.status(404).json({ success: false, message: 'File session not found' });
    }

    const partPath = resolveSafePath(fileDoc.storagePath);
    await fs.promises.appendFile(partPath, chunk);
    const stats = await fs.promises.stat(partPath);

    if (stats.size > config.maxFileSizeBytes) {
      await fs.promises.unlink(partPath).catch(() => {});
      await File.deleteOne({ fileId });
      return res.status(413).json({ success: false, message: 'File exceeds maximum allowed size' });
    }

    const progress = Math.min(100, Math.round((stats.size / fileDoc.size) * 100));
    await Transfer.updateOne(
      { fileId },
      { $set: { bytesTransferred: stats.size, progress } }
    );

    if (stats.size >= fileDoc.size) {
      const finalPath = resolveSafePath(path.join(config.uploadDir, fileDoc.filename));
      await fs.promises.rename(partPath, finalPath);
      fileDoc.storagePath = finalPath;
      fileDoc.completed = true;
      await fileDoc.save();
      await Transfer.updateOne({ fileId }, { $set: { status: 'completed', progress: 100 } });

      if (global.io) {
        global.io.to('admin').emit('file:new', fileDoc.toObject());
      }
    }

    return res.json({ success: true, receivedSize: stats.size, completed: fileDoc.completed });
  } catch (err) {
    return next(err);
  }
};

exports.downloadFile = async (req, res, next) => {
  try {
    const { fileId } = req.params;
    const forceDownload = req.query.download === 'true';

    const fileDoc = await File.findOne({ fileId });
    if (!fileDoc || !fileDoc.completed) {
      return res.status(404).json({ success: false, message: 'File not found' });
    }

    const safePath = resolveSafePath(fileDoc.storagePath);
    if (!fs.existsSync(safePath)) {
      return res.status(404).json({ success: false, message: 'Stored file missing on disk' });
    }

    const stat = await fs.promises.stat(safePath);
    const disposition = forceDownload ? 'attachment' : 'inline';
    const contentDisposition = `${disposition}; filename="${encodeURIComponent(fileDoc.originalName)}"`;

    if (!forceDownload) {
      // Allow cross-origin iframe PDF/media preview from the Admin Website (localhost:3000 / LAN)
      res.removeHeader('X-Frame-Options');
      res.setHeader('Content-Security-Policy', 'frame-ancestors *');
    }

    await File.updateOne(
      { _id: fileDoc._id },
      { $inc: { downloadCount: 1 }, $set: { lastDownloadedAt: new Date() } }
    );

    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (isNaN(start) || isNaN(end) || start >= stat.size || start > end) {
        return res.status(416).set('Content-Range', `bytes */${stat.size}`).end();
      }
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': fileDoc.mimeType,
        'Content-Disposition': contentDisposition,
      });
      return fs.createReadStream(safePath, { start, end }).pipe(res);
    }

    res.writeHead(200, {
      'Content-Type': fileDoc.mimeType,
      'Content-Length': stat.size,
      'Content-Disposition': contentDisposition,
      'Accept-Ranges': 'bytes',
    });
    return fs.createReadStream(safePath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

exports.deleteFile = async (req, res, next) => {
  try {
    const fileDoc = await File.findOneAndDelete({ fileId: req.params.fileId });
    if (!fileDoc) {
      return res.status(404).json({ success: false, message: 'File not found' });
    }

    try {
      const safePath = resolveSafePath(fileDoc.storagePath);
      if (fs.existsSync(safePath)) {
        await fs.promises.unlink(safePath);
      }
    } catch (e) {
      console.warn('File unlink warning:', e.message);
    }

    await logActivity({
      category: 'file',
      action: 'FILE_DELETED',
      description: `Deleted file "${fileDoc.originalName}"`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      status: 'warning',
    });

    if (global.io) {
      const delPayload = { fileId: fileDoc.fileId, roomId: fileDoc.roomId || '' };
      if (!fileDoc.roomId && !fileDoc.receiverId) {
        global.io.emit('file:deleted', delPayload);
      } else {
        global.io.to('admin').emit('file:deleted', delPayload);
        if (fileDoc.roomId) global.io.to(fileDoc.roomId).emit('file:deleted', delPayload);
      }
    }

    return res.json({ success: true, message: 'File deleted' });
  } catch (err) {
    return next(err);
  }
};
