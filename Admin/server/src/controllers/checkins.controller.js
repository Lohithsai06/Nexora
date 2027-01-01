const { v4: uuidv4 } = require('uuid');
const CheckIn = require('../models/CheckIn');
const LatestLocation = require('../models/LatestLocation');
const Operation = require('../models/Operation');
const User = require('../models/User');
const Admin = require('../models/Admin');
const { logActivity, createNotification } = require('../services/activity.service');

const VALID_TYPES = new Set(['safe', 'need_assistance', 'returning_to_base', 'at_checkpoint']);

exports.createCheckIn = async (req, res, next) => {
  try {
    const userId = req.auth?.userId || req.auth?.id || '';
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authenticated user required' });
    }

    const user = await User.findById(userId).select('name username').lean().catch(() => null);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authenticated user account not found' });
    }
    const userName = user.name || user.username || 'Field Operator';

    const {
      checkInId: rawCheckInId = '',
      type = 'safe',
      note = '',
      operationId = '',
      teamId = '',
      deviceId = '',
      latitude = null,
      longitude = null,
      accuracy = null,
      clientTimestamp = null,
    } = req.body;

    if (!VALID_TYPES.has(type)) {
      return res.status(400).json({ success: false, message: 'Invalid operational status type' });
    }

    let operationName = '';
    let operationMemberIds = [];
    if (operationId) {
      const op = await Operation.findOne({ operationId }).select('operationId name memberIds status isArchived').lean();
      if (!op) {
        return res.status(404).json({ success: false, message: 'Operation not found' });
      }
      if (op.isArchived) {
        return res.status(410).json({ success: false, message: 'Operation has been deleted or archived' });
      }
      const isAssigned = (op.memberIds || []).map(String).includes(String(userId));
      if (!isAssigned) {
        return res.status(403).json({ success: false, message: 'User is not assigned to this operation' });
      }
      operationName = op.name || '';
      operationMemberIds = (op.memberIds || []).map(String);
    }

    const cleanCheckInId = String(rawCheckInId || '').trim() || `chk_${uuidv4().slice(0, 8)}`;
    const existing = await CheckIn.findOne({ checkInId: cleanCheckInId }).lean();
    if (existing) {
      if (String(existing.userId) !== String(userId)) {
        return res.status(409).json({ success: false, message: 'Duplicate checkInId conflict' });
      }
      return res.status(200).json({ success: true, checkIn: existing, duplicate: true });
    }

    const now = new Date();
    const parsedClientTs = clientTimestamp ? new Date(clientTimestamp) : null;
    const validClientTs = parsedClientTs && !Number.isNaN(parsedClientTs.getTime()) ? parsedClientTs : now;
    const resolvedDeviceId = String(req.auth?.deviceId || deviceId || '');

    const checkIn = await CheckIn.create({
      checkInId: cleanCheckInId,
      userId: String(userId),
      userName,
      deviceId: resolvedDeviceId,
      operationId: String(operationId || ''),
      operationName,
      teamId: String(teamId || ''),
      type,
      note: String(note || ''),
      latitude: latitude != null ? Number(latitude) : null,
      longitude: longitude != null ? Number(longitude) : null,
      accuracy: accuracy != null ? Number(accuracy) : null,
      clientTimestamp: validClientTs,
      createdAt: validClientTs,
    });

    await LatestLocation.findOneAndUpdate(
      { userId: String(userId) },
      {
        $set: {
          userId: String(userId),
          lastCheckInAt: validClientTs,
          lastCheckInType: type,
          checkInOverdue: false,
          lastCommunicationAt: now,
          connectionState: 'connected',
          ...(latitude != null && longitude != null
            ? {
                latitude: Number(latitude),
                longitude: Number(longitude),
                accuracy: accuracy != null ? Number(accuracy) : null,
                capturedAt: validClientTs,
                receivedAt: now,
                locationStatus: 'live',
              }
            : {}),
        },
      },
      { upsert: true }
    );

    const payload = checkIn.toObject();
    if (global.io) {
      global.io.to('admin').emit('checkin:created', payload);
      if (operationId) {
        global.io.to(`op_${operationId}`).emit('checkin:created', payload);
      }
      if (type === 'need_assistance') {
        for (const mid of operationMemberIds) {
          if (mid !== String(userId)) {
            global.io.to(mid).emit('checkin:created', payload);
          }
        }
      }
    }

    if (type === 'need_assistance') {
      const coordText =
        latitude != null && longitude != null
          ? ` (${Number(latitude).toFixed(5)}, ${Number(longitude).toFixed(5)})`
          : '';
      await createNotification({
        type: 'checkin',
        title: `Assistance Requested: ${userName}`,
        body: `${operationName || 'Field Operation'}${coordText}`,
        metadata: {
          checkInId: checkIn.checkInId,
          operationId: checkIn.operationId,
          operationName,
          userId: String(userId),
          userName,
          type,
        },
      });
    }

    await logActivity({
      category: 'checkin',
      action: 'FIELD_CHECKIN',
      description: `${userName} updated status: ${type.replace(/_/g, ' ')}${operationName ? ` (${operationName})` : ''}`,
      actorId: String(userId),
      actorName: userName,
      status: type === 'need_assistance' ? 'warning' : 'success',
      metadata: { checkInId: checkIn.checkInId, operationId, type },
    });

    return res.status(201).json({ success: true, checkIn: payload });
  } catch (err) {
    return next(err);
  }
};

