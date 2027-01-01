const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true, unique: true, index: true },
    type: { type: String, enum: ['direct', 'group'], default: 'direct' },
    title: { type: String, default: '' },
    participants: [{ type: String }], // user IDs or deviceIds
    groupId: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null },
    lastMessage: {
      content: { type: String, default: '' },
      type: { type: String, default: 'text' },
      senderId: { type: String, default: '' },
      senderName: { type: String, default: '' },
      timestamp: { type: Date, default: Date.now },
    },
    unreadCounts: { type: Map, of: Number, default: {} },
  },
  { timestamps: true }
);

conversationSchema.index({ updatedAt: -1 });

module.exports = mongoose.model('Conversation', conversationSchema);
