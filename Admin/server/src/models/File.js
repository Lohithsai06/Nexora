const mongoose = require('mongoose');

const fileSchema = new mongoose.Schema(
  {
    fileId: { type: String, required: true, unique: true, index: true },
    filename: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, default: 'application/octet-stream' },
    category: {
      type: String,
      enum: ['documents', 'images', 'videos', 'audio', 'archives', 'others'],
      default: 'others',
    },
    size: { type: Number, required: true },
    storagePath: { type: String, required: true },
    uploaderId: { type: String, required: true },
    uploaderName: { type: String, default: 'Admin' },
    receiverId: { type: String, default: '' },
    receiverName: { type: String, default: '' },
    roomId: { type: String, default: '' },
    completed: { type: Boolean, default: true },
    downloadCount: { type: Number, default: 0 },
    lastDownloadedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

fileSchema.index({ category: 1, createdAt: -1 });

module.exports = mongoose.model('File', fileSchema);
