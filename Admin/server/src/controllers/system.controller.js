const fs = require('fs');
const path = require('path');
const os = require('os');
const User = require('../models/User');
const Device = require('../models/Device');
const Message = require('../models/Message');
const File = require('../models/File');
const Call = require('../models/Call');
const Group = require('../models/Group');
const Conversation = require('../models/Conversation');
const ActivityLog = require('../models/ActivityLog');
const Admin = require('../models/Admin');
const Operation = require('../models/Operation');
const Emergency = require('../models/Emergency');
const LatestLocation = require('../models/LatestLocation');
const ServerSettings = require('../models/ServerSettings');
const config = require('../config/env');
const { getDbStatus } = require('../config/db');
const { getLocalIpv4, getLanInterfaces, getCandidateIpv4List, getOrCreateServerId } = require('../utils/network');
const radarService = require('../services/radar.service');
const { logActivity } = require('../services/activity.service');

async function getDirectorySize(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) return 0;
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    let total = 0;
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isFile()) {
        const stat = await fs.promises.stat(fullPath);
        total += stat.size;
      }
    }
    return total;
  } catch {
    return 0;
  }
}

exports.getPublicServerInfo = async (req, res) => {
  const ip = getLocalIpv4();
  const serverId = await getOrCreateServerId();
  const candidateHosts = getCandidateIpv4List();
  const baseUrl = `http://${ip}:${config.port}`;
  return res.json({
    success: true,
    service: 'NEXORA',
    platform: 'NEXORA',
    serverName: 'NEXORA CENTRAL SERVER',
    serverId,
    version: '2.0.0',
    protocolVersion: 'NEXORA_V2',
    ip,
    host: ip,
    port: config.port,
    url: baseUrl,
    apiUrl: baseUrl,
    socketUrl: baseUrl,
    candidateHosts,
    status: 'online',
    radarUdpPort: config.radarUdpPort,
    timestamp: new Date().toISOString(),
  });
};

exports.getHealth = async (req, res) => {
  const db = getDbStatus();
  const ip = getLocalIpv4();
  const serverId = await getOrCreateServerId();
  return res.status(db.connected ? 200 : 503).json({
    service: 'NEXORA',
    serverId,
    protocolVersion: 'NEXORA_V2',
    status: db.connected ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    database: db,
    server: {
      uptime: process.uptime(),
      port: config.port,
      ip,
      nodeVersion: process.version,
    },
  });
};

