const mongoose = require('mongoose');

const callSchema = new mongoose.Schema(
  {
    callId: { type: String, required: true, unique: true, index: true },
    callerId: { type: String, required: true, index: true },
    callerName: { type: String, default: 'Unknown' },
    receiverId: { type: String, required: true, index: true },
    receiverName: { type: String, default: 'Unknown' },
    roomId: { type: String, default: '' },
    type: { type: String, enum: ['voice', 'video', 'screen'], default: 'voice' },
    status: {
      type: String,
      enum: ['ringing', 'connecting', 'active', 'completed', 'missed', 'rejected', 'ended', 'failed'],
      default: 'ringing',
    },
    supervisorJoined: { type: Boolean, default: false },
    supervisorSessionId: { type: String, default: '' },
    supervisorId: { type: String, default: '' },
    supervisorName: { type: String, default: '' },
    supervisorJoinedAt: { type: Date, default: null },
    supervisorLeftAt: { type: Date, default: null },
    acceptedAt: { type: Date, default: null },
    connectedAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    lastHeartbeatAt: { type: Date, default: Date.now, index: true },
    endReason: { type: String, default: '' },
    duration: { type: Number, default: 0 }, // seconds
  },
  { timestamps: true }
);

callSchema.index({ type: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Call', callSchema);
