const mongoose = require('mongoose');

const emergencySchema = new mongoose.Schema(
  {
    emergencyId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    userName: { type: String, default: 'Field Operator' },
    deviceId: { type: String, default: '' },
    operationId: { type: String, default: '', index: true },
    operationName: { type: String, default: '' },
    teamId: { type: String, default: '' },
    teamName: { type: String, default: '' },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    accuracy: { type: Number, default: null },
    locationCapturedAt: { type: Date, default: null },
    batteryLevel: { type: Number, default: null },
    lastCommunicationAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, index: true },
    deliveredAt: { type: Date, default: Date.now },
    status: {
      type: String,
      enum: ['delivered', 'acknowledged', 'response_assigned', 'resolved', 'cancelled'],
      default: 'delivered',
      index: true,
    },
    acknowledgedBy: { type: String, default: '' },
    acknowledgedByName: { type: String, default: '' },
    acknowledgedAt: { type: Date, default: null },
    assignedResponderId: { type: String, default: '' },
    assignedResponderName: { type: String, default: '' },
    assignedAt: { type: Date, default: null },
    resolvedBy: { type: String, default: '' },
    resolvedByName: { type: String, default: '' },
    resolvedAt: { type: Date, default: null },
    cancelledBy: { type: String, default: '' },
    cancelledAt: { type: Date, default: null },
    notes: { type: String, default: '' },
    auditTrail: [
      {
        action: String,
        actorId: String,
        actorName: String,
        note: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model('Emergency', emergencySchema);
