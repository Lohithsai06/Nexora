const mongoose = require('mongoose');

const transferSchema = new mongoose.Schema(
  {
    fileId: { type: String, required: true, index: true },
    filename: { type: String, required: true },
    size: { type: Number, required: true },
    bytesTransferred: { type: Number, default: 0 },
    progress: { type: Number, default: 0 },
    direction: { type: String, enum: ['upload', 'download'], default: 'upload' },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'completed', 'failed', 'cancelled'],
      default: 'pending',
    },
    senderId: { type: String, default: '' },
    senderName: { type: String, default: '' },
    receiverId: { type: String, default: '' },
    receiverName: { type: String, default: '' },
    errorMessage: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Transfer', transferSchema);