exports.getDashboardOverview = async (req, res, next) => {
  try {
    const [
      recentConversations,
      recentMessages,
      recentCalls,
      recentUploads,
      recentActivity,
      uploadDirBytes,
      activeCallsCount,
      onlineUsersCount,
      onlineDevicesCount,
      activeOperationsCount,
      activeEmergenciesCount,
      overdueCheckInsCount,
    ] = await Promise.all([
      Conversation.find().sort({ updatedAt: -1 }).limit(6).lean(),
      Message.find({ type: { $ne: 'call_event' } }).sort({ timestamp: -1 }).limit(8).lean(),
      Call.find().sort({ createdAt: -1 }).limit(6).lean(),
      File.find({ completed: true }).sort({ createdAt: -1 }).limit(6).lean(),
      ActivityLog.find().sort({ createdAt: -1 }).limit(10).lean(),
      getDirectorySize(config.uploadDir),
      Call.countDocuments({ status: { $in: ['ringing', 'active'] } }),
      User.countDocuments({ status: 'online' }),
      Device.countDocuments({ status: 'online', isRevoked: false }),
      Operation.countDocuments({ status: 'active' }),
      Emergency.countDocuments({ status: { $in: ['delivered', 'acknowledged', 'response_assigned'] } }),
      LatestLocation.countDocuments({ checkInOverdue: true }),
    ]);

    const db = getDbStatus();
    const ip = getLocalIpv4();
    const activeSockets = global.io ? global.io.engine.clientsCount : 0;
    const admin = await Admin.findOne().select('_id name').lean().catch(() => null);
    const adminId = admin?._id?.toString();

    const resolvedMessages = adminId
      ? recentMessages.map((m) => ({
          ...m,
          senderName: m.isAdminMessage || m.senderId === adminId ? admin.name : m.senderName,
          receiverName: m.receiverId === adminId ? admin.name : m.receiverName,
        }))
      : recentMessages;
    const resolvedCalls = adminId
      ? recentCalls.map((c) => ({
          ...c,
          callerName: c.callerId === adminId ? admin.name : c.callerName,
          receiverName: c.receiverId === adminId ? admin.name : c.receiverName,
        }))
      : recentCalls;
    const resolvedUploads = adminId
      ? recentUploads.map((f) => ({
          ...f,
          uploaderName: f.uploaderId === adminId ? admin.name : f.uploaderName,
        }))
      : recentUploads;
    const resolvedConvs = adminId
      ? recentConversations.map((c) => ({
          ...c,
          lastMessage: c.lastMessage
            ? {
                ...c.lastMessage,
                senderName:
                  c.lastMessage.senderId === adminId ? admin.name : c.lastMessage.senderName,
              }
            : c.lastMessage,
        }))
      : recentConversations;

    return res.json({
      success: true,
      recentConversations: resolvedConvs,
      recentMessages: resolvedMessages,
      recentCalls: resolvedCalls,
      recentUploads: resolvedUploads,
      liveActivity: recentActivity,
      serverStatus: {
        server: 'Running',
        database: db,
        network: {
          ip,
          port: config.port,
          url: `http://${ip}:${config.port}`,
          interfaces: getLanInterfaces(),
        },
        uptimeSeconds: Math.floor(process.uptime()),
        activeSockets,
        onlineUsersCount,
        onlineDevicesCount,
        activeCallsCount,
        activeOperationsCount,
        activeEmergenciesCount,
        overdueCheckInsCount,
        storage: {
          usedBytes: uploadDirBytes,
        },
      },
      radar: {
        isRunning: radarService.isRunning,
        nearbyCount: radarService.getDiscoveredDevices().length,
        devices: radarService.getDiscoveredDevices(),
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.getAnalytics = async (req, res, next) => {
  try {
    const [
      totalUsers,
      onlineUsers,
      totalDevices,
      onlineDevices,
      totalMessages,
      totalFiles,
      totalCalls,
      totalGroups,
      fileCategories,
      callBreakdown,
      devicePlatforms,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ status: 'online' }),
      Device.countDocuments(),
      Device.countDocuments({ status: 'online' }),
      Message.countDocuments(),
      File.countDocuments({ completed: true }),
      Call.countDocuments(),
      Group.countDocuments(),
      File.aggregate([{ $match: { completed: true } }, { $group: { _id: '$category', count: { $sum: 1 }, size: { $sum: '$size' } } }]),
      Call.aggregate([{ $group: { _id: '$type', count: { $sum: 1 }, totalDuration: { $sum: '$duration' } } }]),
      Device.aggregate([{ $group: { _id: '$platform', count: { $sum: 1 } } }]),
    ]);

    const days = [];
    for (let i = 6; i >= 0; i -= 1) {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - i);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);

      const [messages, files, calls] = await Promise.all([
        Message.countDocuments({ timestamp: { $gte: start, $lt: end } }),
        File.countDocuments({ createdAt: { $gte: start, $lt: end } }),
        Call.countDocuments({ createdAt: { $gte: start, $lt: end } }),
      ]);

      days.push({
        label: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        messages,
        files,
        calls,
      });
    }

    return res.json({
      success: true,
      summary: {
        totalUsers,
        onlineUsers,
        totalDevices,
        onlineDevices,
        totalMessages,
        totalFiles,
        totalCalls,
        totalGroups,
      },
      timeline: days,
      fileCategories,
      callBreakdown,
      devicePlatforms,
    });
  } catch (err) {
    return next(err);
  }
};

