const { v4: uuidv4 } = require('uuid');
const Call = require('../models/Call');
const Admin = require('../models/Admin');
const Device = require('../models/Device');
const Message = require('../models/Message');
const Conversation = require('../models/Conversation');
const { logActivity } = require('../services/activity.service');

async function emitToPeer(io, targetId, event, payload) {
  if (!targetId) return;
  const rooms = [targetId];
  if (/^[a-f\d]{24}$/i.test(targetId)) {
    const devices = await Device.find({ userId: targetId, isRevoked: false })
      .select('deviceId')
      .lean()
      .catch(() => []);
    for (const d of devices) {
      if (d.deviceId && d.deviceId !== targetId) {
        rooms.push(d.deviceId);
      }
    }
  }
  // Emit once per unique socket ID so a client joined to both userId and deviceId never gets duplicates
  const seenSocketIds = new Set();
  for (const room of rooms) {
    const sockets = await io.in(room).fetchSockets().catch(() => []);
    for (const s of sockets) {
      if (!seenSocketIds.has(s.id)) {
        seenSocketIds.add(s.id);
        s.emit(event, payload);
      }
    }
  }
}

async function recordCallEventInChat(io, callDoc) {
  try {
    if (!callDoc || !callDoc.callerId || !callDoc.receiverId) return;

    // Deduplicate by callId
    const existing = await Message.findOne({ callId: callDoc.callId, type: 'call_event' }).lean();
    if (existing) return;

    const roomId = callDoc.roomId || [callDoc.callerId, callDoc.receiverId].sort().join('_');
    const typeLabel = callDoc.type === 'video' ? 'Video call' : callDoc.type === 'screen' ? 'Screen share' : 'Audio call';

    let summary = `${typeLabel} ended`;
    if (callDoc.status === 'missed') {
      summary = `Missed ${typeLabel.toLowerCase()}`;
    } else if (callDoc.status === 'rejected') {
      summary = `${typeLabel} declined`;
    } else if (callDoc.duration > 0) {
      const mins = String(Math.floor(callDoc.duration / 60)).padStart(2, '0');
      const secs = String(callDoc.duration % 60).padStart(2, '0');
      summary = `${typeLabel} ended - ${mins}:${secs}`;
    }

    let conversation = await Conversation.findOne({ roomId });
    if (!conversation) {
      conversation = await Conversation.create({
        roomId,
        type: 'direct',
        title: callDoc.receiverName || 'Direct Chat',
        participants: [callDoc.callerId, callDoc.receiverId],
      });
    }

    const msg = await Message.create({
      roomId,
      senderId: callDoc.callerId,
      receiverId: callDoc.receiverId,
      senderName: callDoc.callerName,
      receiverName: callDoc.receiverName,
      type: 'call_event',
      content: summary,
      callId: callDoc.callId,
      callType: callDoc.type,
      callStatus: callDoc.status,
      callDuration: callDoc.duration || 0,
      delivered: true,
      read: true,
      status: 'read',
      timestamp: new Date(),
    });

    conversation.lastMessage = {
      content: summary,
      type: 'call_event',
      senderId: callDoc.callerId,
      senderName: callDoc.callerName,
      timestamp: msg.timestamp,
    };
    await conversation.save();

    const payload = msg.toObject();
    io.to(roomId).emit('message:new', payload);
    io.to(callDoc.callerId).emit('message:new', payload);
    io.to(callDoc.receiverId).emit('message:new', payload);
    io.to('admin').emit('message:new', payload);
  } catch (err) {
    console.error('Failed to record call_event in chat:', err.message);
  }
}

