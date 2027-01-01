const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Broadcast = require('../models/Broadcast');
const Call = require('../models/Call');
const File = require('../models/File');
const User = require('../models/User');
const Admin = require('../models/Admin');
const Device = require('../models/Device');
const { logActivity, createNotification } = require('../services/activity.service');

async function resolveActorMap(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map();
  if (unique.length === 0) return map;

  const objectIds = unique.filter((id) => /^[a-f\d]{24}$/i.test(id));
  const [users, admins, devices] = await Promise.all([
    objectIds.length
      ? User.find({ _id: { $in: objectIds } }).select('_id name username status lastSeen').lean()
      : [],
    objectIds.length
      ? Admin.find({ _id: { $in: objectIds } }).select('_id name email').lean()
      : [],
    Device.find({ deviceId: { $in: unique } }).select('deviceId name ownerName userId status lastActive').lean(),
  ]);

  for (const u of users) {
    map.set(u._id.toString(), {
      id: u._id.toString(),
      name: u.name || u.username,
      username: u.username,
      status: u.status || 'offline',
      lastSeen: u.lastSeen,
      isAdmin: false,
    });
  }
  for (const a of admins) {
    map.set(a._id.toString(), {
      id: a._id.toString(),
      name: a.name || 'Admin',
      username: a.email,
      status: 'online',
      isAdmin: true,
    });
  }
  for (const d of devices) {
    if (!map.has(d.deviceId)) {
      map.set(d.deviceId, {
        id: d.deviceId,
        name: d.ownerName && d.ownerName !== 'Unassigned' ? d.ownerName : d.name,
        username: d.name,
        status: d.status || 'offline',
        lastSeen: d.lastActive,
        isAdmin: false,
      });
    }
  }
  return map;
}

exports.getConversations = async (req, res, next) => {
  try {
    const { filter = 'all', search = '' } = req.query;
    const viewerId = req.auth?.userId || req.auth?.id || req.auth?.deviceId || 'admin';
    const isAdmin = req.auth?.type === 'admin';

    const query = {};
    if (filter === 'groups') {
      query.type = 'group';
    } else if (!isAdmin) {
      query.$or = [{ type: 'group' }, { participants: viewerId }];
    }

    const conversations = await Conversation.find(query)
      .populate('groupId', 'name description members')
      .sort({ updatedAt: -1 })
      .lean();

    const allParticipantIds = conversations.flatMap((c) => c.participants || []);
    const actorMap = await resolveActorMap(allParticipantIds);

    let results = conversations.map((c) => {
      const unreadMap = c.unreadCounts || {};
      const unreadCount = typeof unreadMap[viewerId] === 'number' ? unreadMap[viewerId] : 0;

      let resolvedTitle = c.title || c.roomId;
      let peerId = '';
      let peerStatus = 'offline';

      if (c.type === 'direct') {
        const otherId = (c.participants || []).find((p) => p !== viewerId) || '';
        peerId = otherId;
        if (isAdmin) {
          const names = (c.participants || [])
            .map((p) => actorMap.get(p)?.name || p)
            .filter(Boolean);
          if (names.length > 0) resolvedTitle = names.join(' ↔ ');
        } else if (otherId) {
          const actor = actorMap.get(otherId);
          resolvedTitle = actor?.name || resolvedTitle;
          peerStatus = actor?.status || 'offline';
        }
      }

      return {
        ...c,
        title: resolvedTitle,
        peerId,
        peerStatus,
        unreadCount,
        participantsInfo: (c.participants || []).map((p) => actorMap.get(p) || { id: p, name: p, status: 'offline' }),
      };
    });

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      results = results.filter((c) => (c.title || '').toLowerCase().includes(q));
    }

    if (filter === 'unread') {
      results = results.filter((c) => c.unreadCount > 0);
    }

    return res.json({ success: true, conversations: results });
  } catch (err) {
    return next(err);
  }
};