exports.acknowledgeCheckIn = async (req, res, next) => {
  try {
    const { checkInId } = req.params;
    const adminId = req.auth?.id || req.auth?.userId || '';
    const admin = adminId ? await Admin.findById(adminId).select('name email').lean().catch(() => null) : null;
    const adminName = admin?.name || req.auth?.name || 'Admin';

    const existing = await CheckIn.findOne({ checkInId });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Status record not found' });
    }

    if (!existing.acknowledgedAt) {
      existing.acknowledgedAt = new Date();
      existing.acknowledgedBy = String(adminId);
      existing.acknowledgedByName = adminName;
      await existing.save();
    }

    const payload = existing.toObject();
    if (global.io) {
      global.io.to('admin').emit('checkin:acknowledged', payload);
      if (existing.operationId) {
        global.io.to(`op_${existing.operationId}`).emit('checkin:acknowledged', payload);
        const op = await Operation.findOne({ operationId: existing.operationId }).select('memberIds').lean().catch(() => null);
        for (const mid of op?.memberIds || []) {
          global.io.to(String(mid)).emit('checkin:acknowledged', payload);
        }
      }
    }

    await logActivity({
      category: 'checkin',
      action: 'ASSISTANCE_ACKNOWLEDGED',
      description: `${adminName} acknowledged assistance request from ${existing.userName}${existing.operationName ? ` (${existing.operationName})` : ''}`,
      actorId: String(adminId),
      actorName: adminName,
      status: 'info',
      metadata: {
        checkInId: existing.checkInId,
        operationId: existing.operationId,
        operatorId: existing.userId,
        operatorName: existing.userName,
      },
    });

    return res.json({ success: true, checkIn: payload });
  } catch (err) {
    return next(err);
  }
};

exports.listCheckIns = async (req, res, next) => {
  try {
    const isAdmin = req.auth?.type === 'admin' || req.auth?.role === 'admin' || req.auth?.role === 'superadmin';
    const currentUserId = req.auth?.userId || req.auth?.id || '';
    const { operationId = '', userId = '', limit = '200' } = req.query;

    const query = {};
    if (operationId) query.operationId = String(operationId);
    if (userId) query.userId = String(userId);
    if (!isAdmin) {
      const myOps = await Operation.find({ status: 'active', memberIds: currentUserId }).select('operationId').lean();
      const opIds = myOps.map((o) => o.operationId);
      query.$or = [{ userId: currentUserId }, ...(opIds.length ? [{ operationId: { $in: opIds } }] : [])];
    }

    const maxLimit = Math.min(500, Math.max(1, parseInt(limit, 10) || 200));
    const checkIns = await CheckIn.find(query).sort({ createdAt: -1 }).limit(maxLimit).lean();
    return res.json({ success: true, checkIns });
  } catch (err) {
    return next(err);
  }
};
