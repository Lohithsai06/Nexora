const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Admin = require('../models/Admin');
const User = require('../models/User');
const Device = require('../models/Device');
const Broadcast = require('../models/Broadcast');
const Message = require('../models/Message');
const config = require('../config/env');
const { logActivity } = require('../services/activity.service');

function signToken(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

exports.adminLogin = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required' });
    }

    const admin = await Admin.findOne({ email: email.toLowerCase().trim() });
    if (!admin || !admin.isActive) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const valid = await bcrypt.compare(password, admin.passwordHash);
    if (!valid) {
      await logActivity({
        category: 'auth',
        action: 'ADMIN_LOGIN_FAILED',
        description: `Failed admin login attempt for ${email}`,
        ipAddress: req.ip,
        status: 'warning',
      });
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    admin.lastLoginAt = new Date();
    await admin.save();

    const token = signToken({
      id: admin._id.toString(),
      email: admin.email,
      name: admin.name,
      role: admin.role,
      type: 'admin',
    });

    await logActivity({
      category: 'auth',
      action: 'ADMIN_LOGIN',
      description: `Administrator ${admin.name} logged in`,
      actorId: admin._id.toString(),
      actorName: admin.name,
      ipAddress: req.ip,
      status: 'success',
    });

    return res.json({
      success: true,
      token,
      admin: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        lastLoginAt: admin.lastLoginAt,
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.getAdminMe = async (req, res, next) => {
  try {
    const admin = await Admin.findById(req.auth.id).select('-passwordHash').lean();
    if (!admin) {
      return res.status(404).json({ success: false, message: 'Administrator not found' });
    }
    return res.json({ success: true, admin: { ...admin, id: admin._id } });
  } catch (err) {
    return next(err);
  }
};

exports.updateAdminProfile = async (req, res, next) => {
  try {
    const { name } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Display name is required' });
    }
    const existing = await Admin.findById(req.auth.id).select('name').lean();
    const oldName = existing?.name || '';
    const newName = String(name).trim();

    const admin = await Admin.findByIdAndUpdate(
      req.auth.id,
      { $set: { name: newName } },
      { new: true }
    )
      .select('-passwordHash')
      .lean();

    if (!admin) {
      return res.status(404).json({ success: false, message: 'Administrator not found' });
    }

    const adminIdStr = admin._id.toString();
    const Call = require('../models/Call');
    const File = require('../models/File');
    const Conversation = require('../models/Conversation');

    await Promise.all([
      Broadcast.updateMany({ senderId: adminIdStr }, { $set: { senderName: newName } }),
      Message.updateMany(
        { $or: [{ senderId: adminIdStr }, { isAdminMessage: true }] },
        { $set: { senderName: newName } }
      ),
      Call.updateMany({ callerId: adminIdStr }, { $set: { callerName: newName } }),
      Call.updateMany({ receiverId: adminIdStr }, { $set: { receiverName: newName } }),
      Call.updateMany({ supervisorId: adminIdStr }, { $set: { supervisorName: newName } }),
      File.updateMany({ uploaderId: adminIdStr }, { $set: { uploaderName: newName } }),
      Conversation.updateMany(
        { 'lastMessage.senderId': adminIdStr },
        { $set: { 'lastMessage.senderName': newName } }
      ),
      oldName
        ? Device.updateMany({ ownerName: oldName }, { $set: { ownerName: newName } })
        : Promise.resolve(),
    ]);

    if (global.io) {
      for (const [, s] of global.io.sockets.sockets) {
        if (s.auth?.type === 'admin' && s.auth?.id === adminIdStr) {
          s.auth.name = newName;
        }
      }
      global.io.emit('admin:profile-updated', { id: adminIdStr, name: newName, email: admin.email });
    }

    await logActivity({
      category: 'admin',
      action: 'ADMIN_PROFILE_UPDATED',
      description: `Administrator updated display name to "${admin.name}"`,
      actorId: req.auth.id,
      actorName: admin.name,
      ipAddress: req.ip,
      status: 'info',
    });

    return res.json({ success: true, admin: { ...admin, id: admin._id } });
  } catch (err) {
    return next(err);
  }
};

exports.adminLogout = async (req, res, next) => {
  try {
    await logActivity({
      category: 'auth',
      action: 'ADMIN_LOGOUT',
      description: `Administrator ${req.auth.name || req.auth.email} logged out`,
      actorId: req.auth.id,
      actorName: req.auth.name || req.auth.email,
      ipAddress: req.ip,
      status: 'info',
    });
    return res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    return next(err);
  }
};

// Public user registration for future mobile clients (strictly 'user' role)
exports.registerUser = async (req, res, next) => {
  try {
    const { username, name, email, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Username and password are required' });
    }

    const normalizedUsername = username.toLowerCase().trim();
    const existing = await User.findOne({ username: normalizedUsername });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Username already taken' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      username: normalizedUsername,
      name: name?.trim() || normalizedUsername,
      email: email?.toLowerCase().trim() || '',
      passwordHash,
      role: 'user',
      status: 'online',
      lastSeen: new Date(),
    });

    const token = signToken({
      id: user._id.toString(),
      username: user.username,
      name: user.name,
      role: 'user',
      type: 'user',
    });

    await logActivity({
      category: 'auth',
      action: 'USER_REGISTERED',
      description: `New user "${user.name}" (@${user.username}) registered`,
      actorId: user._id.toString(),
      actorName: user.name,
      ipAddress: req.ip,
      status: 'success',
    });

    return res.status(201).json({
      success: true,
      token,
      user: {
        id: user._id,
        username: user.username,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    return next(err);
  }
};

// User login for mobile clients
exports.loginUser = async (req, res, next) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Username and password are required' });
    }

    const normalized = username.toLowerCase().trim();
    const user = await User.findOne({
      $or: [{ username: normalized }, { email: normalized }],
    });

    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: 'Invalid credentials or account disabled' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    user.status = 'online';
    user.lastSeen = new Date();
    await user.save();

    const token = signToken({
      id: user._id.toString(),
      username: user.username,
      name: user.name,
      role: user.role,
      type: 'user',
    });

    return res.json({
      success: true,
      token,
      user: {
        id: user._id,
        username: user.username,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    return next(err);
  }
};
