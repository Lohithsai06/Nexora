const { v4: uuidv4 } = require('uuid');
const User = require('../models/User');
const Admin = require('../models/Admin');
const Device = require('../models/Device');
const Message = require('../models/Message');
const File = require('../models/File');
const Group = require('../models/Group');
const Conversation = require('../models/Conversation');
const config = require('../config/env');
const { getDbStatus } = require('../config/db');
const { getLocalIpv4 } = require('../utils/network');
const radarService = require('../services/radar.service');
const { logActivity } = require('../services/activity.service');

exports.getOverview = async (req, res, next) => {
  try {
    const [totalUsers, onlineUsers, totalMessages, totalFiles, onlineDevices, totalDevices] =
      await Promise.all([
        User.countDocuments({ isActive: true }),
        User.countDocuments({ isActive: true, status: 'online' }),
        Message.countDocuments(),
        File.countDocuments({ completed: true }),
        Device.countDocuments({ status: 'online', isRevoked: false }),
        Device.countDocuments({ isRevoked: false }),
      ]);

    const db = getDbStatus();
    const ip = getLocalIpv4();

    return res.json({
      success: true,
      kpis: {
        totalUsers,
        onlineUsers,
        totalMessages,
        filesShared: totalFiles,
        activeDevices: onlineDevices,
        totalDevices,
      },
      serverStatus: {
        server: 'Running',
        databaseConnected: db.connected,
        ip,
        port: config.port,
        uptimeSeconds: Math.floor(process.uptime()),
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.getAdminInfo = async (req, res, next) => {
  try {
    const admin = await Admin.findOne({ isActive: true })
      .select('_id name email role')
      .sort({ createdAt: 1 })
      .lean();
    if (!admin) {
      return res.status(404).json({ success: false, message: 'No active administrator found' });
    }
    return res.json({
      success: true,
      admin: {
        id: admin._id.toString(),
        name: admin.name,
        email: admin.email,
        role: admin.role,
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.getUsers = async (req, res, next) => {
  try {
    const { search = '' } = req.query;
    const query = { isActive: true };
    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [{ name: regex }, { username: regex }];
    }

    const users = await User.find(query)
      .select('_id username name status lastSeen avatar')
      .sort({ status: -1, lastSeen: -1 })
      .lean();

    return res.json({ success: true, users });
  } catch (err) {
    return next(err);
  }
};

exports.getDevices = async (req, res, next) => {
  try {
    const { search = '', status = 'all' } = req.query;
    const query = { isRevoked: false, isPaired: true };
    if (status && status !== 'all') {
      query.status = status;
    }
    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [{ name: regex }, { ownerName: regex }, { platform: regex }, { ipAddress: regex }];
    }

    const devices = await Device.find(query)
      .select('_id deviceId name platform ipAddress ownerName userId status lastActive pairedAt')
      .sort({ status: -1, lastActive: -1 })
      .lean();

    return res.json({ success: true, devices });
  } catch (err) {
    return next(err);
  }
};

exports.getRadar = (req, res) => {
  return res.json({
    success: true,
    devices: radarService.getDiscoveredDevices(),
  });
};

exports.getGroups = async (req, res, next) => {
  try {
    const groups = await Group.find({ isActive: true }).sort({ createdAt: -1 }).lean();
    return res.json({ success: true, groups });
  } catch (err) {
    return next(err);
  }
};

exports.createGroup = async (req, res, next) => {
  try {
    const { name, description = '', memberIds = [] } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Group name is required' });
    }

    const roomId = `group_${uuidv4().slice(0, 8)}`;
    const creatorId = req.auth?.id || req.auth?.deviceId || 'mobile';
    const creatorName = req.auth?.name || 'Mobile User';

    const members = [{ userId: creatorId, name: creatorName, role: 'owner' }];

    if (Array.isArray(memberIds) && memberIds.length > 0) {
      const users = await User.find({ _id: { $in: memberIds } }).select('name username').lean();
      for (const u of users) {
        const uid = u._id.toString();
        if (uid !== creatorId) {
          members.push({ userId: uid, name: u.name || u.username, role: 'member' });
        }
      }
    }

    const group = await Group.create({
      name: name.trim(),
      description: description.trim(),
      roomId,
      createdBy: creatorId,
      members,
    });

    await Conversation.create({
      roomId,
      type: 'group',
      title: group.name,
      participants: members.map((m) => m.userId),
      groupId: group._id,
      lastMessage: {
        content: `Group "${group.name}" created by ${creatorName}`,
        type: 'system',
        senderId: 'system',
        senderName: 'System',
        timestamp: new Date(),
      },
    });

    await logActivity({
      category: 'group',
      action: 'GROUP_CREATED',
      description: `${creatorName} created group "${group.name}"`,
      actorId: creatorId,
      actorName: creatorName,
      status: 'success',
    });

    if (global.io) {
      global.io.to('admin').emit('group:created', group.toObject());
    }

    return res.status(201).json({ success: true, group });
  } catch (err) {
    return next(err);
  }
};

exports.linkDeviceToUser = async (req, res, next) => {
  try {
    const { deviceId } = req.body;
    const userId = req.auth?.id;
    if (!deviceId || !userId) {
      return res.status(400).json({ success: false, message: 'deviceId and authenticated user required' });
    }

    const user = await User.findById(userId).select('name username').lean();
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const device = await Device.findOneAndUpdate(
      { deviceId, isRevoked: false },
      { $set: { userId: user._id, ownerName: user.name || user.username, lastActive: new Date() } },
      { new: true }
    ).lean();

    if (!device) {
      return res.status(404).json({ success: false, message: 'Device not found or revoked' });
    }

    await User.findByIdAndUpdate(user._id, { $addToSet: { deviceIds: device._id } });

    return res.json({ success: true, device });
  } catch (err) {
    return next(err);
  }
};
