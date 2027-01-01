const mongoose = require('mongoose');

const deviceSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    platform: { type: String, default: 'Android', trim: true },
    osVersion: { type: String, default: '' },
    appVersion: { type: String, default: '' },
    ipAddress: { type: String, default: '' },
    macAddress: { type: String, default: '' },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    ownerName: { type: String, default: 'Unassigned' },
    status: { type: String, enum: ['online', 'offline', 'revoked'], default: 'offline' },
    isPaired: { type: Boolean, default: true },
    isRevoked: { type: Boolean, default: false },
    socketId: { type: String, default: null },
    lastActive: { type: Date, default: Date.now },
    pairedAt: { type: Date, default: Date.now },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

deviceSchema.index({ status: 1, lastActive: -1 });
deviceSchema.index({ userId: 1 });

module.exports = mongoose.model('Device', deviceSchema);
