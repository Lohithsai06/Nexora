const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true, index: true },
    senderId: { type: String, required: true, index: true },
    receiverId: { type: String, default: '', index: true },
    groupId: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null },
    senderName: { type: String, default: '' },
    receiverName: { type: String, default: '' },
    type: {
      type: String,
      enum: ['text', 'image', 'file', 'video', 'audio', 'system', 'call_event'],
      default: 'text',
    },
    content: { type: String, default: '' },
    fileId: { type: String, default: '' },
    fileName: { type: String, default: '' },
    fileSize: { type: Number, default: 0 },
    fileUrl: { type: String, default: '' },
    clientId: { type: String, default: '' },
    isAdminMessage: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['sent', 'delivered', 'read'],
      default: 'sent',
    },
    delivered: { type: Boolean, default: false },
    deliveredAt: { type: Date, default: null },
    read: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    readBy: [{ type: String }],
    callId: { type: String, default: '', index: true },
    callType: { type: String, default: '' },
    callStatus: { type: String, default: '' },
    callDuration: { type: Number, default: 0 },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

messageSchema.index({ roomId: 1, timestamp: 1 });
messageSchema.index({ senderId: 1, receiverId: 1, timestamp: 1 });

module.exports = mongoose.model('Message', messageSchema);
