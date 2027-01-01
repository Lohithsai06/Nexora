const mongoose = require('mongoose');

const checkInSchema = new mongoose.Schema(
  {
    checkInId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    userName: { type: String, default: '' },
    deviceId: { type: String, default: '' },
    operationId: { type: String, default: '', index: true },
    operationName: { type: String, default: '' },
    teamId: { type: String, default: '' },
    type: {
      type: String,
      enum: ['safe', 'need_assistance', 'returning_to_base', 'at_checkpoint'],
      default: 'safe',
    },
    note: { type: String, default: '' },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    accuracy: { type: Number, default: null },
    clientTimestamp: { type: Date, default: null },
    acknowledgedAt: { type: Date, default: null },
    acknowledgedBy: { type: String, default: '' },
    acknowledgedByName: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CheckIn', checkInSchema);
