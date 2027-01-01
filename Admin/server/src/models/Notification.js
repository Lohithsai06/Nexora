const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['message', 'pairing', 'device', 'file', 'group', 'call', 'system', 'emergency', 'operation', 'checkin'],
      default: 'system',
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    recipientId: { type: String, default: 'admin', index: true },
    isRead: { type: Boolean, default: false, index: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

notificationSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
