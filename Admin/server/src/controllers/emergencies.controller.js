const { v4: uuidv4 } = require('uuid');
const Emergency = require('../models/Emergency');
const Operation = require('../models/Operation');
const OperationTeam = require('../models/OperationTeam');
const LocationRecord = require('../models/LocationRecord');
const LatestLocation = require('../models/LatestLocation');
const User = require('../models/User');
const { logActivity, createNotification } = require('../services/activity.service');

exports.triggerSos = async (req, res, next) => {
  try {
    const userId = req.auth?.userId || req.auth?.id || '';
    const deviceId = req.auth?.deviceId || req.body.deviceId || '';
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authenticated user required' });
    }

    const emergencyId = req.body.emergencyId ? String(req.body.emergencyId) : `sos_${uuidv4().slice(0, 10)}`;

    // Idempotent check for offline SOS retries
    const existing = await Emergency.findOne({ emergencyId }).lean();
    if (existing) {
      return res.json({ success: true, emergency: existing, deduplicated: true });
    }

    const [user, activeOp] = await Promise.all([
      User.findById(userId).select('name username').lean().catch(() => null),
      req.body.operationId
        ? Operation.findOne({ operationId: req.body.operationId }).lean()
        : Operation.findOne({ status: 'active', memberIds: userId }).lean(),
    ]);

    const team = activeOp
      ? await OperationTeam.findOne({ operationId: activeOp.operationId, memberIds: userId }).lean()
      : null;

    const userName = user?.name || user?.username || req.auth?.name || 'Field Operator';
    const lat = req.body.latitude != null ? Number(req.body.latitude) : null;
    const lng = req.body.longitude != null ? Number(req.body.longitude) : null;
    const accuracy = req.body.accuracy != null ? Number(req.body.accuracy) : null;
    const locationCapturedAt = req.body.locationCapturedAt ? new Date(req.body.locationCapturedAt) : null;
    const createdAt = req.body.createdAt ? new Date(req.body.createdAt) : new Date();
    const deliveredAt = new Date();

    const emergency = await Emergency.create({
      emergencyId,
      userId,
      userName,
      deviceId,
      operationId: activeOp?.operationId || String(req.body.operationId || ''),
      operationName: activeOp?.name || '',
      teamId: team?.teamId || String(req.body.teamId || ''),
      teamName: team?.name || '',
      latitude: lat,
      longitude: lng,
      accuracy,
      locationCapturedAt,
      batteryLevel: req.body.batteryLevel != null ? Number(req.body.batteryLevel) : null,
      lastCommunicationAt: req.body.lastCommunicationAt ? new Date(req.body.lastCommunicationAt) : deliveredAt,
      createdAt,
      deliveredAt,
      status: 'delivered',
      notes: String(req.body.notes || ''),
      auditTrail: [
        {
          action: 'SOS_TRIGGERED',
          actorId: userId,
          actorName: userName,
          note: 'SOS received by central server',
          timestamp: deliveredAt,
        },
      ],
    });

    if (lat != null && lng != null) {
      await LocationRecord.updateOne(
        { locationId: `loc_${emergencyId}` },
        {
          $setOnInsert: {
            locationId: `loc_${emergencyId}`,
            userId,
            deviceId,
            operationId: emergency.operationId,
            teamId: emergency.teamId,
            latitude: lat,
            longitude: lng,
            accuracy,
            batteryLevel: emergency.batteryLevel,
            capturedAt: locationCapturedAt || createdAt,
            receivedAt: deliveredAt,
            source: 'sos',
          },
        },
        { upsert: true }
      );
      await LatestLocation.findOneAndUpdate(
        { userId },
        {
          $set: {
            userId,
            deviceId,
            operationId: emergency.operationId,
            teamId: emergency.teamId,
            latitude: lat,
            longitude: lng,
            accuracy,
            batteryLevel: emergency.batteryLevel,
            capturedAt: locationCapturedAt || createdAt,
            receivedAt: deliveredAt,
            lastCommunicationAt: deliveredAt,
            connectionState: 'connected',
            locationStatus: 'live',
          },
        },
        { upsert: true }
      );
    }

    const payload = emergency.toObject();
    if (global.io) {
      global.io.to('admin').emit('emergency:created', payload);
      if (activeOp) {
        for (const mid of activeOp.memberIds || []) {
          if (mid !== userId) {
            global.io.to(mid).emit('emergency:created', payload);
          }
        }
      } else {
        // When no specific operation is assigned, alert all connected authenticated peers
        global.io.emit('emergency:created', payload);
      }
      global.io.to(userId).emit('emergency:delivered', payload);
    }

    await createNotification({
      type: 'emergency',
      title: `SOS EMERGENCY: ${userName}`,
      message: `${userName}${activeOp ? ` (${activeOp.name})` : ''} triggered an SOS alert`,
      recipientId: 'admin',
      metadata: { emergencyId, userId, operationId: emergency.operationId },
    });

    await logActivity({
      category: 'emergency',
      action: 'SOS_DELIVERED',
      description: `SOS alert received from ${userName}${activeOp ? ` in ${activeOp.name}` : ''}`,
      actorId: userId,
      actorName: userName,
      status: 'error',
      metadata: { emergencyId, lat, lng, accuracy },
    });

    return res.status(201).json({ success: true, emergency: payload });
  } catch (err) {
    return next(err);
  }
};

