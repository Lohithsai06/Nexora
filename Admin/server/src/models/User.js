const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true, default: '' },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'moderator', 'admin'], default: 'user' },
    status: { type: String, enum: ['online', 'offline'], default: 'offline' },
    isActive: { type: Boolean, default: true },
    avatar: { type: String, default: '' },
    deviceIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Device' }],
    lastSeen: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

userSchema.index({ status: 1, lastSeen: -1 });

module.exports = mongoose.model('User', userSchema);
