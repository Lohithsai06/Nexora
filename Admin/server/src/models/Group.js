const mongoose = require('mongoose');

const groupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    roomId: { type: String, required: true, unique: true, index: true },
    createdBy: { type: String, default: 'admin' },
    members: [
      {
        userId: { type: String, required: true },
        name: { type: String, default: '' },
        role: { type: String, enum: ['owner', 'admin', 'member'], default: 'member' },
        joinedAt: { type: Date, default: Date.now },
      },
    ],
    permissions: {
      allowFileSharing: { type: Boolean, default: true },
      allowCalls: { type: Boolean, default: true },
      onlyAdminsCanPost: { type: Boolean, default: false },
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Group', groupSchema);