const registerWebRTCHandlers = (io, socket) => {
  socket.on('call:offer', async (data) => {
    try {
      const isAdmin = socket.auth.type === 'admin';
      const callerId = socket.auth.userId || socket.auth.id || socket.auth.deviceId;
      let callerName = socket.auth.name || 'User';
      if (isAdmin) {
        const adm = await Admin.findById(socket.auth.id).select('name').lean().catch(() => null);
        if (adm?.name) callerName = adm.name;
      }
      const { to, receiverName = 'Unknown', offer, type = 'voice', roomId = '' } = data || {};
      if (!to || !offer) return;

      const callId = uuidv4();
      const callType = ['video', 'screen'].includes(type) ? type : 'voice';
      const canonicalRoom = roomId || [callerId, to].sort().join('_');

      const now = new Date();
      const callDoc = await Call.create({
        callId,
        callerId,
        callerName,
        receiverId: to,
        receiverName,
        roomId: canonicalRoom,
        type: callType,
        status: 'ringing',
        lastHeartbeatAt: now,
      });

      const payload = { callId, from: callerId, callerName, to, offer, type: callType, roomId: canonicalRoom };
      await emitToPeer(io, to, 'call:incoming', payload);
      socket.emit('call:initiated', { callId, to, type: callType });
      io.to('admin').emit('call:update', callDoc.toObject());

      await logActivity({
        category: 'call',
        action: callType === 'video' ? 'VIDEO_CALL_STARTED' : 'AUDIO_CALL_STARTED',
        description: `${callerName} initiated ${callType} call to ${receiverName}`,
        actorId: callerId,
        actorName: callerName,
        status: 'info',
        metadata: { callId, type: callType, to },
      });
    } catch (err) {
      socket.emit('call:error', { message: err.message });
    }
  });

  socket.on('call:answer', async ({ callId, to, answer }) => {
    try {
      const now = new Date();
      const callDoc = await Call.findOneAndUpdate(
        { callId, status: { $in: ['ringing', 'connecting', 'active'] } },
        { $set: { status: 'active', acceptedAt: now, startedAt: now, lastHeartbeatAt: now } },
        { new: true }
      ).lean();

      if (callDoc) io.to('admin').emit('call:update', callDoc);
      const fromId = socket.auth.userId || socket.auth.id || socket.auth.deviceId;
      await emitToPeer(io, to, 'call:accepted', { callId, from: fromId, answer });
    } catch (err) {
      socket.emit('call:error', { message: err.message });
    }
  });

  socket.on('call:heartbeat', async ({ callId }) => {
    if (!callId) return;
    await Call.updateOne(
      { callId, status: { $in: ['ringing', 'connecting', 'active'] } },
      { $set: { lastHeartbeatAt: new Date() } }
    ).catch(() => {});
  });

  socket.on('call:candidate', async ({ callId, to, candidate }) => {
    if (to && candidate) {
      const fromId = socket.auth.userId || socket.auth.id || socket.auth.deviceId;
      await emitToPeer(io, to, 'call:candidate', {
        callId,
        from: fromId,
        candidate,
      });
    }
  });

  // Renegotiation for screen sharing track replacement/addition
  socket.on('call:renegotiate', ({ callId, to, offer, sdpType = 'offer', screenSharing = false }) => {
    if (!to || !offer) return;
    const fromId = socket.auth.userId || socket.auth.id || socket.auth.deviceId;
    io.to(to).emit('call:renegotiate', {
      callId,
      from: fromId,
      offer,
      sdpType,
      screenSharing,
    });
  });

  socket.on('call:renegotiate-answer', ({ callId, to, answer }) => {
    if (!to || !answer) return;
    const fromId = socket.auth.userId || socket.auth.id || socket.auth.deviceId;
    io.to(to).emit('call:renegotiate-answer', {
      callId,
      from: fromId,
      answer,
    });
  });

  socket.on('call:reject', async ({ callId, to }) => {
    try {
      const now = new Date();
      const callDoc = await Call.findOneAndUpdate(
        { callId, status: { $in: ['ringing', 'connecting', 'active'] } },
        { $set: { status: 'rejected', endedAt: now, supervisorJoined: false, endReason: 'rejected' } },
        { new: true }
      ).lean();

      if (callDoc) {
        io.to('admin').emit('call:update', callDoc);
        await recordCallEventInChat(io, callDoc);
      }
      const fromId = socket.auth.userId || socket.auth.id || socket.auth.deviceId;
      await emitToPeer(io, to, 'call:rejected', { callId, from: fromId });
    } catch (err) {
      socket.emit('call:error', { message: err.message });
    }
  });

  socket.on('call:end', async ({ callId, to }) => {
    try {
      const callDoc = await Call.findOne({ callId });
      if (callDoc && ['ringing', 'connecting', 'active'].includes(callDoc.status)) {
        const endedAt = new Date();
        const duration = callDoc.startedAt
          ? Math.max(0, Math.round((endedAt.getTime() - callDoc.startedAt.getTime()) / 1000))
          : 0;
        const wasSupervised = callDoc.supervisorJoined;
        callDoc.status = callDoc.startedAt ? 'completed' : 'missed';
        callDoc.endedAt = endedAt;
        callDoc.duration = duration;
        callDoc.supervisorJoined = false;
        callDoc.supervisorLeftAt = wasSupervised ? endedAt : callDoc.supervisorLeftAt;
        callDoc.endReason = 'hangup';
        await callDoc.save();

        const obj = callDoc.toObject();
        io.to('admin').emit('call:update', obj);
        if (wasSupervised) {
          io.to('admin').emit('call:supervisor-left', { callId, supervisorId: callDoc.supervisorId });
        }
        await recordCallEventInChat(io, obj);

        await logActivity({
          category: 'call',
          action: 'CALL_ENDED',
          description: `${callDoc.type} call between ${callDoc.callerName} and ${callDoc.receiverName} (${duration}s)`,
          status: 'info',
          metadata: { callId, duration, status: callDoc.status },
        });
      }

      if (to) {
        const fromId = socket.auth.userId || socket.auth.id || socket.auth.deviceId;
        await emitToPeer(io, to, 'call:ended', { callId, from: fromId });
      }
    } catch (err) {
      socket.emit('call:error', { message: err.message });
    }
  });

  // Authorized Admin Supervisor Join (Receive-only, idempotent by supervisorSessionId)
  socket.on('call:supervisor-join', async ({ callId }) => {
    try {
      if (socket.auth.type !== 'admin' && socket.auth.role !== 'admin' && socket.auth.role !== 'superadmin') {
        return socket.emit('call:error', { message: 'Administrator authorization required to join calls' });
      }
      const adm = await Admin.findById(socket.auth.id).select('name').lean().catch(() => null);
      const supervisorName = adm?.name || socket.auth.name || 'Admin Supervisor';

      const existing = await Call.findOne({ callId, status: { $in: ['ringing', 'connecting', 'active'] } }).lean();
      if (!existing) {
        return socket.emit('call:error', { message: 'Active call not found' });
      }

      // Idempotent check: reuse existing active supervisorSessionId if same admin is already joined
      const isAlreadyJoined =
        existing.supervisorJoined &&
        existing.supervisorId === socket.auth.id &&
        Boolean(existing.supervisorSessionId);

      const supervisorSessionId = isAlreadyJoined ? existing.supervisorSessionId : uuidv4();
      const joinedAt = isAlreadyJoined && existing.supervisorJoinedAt
        ? existing.supervisorJoinedAt
        : new Date();

      const callDoc = await Call.findOneAndUpdate(
        { callId, status: { $in: ['ringing', 'connecting', 'active'] } },
        {
          $set: {
            supervisorJoined: true,
            supervisorSessionId,
            supervisorId: socket.auth.id,
            supervisorName,
            supervisorJoinedAt: joinedAt,
            supervisorLeftAt: null,
          },
        },
        { new: true }
      ).lean();

      if (!callDoc) {
        return socket.emit('call:error', { message: 'Active call not found' });
      }

      const notice = {
        callId,
        supervisorSessionId,
        supervisorId: socket.auth.id,
        supervisorName,
        callType: callDoc.type,
        observerRole: 'supervisor',
        joinedAt: new Date(joinedAt).toISOString(),
        message: `${supervisorName} · Supervisor connected · View only`,
      };

      await emitToPeer(io, callDoc.callerId, 'call:supervisor-joined', notice);
      await emitToPeer(io, callDoc.receiverId, 'call:supervisor-joined', notice);

      if (!isAlreadyJoined) {
        io.to('admin').emit('call:update', callDoc);
        await logActivity({
          category: 'call',
          action: 'SUPERVISOR_JOINED_CALL',
          description: `Supervisor ${supervisorName} joined active call between ${callDoc.callerName} and ${callDoc.receiverName} (view-only)`,
          actorId: socket.auth.id,
          actorName: supervisorName,
          status: 'warning',
          metadata: {
            callId,
            supervisorSessionId,
            adminId: socket.auth.id,
            observerRole: 'supervisor',
            joinTime: notice.joinedAt,
          },
        });
      }
    } catch (err) {
      socket.emit('call:error', { message: err.message });
    }
  });

  socket.on('call:supervisor-offer', async ({ callId, to, participantId, participantName, offer, callType }) => {
    if (!callId || !to || !offer) return;
    const fromId = socket.auth.userId || socket.auth.id || socket.auth.deviceId;
    await emitToPeer(io, to, 'call:supervisor-offer', {
      callId,
      from: fromId,
      participantId: participantId || fromId,
      participantName: participantName || socket.auth.name || 'Participant',
      offer,
      callType: callType || 'video',
    });
  });

  socket.on('call:supervisor-answer', async ({ callId, to, answer }) => {
    if (!callId || !to || !answer) return;
    if (socket.auth.type !== 'admin' && socket.auth.role !== 'admin' && socket.auth.role !== 'superadmin') return;
    const fromId = socket.auth.id;
    await emitToPeer(io, to, 'call:supervisor-answer', {
      callId,
      from: fromId,
      answer,
    });
  });

  socket.on('call:supervisor-candidate', async ({ callId, to, candidate, participantId }) => {
    if (!callId || !to || !candidate) return;
    const fromId = socket.auth.userId || socket.auth.id || socket.auth.deviceId;
    await emitToPeer(io, to, 'call:supervisor-candidate', {
      callId,
      from: fromId,
      participantId: participantId || fromId,
      candidate,
    });
  });

  socket.on('call:supervisor-leave', async ({ callId }) => {
    try {
      if (socket.auth.type !== 'admin' && socket.auth.role !== 'admin' && socket.auth.role !== 'superadmin') return;
      const adm = await Admin.findById(socket.auth.id).select('name').lean().catch(() => null);
      const supervisorName = adm?.name || socket.auth.name || 'Admin Supervisor';
      const leaveTime = new Date();

      const callDoc = await Call.findOneAndUpdate(
        { callId, supervisorJoined: true },
        { $set: { supervisorJoined: false, supervisorLeftAt: leaveTime } },
        { new: true }
      ).lean();

      if (callDoc) {
        const notice = {
          callId,
          supervisorSessionId: callDoc.supervisorSessionId || '',
          supervisorId: socket.auth.id,
          supervisorName,
          leaveTime: leaveTime.toISOString(),
        };
        await emitToPeer(io, callDoc.callerId, 'call:supervisor-left', notice);
        await emitToPeer(io, callDoc.receiverId, 'call:supervisor-left', notice);
        io.to('admin').emit('call:update', callDoc);

        await logActivity({
          category: 'call',
          action: 'SUPERVISOR_LEFT_CALL',
          description: `Supervisor ${supervisorName} left call between ${callDoc.callerName} and ${callDoc.receiverName}`,
          actorId: socket.auth.id,
          actorName: supervisorName,
          status: 'info',
          metadata: {
            callId,
            supervisorSessionId: callDoc.supervisorSessionId || '',
            adminId: socket.auth.id,
            observerRole: 'supervisor',
            leaveTime: notice.leaveTime,
          },
        });
      }
    } catch (err) {
      socket.emit('call:error', { message: err.message });
    }
  });
};

module.exports = registerWebRTCHandlers;
