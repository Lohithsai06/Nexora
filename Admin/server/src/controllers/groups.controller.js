const { v4: uuidv4 } = require('uuid');
const Group = require('../models/Group');
const Conversation = require('../models/Conversation');
const User = require('../models/User');
const { logActivity } = require('../services/activity.service');

exports.getGroups = async (req, res, next) => {
  try {
    const { search = '' } = req.query;
    const query = {};
    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [{ name: regex }, { description: regex }];
    }

    const groups = await Group.find(query).sort({ createdAt: -1 }).lean();
    return res.json({ success: true, groups, total: groups.length });
  } catch (err) {
    return next(err);
  }
};

exports.getGroupById = async (req, res, next) => {
  try {
    const group = await Group.findById(req.params.id).lean();
    if (!group) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }
    return res.json({ success: true, group });
  } catch (err) {
    return next(err);
  }
};

exports.createGroup = async (req, res, next) => {
  try {
    const { name, description = '', memberIds = [], permissions = {} } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Group name is required' });
    }

    const roomId = `group_${uuidv4().slice(0, 8)}`;
    const members = [];

    if (Array.isArray(memberIds) && memberIds.length > 0) {
      const users = await User.find({ _id: { $in: memberIds } }).select('name username').lean();
      for (const u of users) {
        members.push({
          userId: u._id.toString(),
          name: u.name || u.username,
          role: 'member',
        });
      }
    }

    const group = await Group.create({
      name: name.trim(),
      description: description.trim(),
      roomId,
      createdBy: req.auth?.id || 'admin',
      members,
      permissions: {
        allowFileSharing: permissions.allowFileSharing ?? true,
        allowCalls: permissions.allowCalls ?? true,
        onlyAdminsCanPost: permissions.onlyAdminsCanPost ?? false,
      },
    });

    await Conversation.create({
      roomId,
      type: 'group',
      title: group.name,
      participants: members.map((m) => m.userId),
      groupId: group._id,
      lastMessage: {
        content: `Group "${group.name}" created`,
        type: 'system',
        senderId: 'system',
        senderName: 'System',
        timestamp: new Date(),
      },
    });

    await logActivity({
      category: 'group',
      action: 'GROUP_CREATED',
      description: `Created group "${group.name}" with ${members.length} members`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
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

exports.updateGroup = async (req, res, next) => {
  try {
    const { name, description, permissions } = req.body;
    const group = await Group.findById(req.params.id);
    if (!group) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }

    if (name && name.trim()) group.name = name.trim();
    if (description !== undefined) group.description = String(description).trim();
    if (permissions) {
      group.permissions = { ...group.permissions.toObject(), ...permissions };
    }
    await group.save();

    await Conversation.updateOne({ roomId: group.roomId }, { $set: { title: group.name } });

    await logActivity({
      category: 'group',
      action: 'GROUP_UPDATED',
      description: `Updated group "${group.name}"`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      status: 'info',
    });

    return res.json({ success: true, group });
  } catch (err) {
    return next(err);
  }
};

exports.addMember = async (req, res, next) => {
  try {
    const { userId, role = 'member' } = req.body;
    const group = await Group.findById(req.params.id);
    if (!group) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }

    const user = await User.findById(userId).select('name username').lean();
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const exists = group.members.some((m) => m.userId === user._id.toString());
    if (!exists) {
      group.members.push({
        userId: user._id.toString(),
        name: user.name || user.username,
        role: ['owner', 'admin', 'member'].includes(role) ? role : 'member',
      });
      await group.save();
      await Conversation.updateOne(
        { roomId: group.roomId },
        { $addToSet: { participants: user._id.toString() } }
      );
    }

    return res.json({ success: true, group });
  } catch (err) {
    return next(err);
  }
};

exports.removeMember = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const group = await Group.findById(req.params.id);
    if (!group) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }

    group.members = group.members.filter((m) => m.userId !== userId);
    await group.save();
    await Conversation.updateOne({ roomId: group.roomId }, { $pull: { participants: userId } });

    return res.json({ success: true, group });
  } catch (err) {
    return next(err);
  }
};

exports.deleteGroup = async (req, res, next) => {
  try {
    const group = await Group.findByIdAndDelete(req.params.id);
    if (!group) {
      return res.status(404).json({ success: false, message: 'Group not found' });
    }

    await Conversation.deleteOne({ roomId: group.roomId });

    await logActivity({
      category: 'group',
      action: 'GROUP_DELETED',
      description: `Deleted group "${group.name}"`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      status: 'warning',
    });

    return res.json({ success: true, message: 'Group deleted' });
  } catch (err) {
    return next(err);
  }
};
