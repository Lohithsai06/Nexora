const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const PairingSession = require('../models/PairingSession');
const Device = require('../models/Device');
const User = require('../models/User');
const ServerSettings = require('../models/ServerSettings');
const config = require('../config/env');
const { getLocalIpv4, getCandidateIpv4List, getCachedServerId } = require('../utils/network');
const { logActivity, createNotification } = require('../services/activity.service');

function generatePairingCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 5; i += 1) {
    suffix += chars[crypto.randomInt(0, chars.length)];
  }
  return `NEX-${suffix}`;
}

async function expireOldSessions() {
  await PairingSession.updateMany(
    { status: { $in: ['active', 'pending_approval'] }, expiresAt: { $lte: new Date() } },
    { $set: { status: 'expired' } }
  );
}

function buildQrPayload(session, liveUrl) {
  return JSON.stringify({
    protocol: 'NEXORA_PAIR_V1',
    protocolVersion: 'NEXORA_V2',
    serverId: getCachedServerId(),
    code: session.code,
    qrToken: session.qrToken,
    serverUrl: liveUrl || session.serverUrl,
    candidateHosts: getCandidateIpv4List(),
    port: config.port,
    expiresAt: session.expiresAt,
  });
}

exports.generateSession = async (req, res, next) => {
  try {
    await expireOldSessions();

    // Invalidate previous unused active sessions so only one active code is shown
    await PairingSession.updateMany({ status: 'active' }, { $set: { status: 'expired' } });

    const settings = await ServerSettings.findOne({ key: 'default' }).lean();
    if (settings && settings.allowNewDeviceRegistration === false) {
      return res.status(403).json({
        success: false,
        message: 'New device registration is currently disabled in Settings',
      });
    }

    const expMinutes = settings?.pairingExpirationMinutes || 5;
    const ip = getLocalIpv4();
    const serverUrl = `http://${ip}:${config.port}`;
    const code = generatePairingCode();
    const qrToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + expMinutes * 60 * 1000);

    const session = await PairingSession.create({
      code,
      qrToken,
      serverUrl,
      status: 'active',
      expiresAt,
    });

    await logActivity({
      category: 'pairing',
      action: 'PAIRING_CODE_GENERATED',
      description: `Generated pairing code ${code} (expires in ${expMinutes}m)`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      status: 'info',
    });

    return res.status(201).json({
      success: true,
      session: {
        ...session.toObject(),
        qrPayload: buildQrPayload(session),
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.getCurrentSession = async (req, res, next) => {
  try {
    await expireOldSessions();
    const session = await PairingSession.findOne({
      status: 'active',
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: -1 })
      .lean();

    if (!session) {
      return exports.generateSession(req, res, next);
    }

    const liveUrl = `http://${getLocalIpv4()}:${config.port}`;
    return res.json({
      success: true,
      session: {
        ...session,
        serverUrl: liveUrl,
        qrPayload: buildQrPayload(session, liveUrl),
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.getPairingRequestsAndHistory = async (req, res, next) => {
  try {
    await expireOldSessions();
    const pending = await PairingSession.find({ status: 'pending_approval' })
      .sort({ createdAt: -1 })
      .lean();
    const history = await PairingSession.find({
      status: { $in: ['approved', 'rejected', 'used', 'expired'] },
    })
      .sort({ updatedAt: -1 })
      .limit(20)
      .populate('pairedDeviceId', 'name platform ipAddress status')
      .lean();

    return res.json({ success: true, pending, history });
  } catch (err) {
    return next(err);
  }
};

// Called by Flutter mobile app (or Radar connect flow)
exports.requestPairing = async (req, res, next) => {
  try {
    await expireOldSessions();
    const { code, qrToken, deviceId, name, platform, ipAddress, userName } = req.body;

    if ((!code && !qrToken) || !deviceId || !name) {
      return res.status(400).json({
        success: false,
        message: 'Pairing code or qrToken, deviceId, and device name are required',
      });
    }

    const query = qrToken
      ? { qrToken, status: 'active' }
      : { code: String(code).toUpperCase().trim(), status: 'active' };

    const session = await PairingSession.findOne(query);
    if (!session || session.expiresAt <= new Date()) {
      if (session) {
        session.status = 'expired';
        await session.save();
      }
      return res.status(400).json({ success: false, message: 'Pairing code is invalid or expired' });
    }

    const settings = await ServerSettings.findOne({ key: 'default' }).lean();
    if (settings && settings.allowNewDeviceRegistration === false) {
      return res.status(403).json({ success: false, message: 'Device registration is disabled' });
    }

    session.requestedDevice = {
      deviceId,
      name,
      platform: platform || 'Android',
      ipAddress: ipAddress || req.ip,
      userName: userName || '',
    };

    if (settings?.requirePairingApproval) {
      session.status = 'pending_approval';
      await session.save();

      await createNotification({
        type: 'pairing',
        title: 'New Pairing Request',
        message: `${name} (${platform || 'Android'}) requested pairing with code ${session.code}`,
        metadata: { sessionId: session._id, deviceId },
      });

      if (global.io) {
        global.io.to('admin').emit('pairing:request', session.toObject());
      }

      return res.status(202).json({
        success: true,
        status: 'pending_approval',
        sessionId: session._id,
        message: 'Waiting for administrator approval',
      });
    }

    // Immediate single-use pairing completion
    const result = await completeDevicePairing(session, null);
    return res.status(200).json({
      success: true,
      status: 'approved',
      device: result.device,
      token: result.token,
    });
  } catch (err) {
    return next(err);
  }
};

async function completeDevicePairing(session, adminId) {
  const reqDev = session.requestedDevice;
  let owner = null;
  if (reqDev.userName) {
    owner = await User.findOne({
      $or: [
        { username: reqDev.userName.toLowerCase().trim() },
        { name: reqDev.userName.trim() },
      ],
    });
  }

  let device = await Device.findOne({ deviceId: reqDev.deviceId });
  if (device) {
    device.name = reqDev.name;
    device.platform = reqDev.platform || device.platform;
    device.ipAddress = reqDev.ipAddress || device.ipAddress;
    device.isPaired = true;
    device.isRevoked = false;
    device.status = 'online';
    device.lastActive = new Date();
    device.pairedAt = new Date();
    if (owner) {
      device.userId = owner._id;
      device.ownerName = owner.name;
    }
    await device.save();
  } else {
    device = await Device.create({
      deviceId: reqDev.deviceId,
      name: reqDev.name,
      platform: reqDev.platform || 'Android',
      ipAddress: reqDev.ipAddress || '',
      userId: owner ? owner._id : null,
      ownerName: owner ? owner.name : reqDev.userName || 'Mobile User',
      status: 'online',
      isPaired: true,
      isRevoked: false,
      lastActive: new Date(),
      pairedAt: new Date(),
    });
  }

  session.status = 'used';
  session.approvedBy = adminId;
  session.pairedDeviceId = device._id;
  session.usedAt = new Date();
  await session.save();

  const token = jwt.sign(
    {
      id: device._id.toString(),
      deviceId: device.deviceId,
      name: device.name,
      userId: owner ? owner._id.toString() : null,
      role: 'user',
      type: 'device',
    },
    config.jwtSecret,
    { expiresIn: '30d' }
  );

  await logActivity({
    category: 'pairing',
    action: 'DEVICE_PAIRED',
    description: `Device "${device.name}" (${device.platform}) paired successfully`,
    deviceId: device.deviceId,
    deviceName: device.name,
    ipAddress: device.ipAddress,
    status: 'success',
  });

  if (global.io) {
    global.io.to('admin').emit('device:paired', device.toObject());
    global.io.to(device.deviceId).emit('pairing:approved', { device: device.toObject(), token });
  }

  return { device, token };
}

exports.approvePairing = async (req, res, next) => {
  try {
    const session = await PairingSession.findById(req.params.id);
    if (!session || session.status !== 'pending_approval') {
      return res.status(404).json({ success: false, message: 'Pending pairing request not found' });
    }

    const result = await completeDevicePairing(session, req.auth.id);
    return res.json({ success: true, device: result.device, message: 'Device pairing approved' });
  } catch (err) {
    return next(err);
  }
};

exports.rejectPairing = async (req, res, next) => {
  try {
    const session = await PairingSession.findById(req.params.id);
    if (!session || session.status !== 'pending_approval') {
      return res.status(404).json({ success: false, message: 'Pending pairing request not found' });
    }

    session.status = 'rejected';
    session.approvedBy = req.auth.id;
    await session.save();

    await logActivity({
      category: 'pairing',
      action: 'DEVICE_PAIRING_REJECTED',
      description: `Rejected pairing request from "${session.requestedDevice?.name || 'Unknown'}"`,
      actorId: req.auth.id,
      actorName: req.auth.name,
      status: 'warning',
    });

    if (global.io && session.requestedDevice?.deviceId) {
      global.io.to(session.requestedDevice.deviceId).emit('pairing:rejected', {
        sessionId: session._id,
        reason: 'Rejected by administrator',
      });
    }

    return res.json({ success: true, message: 'Pairing request rejected' });
  } catch (err) {
    return next(err);
  }
};

exports.getPairingStatus = async (req, res, next) => {
  try {
    await expireOldSessions();
    const session = await PairingSession.findById(req.params.sessionId)
      .populate('pairedDeviceId')
      .lean();

    if (!session) {
      return res.status(404).json({ success: false, message: 'Pairing session not found' });
    }

    if (session.status === 'used' && session.pairedDeviceId) {
      const dev = session.pairedDeviceId;
      if (req.query.deviceId && req.query.deviceId !== dev.deviceId) {
        return res.status(403).json({ success: false, message: 'Device mismatch' });
      }
      const token = jwt.sign(
        {
          id: dev._id.toString(),
          deviceId: dev.deviceId,
          name: dev.name,
          userId: dev.userId ? dev.userId.toString() : null,
          role: 'user',
          type: 'device',
        },
        config.jwtSecret,
        { expiresIn: '30d' }
      );
      return res.json({ success: true, status: 'approved', device: dev, token });
    }

    return res.json({ success: true, status: session.status });
  } catch (err) {
    return next(err);
  }
};
