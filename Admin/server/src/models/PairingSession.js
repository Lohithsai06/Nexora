const mongoose = require('mongoose');

const pairingSessionSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, index: true },
    qrToken: { type: String, required: true, unique: true },
    serverUrl: { type: String, required: true },
    status: {
      type: String,
      enum: ['active', 'pending_approval', 'approved', 'rejected', 'expired', 'used'],
      default: 'active',
    },
    expiresAt: { type: Date, required: true, index: true },
    requestedDevice: {
      deviceId: { type: String, default: '' },
      name: { type: String, default: '' },
      platform: { type: String, default: '' },
      ipAddress: { type: String, default: '' },
      userName: { type: String, default: '' },
    },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    pairedDeviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', default: null },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('PairingSession', pairingSessionSchema);