exports.cancelSos = async (req, res, next) => {
  try {
    const { emergencyId } = req.params;
    const isAdmin = req.auth?.type === 'admin' || req.auth?.role === 'admin' || req.auth?.role === 'superadmin';
    const actorId = req.auth?.userId || req.auth?.id || '';
    const actorName = req.auth?.name || 'User';

    const existing = await Emergency.findOne({ emergencyId });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Emergency not found' });
    }
    if (!isAdmin && existing.userId !== actorId) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    const now = new Date();
    existing.status = 'cancelled';
    existing.cancelledBy = actorId;
    existing.cancelledAt = now;
    existing.auditTrail.push({
      action: 'SOS_CANCELLED',
      actorId,
      actorName,
      note: String(req.body?.note || 'Cancelled by operator'),
      timestamp: now,
    });
    await existing.save();

    const payload = existing.toObject();
    if (global.io) {
      global.io.to('admin').emit('emergency:cancelled', payload);
      global.io.to(existing.userId).emit('emergency:cancelled', payload);
      if (existing.operationId) {
        const op = await Operation.findOne({ operationId: existing.operationId }).select('memberIds').lean();
        for (const mid of op?.memberIds || []) {
          global.io.to(mid).emit('emergency:cancelled', payload);
        }
      }
    }

    await logActivity({
      category: 'emergency',
      action: 'SOS_CANCELLED',
      description: `SOS ${emergencyId} cancelled by ${actorName}`,
      actorId,
      actorName,
      status: 'warning',
      metadata: { emergencyId },
    });

    return res.json({ success: true, emergency: payload });
  } catch (err) {
    return next(err);
  }
};

exports.listEmergencies = async (req, res, next) => {
  try {
    const isAdmin = req.auth?.type === 'admin' || req.auth?.role === 'admin' || req.auth?.role === 'superadmin';
    const userId = req.auth?.userId || req.auth?.id || '';
    const { status = 'all' } = req.query;

    const query = {};
    if (status && status !== 'all') {
      query.status = status;
    }

    if (!isAdmin) {
      const myOps = await Operation.find({ status: 'active', memberIds: userId }).select('operationId').lean();
      const opIds = myOps.map((o) => o.operationId);
      query.$or = [{ userId }, ...(opIds.length ? [{ operationId: { $in: opIds } }] : [])];
    }

    const emergencies = await Emergency.find(query).sort({ createdAt: -1 }).limit(100).lean();
    return res.json({ success: true, emergencies });
  } catch (err) {
    return next(err);
  }
};

exports.adminActionEmergency = async (req, res, next) => {
  try {
    const { emergencyId } = req.params;
    const { action, note = '', responderId = '', responderName = '' } = req.body;
    const adminId = req.auth.id;
    const adminName = req.auth.name || 'Admin';

    const doc = await Emergency.findOne({ emergencyId });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Emergency not found' });
    }

    const now = new Date();
    if (action === 'acknowledge') {
      if (doc.status === 'delivered') doc.status = 'acknowledged';
      doc.acknowledgedBy = adminId;
      doc.acknowledgedByName = adminName;
      doc.acknowledgedAt = now;
      doc.auditTrail.push({ action: 'ACKNOWLEDGED', actorId: adminId, actorName: adminName, note, timestamp: now });
    } else if (action === 'assign') {
      doc.status = 'response_assigned';
      doc.assignedResponderId = responderId;
      doc.assignedResponderName = responderName || 'Assigned Team';
      doc.assignedAt = now;
      doc.auditTrail.push({
        action: 'RESPONSE_ASSIGNED',
        actorId: adminId,
        actorName: adminName,
        note: note || `Assigned to ${doc.assignedResponderName}`,
        timestamp: now,
      });
    } else if (action === 'resolve') {
      doc.status = 'resolved';
      doc.resolvedBy = adminId;
      doc.resolvedByName = adminName;
      doc.resolvedAt = now;
      doc.auditTrail.push({ action: 'RESOLVED', actorId: adminId, actorName: adminName, note, timestamp: now });
    } else if (action === 'note') {
      doc.auditTrail.push({ action: 'NOTE_ADDED', actorId: adminId, actorName: adminName, note, timestamp: now });
    } else {
      return res.status(400).json({ success: false, message: 'Invalid emergency action' });
    }

    if (note) doc.notes = note;
    await doc.save();

    const payload = doc.toObject();
    if (global.io) {
      global.io.to('admin').emit('emergency:updated', payload);
      global.io.to(doc.userId).emit('emergency:updated', payload);
      if (doc.operationId) {
        const op = await Operation.findOne({ operationId: doc.operationId }).select('memberIds').lean().catch(() => null);
        for (const mid of op?.memberIds || []) {
          global.io.to(String(mid)).emit('emergency:updated', payload);
        }
      } else {
        global.io.emit('emergency:updated', payload);
      }
    }

    await logActivity({
      category: 'emergency',
      action: `SOS_${String(action).toUpperCase()}`,
      description: `Admin ${adminName} performed ${action} on SOS ${emergencyId}`,
      actorId: adminId,
      actorName: adminName,
      status: action === 'resolve' ? 'success' : 'info',
      metadata: { emergencyId },
    });

    return res.json({ success: true, emergency: payload });
  } catch (err) {
    return next(err);
  }
};
