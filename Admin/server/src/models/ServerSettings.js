const mongoose = require('mongoose');

const serverSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    serverId: { type: String, default: '' },
    platformName: { type: String, default: 'NEXORA' },
    allowNewDeviceRegistration: { type: Boolean, default: true },
    requirePairingApproval: { type: Boolean, default: false },
    enableFileSharing: { type: Boolean, default: true },
    enableVoiceVideoCalls: { type: Boolean, default: true },
    saveChatHistory: { type: Boolean, default: true },
    radarDiscoveryEnabled: { type: Boolean, default: true },
    maxFileSizeMb: { type: Number, default: 100 },
    pairingExpirationMinutes: { type: Number, default: 5 },
    sessionTimeoutHours: { type: Number, default: 168 },
    allowedOrigins: [{ type: String }],
    adminLocation: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      accuracy: { type: Number, default: null },
      source: { type: String, enum: ['gps', 'manual', 'unavailable'], default: 'unavailable' },
      label: { type: String, default: 'NEXORA Base Station' },
      updatedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ServerSettings', serverSettingsSchema);
