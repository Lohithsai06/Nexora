const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: ['auth', 'device', 'pairing', 'message', 'file', 'group', 'call', 'admin', 'server', 'radar'],
      required: true,
      index: true,
    },
    action: { type: String, required: true },
    description: { type: String, required: true },
    actorId: { type: String, default: '' },
    actorName: { type: String, default: 'System' },
    deviceId: { type: String, default: '' },
    deviceName: { type: String, default: '' },
    status: { type: String, enum: ['success', 'warning', 'error', 'info'], default: 'info' },
    ipAddress: { type: String, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

activityLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ActivityLog', activityLogSchema);