exports.getAdminMessageUsers = async (req, res, next) => {
  try {
    const adminId = req.auth?.id || 'admin';
    const { search = '' } = req.query;
    const query = { isActive: true };
    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [{ name: regex }, { username: regex }, { email: regex }];
    }

    const [users, devices, adminConvs] = await Promise.all([
      User.find(query).select('-passwordHash').sort({ status: -1, lastSeen: -1 }).lean(),
      Device.find({ isRevoked: false }).select('deviceId name platform ipAddress userId status lastActive').lean(),
      Conversation.find({ type: 'direct', participants: adminId }).lean(),
    ]);

    const deviceByUser = new Map();
    for (const d of devices) {
      if (d.userId) deviceByUser.set(d.userId.toString(), d);
    }

    const convByPeer = new Map();
    for (const c of adminConvs) {
      const peer = (c.participants || []).find((p) => p !== adminId);
      if (peer) convByPeer.set(peer, c);
    }

    const enriched = users.map((u) => {
      const uid = u._id.toString();
      const roomId = [adminId, uid].sort().join('_');
      const conv = convByPeer.get(uid);
      const unreadMap = conv?.unreadCounts || {};
      return {
        ...u,
        id: uid,
        roomId,
        device: deviceByUser.get(uid) || null,
        lastMessage: conv?.lastMessage || null,
        unreadCount: typeof unreadMap[adminId] === 'number' ? unreadMap[adminId] : 0,
      };
    });

    return res.json({ success: true, users: enriched });
  } catch (err) {
    return next(err);
  }
};

async function getCurrentAdminDoc() {
  return Admin.findOne().select('_id name').lean().catch(() => null);
}

async function resolveAdminMessages(messages) {
  const admin = await getCurrentAdminDoc();
  if (!admin) return messages;
  const adminId = admin._id.toString();
  return messages.map((m) => ({
    ...m,
    senderName: m.isAdminMessage || m.senderId === adminId ? admin.name : m.senderName,
    receiverName: m.receiverId === adminId ? admin.name : m.receiverName,
  }));
}

