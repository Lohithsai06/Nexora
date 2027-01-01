const mongoose = require('mongoose');

const broadcastSchema = new mongoose.Schema(
  {
    broadcastId: { type: String, required: true, unique: true, index: true },
    senderId: { type: String, required: true },
    senderName: { type: String, required: true },
    content: { type: String, default: '' },
    fileId: { type: String, default: '' },
    fileName: { type: String, default: '' },
    fileSize: { type: Number, default: 0 },
    recipientType: {
      type: String,
      enum: ['all', 'online', 'selected'],
      default: 'all',
    },
    recipientIds: [{ type: String }],
    recipientNames: [{ type: String }],
    deliveredTo: [{ type: String }],
  },
  { timestamps: true }
);

broadcastSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Broadcast', broadcastSchema);