exports.getSettings = async (req, res, next) => {
  try {
    let settings = await ServerSettings.findOne({ key: 'default' }).lean();
    if (!settings) {
      settings = await ServerSettings.create({ key: 'default', allowedOrigins: config.allowedOrigins });
      settings = settings.toObject();
    }
    const uploadDirBytes = await getDirectorySize(config.uploadDir);

    return res.json({
      success: true,
      settings,
      runtime: {
        host: config.host,
        port: config.port,
        lanIp: getLocalIpv4(),
        interfaces: getLanInterfaces(),
        uploadDir: config.uploadDir,
        uploadDirBytes,
        nodeVersion: process.version,
        osPlatform: `${os.type()} ${os.release()}`,
        uptimeSeconds: Math.floor(process.uptime()),
        database: getDbStatus(),
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateSettings = async (req, res, next) => {
  try {
    const allowedFields = [
      'platformName',
      'allowNewDeviceRegistration',
      'requirePairingApproval',
      'enableFileSharing',
      'enableVoiceVideoCalls',
      'saveChatHistory',
      'radarDiscoveryEnabled',
      'maxFileSizeMb',
      'pairingExpirationMinutes',
      'sessionTimeoutHours',
      'allowedOrigins',
    ];

    const updates = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        updates[key] = req.body[key];
      }
    }

    const settings = await ServerSettings.findOneAndUpdate(
      { key: 'default' },
      { $set: updates },
      { new: true, upsert: true }
    ).lean();

    await logActivity({
      category: 'admin',
      action: 'SETTINGS_UPDATED',
      description: 'Updated NEXORA server configuration settings',
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      status: 'info',
    });

    return res.json({ success: true, settings });
  } catch (err) {
    return next(err);
  }
};

// NEXORA Radar endpoints
exports.getRadarDevices = (req, res) => {
  return res.json({
    success: true,
    isRunning: radarService.isRunning,
    udpPort: config.radarUdpPort,
    lastScanAt: radarService.lastScanAt,
    devices: radarService.getDiscoveredDevices(),
  });
};

exports.triggerRadarScan = (req, res) => {
  const result = radarService.triggerScan();
  return res.json({ success: true, ...result });
};

exports.announceRadarDevice = async (req, res, next) => {
  try {
    const { deviceId, name, platform, osVersion, appVersion, ipAddress } = req.body;
    if (!deviceId || !name) {
      return res.status(400).json({ success: false, message: 'deviceId and name are required' });
    }
    const record = await radarService.registerDiscovery({
      deviceId,
      name,
      platform: platform || 'Android',
      osVersion,
      appVersion,
      ipAddress: ipAddress || req.ip,
    });
    return res.json({ success: true, device: record });
  } catch (err) {
    return next(err);
  }
};

exports.restartServer = async (req, res, next) => {
  try {
    if (process.env.NEXORA_SUPERVISED !== '1' || typeof req.app.locals.requestControlledRestart !== 'function') {
      return res.status(409).json({
        success: false,
        message: 'Controlled restart is only available when the backend is running under the NEXORA supervisor (npm run dev or npm run dev:server).',
      });
    }

    await logActivity({
      category: 'server',
      action: 'SERVER_RESTART_REQUESTED',
      description: `Administrator ${req.auth?.name || req.auth?.email || 'Admin'} initiated a controlled server restart`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      ipAddress: req.ip,
      status: 'warning',
    });

    if (global.io) {
      global.io.to('admin').emit('server:restarting', {
        requestedBy: req.auth?.name || 'Admin',
        timestamp: new Date().toISOString(),
      });
    }

    res.status(202).json({
      success: true,
      restarting: true,
      message: 'Controlled server restart initiated.',
    });

    setTimeout(() => {
      req.app.locals.requestControlledRestart();
    }, 250);
    return undefined;
  } catch (err) {
    return next(err);
  }
};