exports.getMessages = async (req, res, next) => {
  try {
    const { roomId } = req.params;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const skip = (page - 1) * limit;

    const [rawMessages, total, sharedFiles, conversation] = await Promise.all([
      Message.find({ roomId }).sort({ timestamp: 1 }).skip(skip).limit(limit).lean(),
      Message.countDocuments({ roomId }),
      File.find({ roomId }).sort({ createdAt: -1 }).limit(20).lean(),
      Conversation.findOne({ roomId }).populate('groupId', 'name description members').lean(),
    ]);

    const messages = await resolveAdminMessages(rawMessages);

    return res.json({
      success: true,
      messages,
      sharedFiles,
      conversation,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    return next(err);
  }
};

exports.sendMessage = async (req, res, next) => {
  try {
    const {
      roomId,
      receiverId = '',
      type = 'text',
      content = '',
      fileId = '',
      fileName = '',
      fileSize = 0,
      fileUrl = '',
      clientId = '',
    } = req.body;

    const isAdmin = req.auth?.type === 'admin';
    const senderId = req.auth?.userId || req.auth?.id || req.auth?.deviceId || 'admin';
    const currentAdmin = isAdmin ? await getCurrentAdminDoc() : null;
    const senderName = (isAdmin && currentAdmin?.name) || req.auth?.name || (isAdmin ? 'Admin' : 'User');

    if (!roomId && !receiverId) {
      return res.status(400).json({ success: false, message: 'roomId or receiverId is required' });
    }

    const finalRoomId = roomId || [senderId, receiverId].sort().join('_');

    let receiverName = '';
    if (receiverId) {
      const map = await resolveActorMap([receiverId]);
      receiverName = map.get(receiverId)?.name || '';
    }

    let conversation = await Conversation.findOne({ roomId: finalRoomId });
    if (!conversation) {
      conversation = await Conversation.create({
        roomId: finalRoomId,
        type: finalRoomId.startsWith('group_') ? 'group' : 'direct',
        title: receiverName || 'Direct Chat',
        participants: [senderId, receiverId].filter(Boolean),
      });
    }

    const msg = await Message.create({
      roomId: finalRoomId,
      senderId,
      receiverId,
      groupId: conversation.groupId || null,
      senderName,
      receiverName,
      type,
      content,
      fileId,
      fileName,
      fileSize,
      fileUrl,
      clientId,
      isAdminMessage: isAdmin,
      status: 'sent',
      delivered: false,
      read: false,
      timestamp: new Date(),
    });

    conversation.lastMessage = {
      content: content || (fileName ? `Shared ${fileName}` : `[${type}]`),
      type,
      senderId,
      senderName,
      timestamp: msg.timestamp,
    };

    if (receiverId && receiverId !== senderId) {
      const currentUnread = conversation.unreadCounts?.get(receiverId) || 0;
      conversation.unreadCounts.set(receiverId, currentUnread + 1);
    }
    await conversation.save();

    const payload = msg.toObject();
    if (global.io) {
      global.io.to(finalRoomId).emit('message:new', payload);
      global.io.to('admin').emit('message:new', payload);
      if (receiverId) {
        global.io.to(receiverId).emit('message:new', payload);
      }
      if (senderId) {
        global.io.to(senderId).emit('message:new', payload);
      }
    }

    await logActivity({
      category: isAdmin ? 'admin' : 'message',
      action: isAdmin ? 'ADMIN_MESSAGE_SENT' : 'MESSAGE_SENT',
      description: `${isAdmin ? '[ADMIN] ' : ''}${senderName} sent a ${type} message${receiverName ? ` to ${receiverName}` : ''}`,
      actorId: senderId,
      actorName: senderName,
      status: 'info',
    });

    if (!isAdmin && type !== 'call_event') {
      await createNotification({
        type: 'message',
        title: `New message from ${senderName}`,
        message: content || (fileName ? `Shared ${fileName}` : `[${type}]`),
        recipientId: 'admin',
        metadata: {
          roomId: finalRoomId,
          userId: senderId,
          messageId: payload._id.toString(),
        },
      });
    }

    return res.status(201).json({ success: true, message: payload });
  } catch (err) {
    return next(err);
  }
};

exports.markConversationRead = async (req, res, next) => {
  try {
    const { roomId } = req.params;
    const viewerKey = req.auth?.userId || req.auth?.id || req.auth?.deviceId || 'admin';
    const now = new Date();

    const unreadFilter = {
      roomId,
      senderId: { $ne: viewerKey },
      read: false,
    };

    await Message.updateMany(unreadFilter, {
      $set: { read: true, readAt: now, delivered: true, status: 'read' },
      $addToSet: { readBy: viewerKey },
    });

    const conv = await Conversation.findOneAndUpdate(
      { roomId },
      { $set: { [`unreadCounts.${viewerKey}`]: 0 } },
      { new: true }
    ).lean();

    if (global.io) {
      const statusPayload = { roomId, status: 'read', readerId: viewerKey, readAt: now };
      global.io.to(roomId).emit('message:status', statusPayload);
      global.io.to('admin').emit('message:status', statusPayload);
      for (const pid of conv?.participants || []) {
        if (pid && pid !== viewerKey) {
          global.io.to(pid).emit('message:status', statusPayload);
        }
      }
    }

    return res.json({ success: true });
  } catch (err) {
    return next(err);
  }
};

exports.sendBroadcast = async (req, res, next) => {
  try {
    const {
      content = '',
      recipientType = 'all',
      recipientIds = [],
      fileId = '',
      fileName = '',
      fileSize = 0,
    } = req.body;

    if (!String(content).trim() && !fileId) {
      return res.status(400).json({ success: false, message: 'Broadcast content or file attachment is required' });
    }

    let targets = [];
    if (recipientType === 'all') {
      targets = await User.find({ isActive: true }).select('_id name username').lean();
    } else if (recipientType === 'online') {
      targets = await User.find({ isActive: true, status: 'online' }).select('_id name username').lean();
    } else {
      const ids = Array.isArray(recipientIds) ? recipientIds : [];
      targets = await User.find({ _id: { $in: ids }, isActive: true }).select('_id name username').lean();
    }

    const uniqueIds = [...new Set(targets.map((t) => t._id.toString()))];
    const targetNames = targets.map((t) => t.name || t.username);

    const broadcast = await Broadcast.create({
      broadcastId: `bcast_${uuidv4().slice(0, 8)}`,
      senderId: req.auth.id,
      senderName: req.auth.name || 'Admin',
      content: String(content).trim(),
      fileId,
      fileName,
      fileSize,
      recipientType,
      recipientIds: uniqueIds,
      recipientNames: targetNames,
      deliveredTo: [],
    });

    const payload = broadcast.toObject();

    if (global.io) {
      for (const uid of uniqueIds) {
        global.io.to(uid).emit('broadcast:new', payload);
      }
      global.io.to('admin').emit('broadcast:new', payload);
    }

    await createNotification({
      type: 'system',
      title: `Broadcast from ${broadcast.senderName}`,
      message: broadcast.content || `Shared ${fileName}`,
      metadata: { broadcastId: broadcast.broadcastId, recipientCount: uniqueIds.length },
    });

    await logActivity({
      category: 'admin',
      action: 'ADMIN_BROADCAST_SENT',
      description: `${broadcast.senderName} sent broadcast to ${uniqueIds.length} recipient(s)`,
      actorId: req.auth.id,
      actorName: broadcast.senderName,
      status: 'success',
      metadata: { broadcastId: broadcast.broadcastId, recipientCount: uniqueIds.length },
    });

    return res.status(201).json({ success: true, broadcast: payload });
  } catch (err) {
    return next(err);
  }
};

exports.getBroadcasts = async (req, res, next) => {
  try {
    const isAdmin = req.auth?.type === 'admin';
    const userId = req.auth?.userId || req.auth?.id || '';
    const query = isAdmin ? {} : { recipientIds: userId };

    const [rawBroadcasts, admin] = await Promise.all([
      Broadcast.find(query).sort({ createdAt: -1 }).limit(50).lean(),
      getCurrentAdminDoc(),
    ]);
    const broadcasts = admin
      ? rawBroadcasts.map((b) => ({
          ...b,
          senderName: b.senderId === admin._id.toString() ? admin.name : b.senderName,
        }))
      : rawBroadcasts;
    return res.json({ success: true, broadcasts });
  } catch (err) {
    return next(err);
  }
};

exports.exploreConversation = async (req, res, next) => {
  try {
    const { userA, userB } = req.query;
    if (!userA || !userB || userA === userB) {
      return res.status(400).json({ success: false, message: 'Two distinct users (userA and userB) are required' });
    }

    const roomId = [String(userA), String(userB)].sort().join('_');
    const actorMap = await resolveActorMap([String(userA), String(userB)]);

    const [rawMessages, sharedFiles, calls, conversation] = await Promise.all([
      Message.find({ roomId }).sort({ timestamp: 1 }).lean(),
      File.find({ roomId }).sort({ createdAt: -1 }).lean(),
      Call.find({
        $or: [
          { callerId: userA, receiverId: userB },
          { callerId: userB, receiverId: userA },
        ],
      })
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
      Conversation.findOne({ roomId }).lean(),
    ]);
    const messages = await resolveAdminMessages(rawMessages);

    const nameA = actorMap.get(String(userA))?.name || userA;
    const nameB = actorMap.get(String(userB))?.name || userB;

    await logActivity({
      category: 'admin',
      action: 'ADMIN_CONVERSATION_INSPECTED',
      description: `Administrator ${req.auth?.name || 'Admin'} inspected conversation between ${nameA} and ${nameB}`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      status: 'info',
      metadata: { roomId, userA, userB },
    });

    return res.json({
      success: true,
      roomId,
      participants: [
        actorMap.get(String(userA)) || { id: userA, name: nameA, status: 'offline' },
        actorMap.get(String(userB)) || { id: userB, name: nameB, status: 'offline' },
      ],
      conversation,
      messages,
      sharedFiles,
      calls,
    });
  } catch (err) {
    return next(err);
  }
};

exports.deleteMessage = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid message ID' });
    }

    const msg = await Message.findByIdAndDelete(id);
    if (!msg) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }

    // Update conversation lastMessage to the latest remaining message
    const latestRemaining = await Message.findOne({ roomId: msg.roomId })
      .sort({ timestamp: -1 })
      .lean();
    if (latestRemaining) {
      await Conversation.updateOne(
        { roomId: msg.roomId },
        {
          $set: {
            lastMessage: {
              content:
                latestRemaining.content ||
                (latestRemaining.fileName ? `Shared ${latestRemaining.fileName}` : `[${latestRemaining.type}]`),
              type: latestRemaining.type,
              senderId: latestRemaining.senderId,
              senderName: latestRemaining.senderName,
              timestamp: latestRemaining.timestamp,
            },
          },
        }
      );
    } else {
      await Conversation.updateOne(
        { roomId: msg.roomId },
        {
          $set: {
            lastMessage: {
              content: '',
              type: 'text',
              senderId: '',
              senderName: '',
              timestamp: new Date(),
            },
          },
        }
      );
    }

    // Audit log without storing deleted message content
    await logActivity({
      category: 'admin',
      action: 'ADMIN_MESSAGE_DELETED',
      description: `Administrator ${req.auth?.name || 'Admin'} permanently deleted message ${id}`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      status: 'warning',
      metadata: {
        deletedMessageId: id,
        roomId: msg.roomId,
        originalSenderId: msg.senderId,
      },
    });

    if (global.io) {
      const payload = { messageId: id, roomId: msg.roomId };
      global.io.to(msg.roomId).emit('message:deleted', payload);
      if (msg.senderId) global.io.to(msg.senderId).emit('message:deleted', payload);
      if (msg.receiverId) global.io.to(msg.receiverId).emit('message:deleted', payload);
      global.io.to('admin').emit('message:deleted', payload);
    }

    return res.json({ success: true, message: 'Message permanently deleted', messageId: id });
  } catch (err) {
    return next(err);
  }
};
