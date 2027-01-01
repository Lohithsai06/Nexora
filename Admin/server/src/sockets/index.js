const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const Device = require('../models/Device');
const User = require('../models/User');
const Operation = require('../models/Operation');
const LatestLocation = require('../models/LatestLocation');
const registerMessageHandlers = require('./message.socket');
const registerWebRTCHandlers = require('./webrtc.socket');
const registerAdminHandlers = require('./admin.socket');
const { logActivity } = require('../services/activity.service');

function isAllowedOrigin(origin) {
  if (!origin) return true; // Mobile apps / native clients
  if (config.allowedOrigins.includes(origin)) return true;
  // Allow LAN origins on port 3000 during local network access
  if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)) {
    return true;
  }
  return false;
}

const initializeSockets = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) return callback(null, true);
        return callback(new Error('CORS origin not allowed'));
      },
      credentials: true,
    },
  });

  global.io = io;

  // Authenticate every socket connection via JWT
  io.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');

    if (!token) {
      return next(new Error('Authentication token required'));
    }

    try {
      const decoded = jwt.verify(token, config.jwtSecret);
      socket.auth = decoded;
      return next();
    } catch {
      return next(new Error('Invalid or expired socket token'));
    }
  });

  io.on('connection', async (socket) => {
    const { id, type, role, name, deviceId, userId } = socket.auth;
    const isAdmin = type === 'admin' || role === 'admin' || role === 'superadmin';

    if (id) socket.join(id);
    if (userId) socket.join(userId);
    if (deviceId) socket.join(deviceId);
    if (isAdmin) socket.join('admin');

    // Update device/user online status
    if (deviceId) {
      const device = await Device.findOneAndUpdate(
        { deviceId, isRevoked: false },
        { $set: { status: 'online', socketId: socket.id, lastActive: new Date() } },
        { new: true }
      ).lean().catch(() => null);

      if (device) {
        io.to('admin').emit('device:updated', device);
      }
    } else if (type === 'user' && id) {
      await User.findByIdAndUpdate(id, { $set: { status: 'online', lastSeen: new Date() } }).catch(() => {});
    }

    // Join active operation rooms and mark communication restored
    const memberUid = userId || (type === 'user' ? id : '');
    if (memberUid) {
      const ops = await Operation.find({ status: 'active', memberIds: memberUid })
        .select('operationId')
        .lean()
        .catch(() => []);
      for (const op of ops) {
        socket.join(`op_${op.operationId}`);
      }
      const restored = await LatestLocation.findOneAndUpdate(
        { userId: memberUid },
        { $set: { lastCommunicationAt: new Date(), connectionState: 'connected' } },
        { new: true }
      )
        .lean()
        .catch(() => null);
      if (restored) {
        io.to('admin').emit('communication:restored', { userId: memberUid, latest: restored });
      }
    }

    registerMessageHandlers(io, socket);
    registerWebRTCHandlers(io, socket);
    if (isAdmin) {
      registerAdminHandlers(io, socket);
    }

    socket.on('room:join', ({ roomId }) => {
      if (roomId) socket.join(roomId);
    });

    socket.on('room:leave', ({ roomId }) => {
      if (roomId) socket.leave(roomId);
    });

    socket.on('disconnect', async () => {
      if (deviceId) {
        const device = await Device.findOneAndUpdate(
          { deviceId, socketId: socket.id },
          { $set: { status: 'offline', socketId: null, lastActive: new Date() } },
          { new: true }
        ).lean().catch(() => null);

        if (device) {
          io.to('admin').emit('device:updated', device);
          await logActivity({
            category: 'device',
            action: 'DEVICE_DISCONNECTED',
            description: `Device "${device.name}" went offline`,
            deviceId: device.deviceId,
            deviceName: device.name,
            status: 'info',
          });
        }
      } else if (type === 'user' && id) {
        await User.findByIdAndUpdate(id, { $set: { status: 'offline', lastSeen: new Date() } }).catch(() => {});
      }
      if (isAdmin) {
        io.to('admin').emit('admin:sockets', { count: io.engine.clientsCount, name });
      }
    });
  });

  return io;
};

module.exports = initializeSockets;
