const mongoose = require('mongoose');

const latestLocationSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    deviceId: { type: String, default: '' },
    operationId: { type: String, default: '', index: true },
    teamId: { type: String, default: '' },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    accuracy: { type: Number, default: null },
    altitude: { type: Number, default: null },
    speed: { type: Number, default: null },
    heading: { type: Number, default: null },
    batteryLevel: { type: Number, default: null },
    capturedAt: { type: Date, default: null },
    receivedAt: { type: Date, default: null },
    lastCommunicationAt: { type: Date, default: Date.now, index: true },
    connectionState: {
      type: String,
      enum: ['connected', 'communication_lost'],
      default: 'connected',
    },
    locationStatus: {
      type: String,
      enum: ['live', 'last_known', 'unavailable'],
      default: 'unavailable',
    },
    lastCheckInAt: { type: Date, default: null },
    lastCheckInType: { type: String, default: '' },
    checkInOverdue: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('LatestLocation', latestLocationSchema);
