const mongoose = require('mongoose');

const locationRecordSchema = new mongoose.Schema(
  {
    locationId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    deviceId: { type: String, default: '' },
    operationId: { type: String, default: '', index: true },
    teamId: { type: String, default: '' },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    accuracy: { type: Number, default: null },
    altitude: { type: Number, default: null },
    speed: { type: Number, default: null },
    heading: { type: Number, default: null },
    batteryLevel: { type: Number, default: null },
    capturedAt: { type: Date, required: true, index: true },
    receivedAt: { type: Date, default: Date.now },
    source: {
      type: String,
      enum: ['live', 'offline_sync', 'sos', 'checkin'],
      default: 'live',
    },
    syncStatus: { type: String, default: 'synced' },
  },
  { timestamps: true }
);

locationRecordSchema.index({ userId: 1, operationId: 1, capturedAt: -1 });
locationRecordSchema.index({ operationId: 1, capturedAt: -1 });

module.exports = mongoose.model('LocationRecord', locationRecordSchema);
