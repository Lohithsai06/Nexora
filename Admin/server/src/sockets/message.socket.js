const Message = require('../models/Message');
const Conversation = require('../models/Conversation');
const Admin = require('../models/Admin');
const { createNotification } = require('../services/activity.service');

const registerMessageHandlers = (io, socket) => {
  socket.on('message:send', async (data) => {
    try {
      const isAdmin = socket.auth.type === 'admin';
      const senderId = socket.auth.userId || socket.auth.id || socket.auth.deviceId;
      let senderName = socket.auth.name || (isAdmin ? 'Admin' : 'User');
      if (isAdmin) {
        const adm = await Admin.findById(socket.auth.id).select('name').lean().catch(() => null);
        if (adm?.name) senderName = adm.name;
      }
      const {
        roomId,
        to = '',
        type = 'text',
        content = '',
        fileId = '',
        fileName = '',
        fileSize = 0,
        fileUrl = '',
        clientId = '',
      } = data || {};

      if (!roomId && !to) {
        return socket.emit('message:error', { message: 'roomId or to is required' });
      }

      const finalRoomId = roomId || [senderId, to].sort().join('_');

      let conversation = await Conversation.findOne({ roomId: finalRoomId });
      if (!conversation) {
        conversation = await Conversation.create({
          roomId: finalRoomId,
          type: finalRoomId.startsWith('group_') ? 'group' : 'direct',
          title: to || finalRoomId,
          participants: [senderId, to].filter(Boolean),
        });
      }

      const saved = await Message.create({
        roomId: finalRoomId,
        senderId,
        receiverId: to,
        groupId: conversation.groupId || null,
        senderName,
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
        timestamp: saved.timestamp,
      };
      if (to && to !== senderId) {
        const curr = conversation.unreadCounts?.get(to) || 0;
        conversation.unreadCounts.set(to, curr + 1);
      }
      await conversation.save();

      const payload = saved.toObject();
      io.to(finalRoomId).emit('message:new', payload);
      io.to('admin').emit('message:new', payload);
      if (to) io.to(to).emit('message:new', payload);
      if (senderId) io.to(senderId).emit('message:new', payload);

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
    } catch (err) {
      socket.emit('message:error', { message: err.message });
    }
  });

  socket.on('message:delivered', async ({ messageId, roomId }) => {
    try {
      if (!messageId) return;
      const now = new Date();
      const msg = await Message.findOneAndUpdate(
        { _id: messageId, delivered: false },
        { $set: { delivered: true, deliveredAt: now, status: 'delivered' } },
        { new: true }
      ).lean();

      if (msg) {
        const targetRoom = roomId || msg.roomId;
        const statusPayload = {
          messageId: msg._id.toString(),
          roomId: targetRoom,
          status: 'delivered',
          deliveredAt: now,
        };
        io.to(targetRoom).emit('message:status', statusPayload);
        if (msg.senderId) io.to(msg.senderId).emit('message:status', statusPayload);
        io.to('admin').emit('message:status', statusPayload);
      }
    } catch (err) {
      socket.emit('message:error', { message: err.message });
    }
  });

  socket.on('message:read', async ({ roomId }) => {
    try {
      if (!roomId) return;
      const readerId = socket.auth.userId || socket.auth.id || socket.auth.deviceId;
      const now = new Date();

      await Message.updateMany(
        { roomId, senderId: { $ne: readerId }, read: false },
        { $set: { read: true, readAt: now, delivered: true, status: 'read' }, $addToSet: { readBy: readerId } }
      );
      const conv = await Conversation.findOneAndUpdate(
        { roomId },
        { $set: { [`unreadCounts.${readerId}`]: 0 } },
        { new: true }
      ).lean();

      const statusPayload = { roomId, status: 'read', readerId, readAt: now };
      io.to(roomId).emit('message:status', statusPayload);
      io.to('admin').emit('message:status', statusPayload);
      for (const pid of conv?.participants || []) {
        if (pid && pid !== readerId) {
          io.to(pid).emit('message:status', statusPayload);
        }
      }
    } catch (err) {
      socket.emit('message:error', { message: err.message });
    }
  });
};

module.exports = registerMessageHandlers;
