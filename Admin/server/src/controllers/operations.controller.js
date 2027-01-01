const { v4: uuidv4 } = require('uuid');
const Operation = require('../models/Operation');
const OperationTeam = require('../models/OperationTeam');
const User = require('../models/User');
const LatestLocation = require('../models/LatestLocation');
const CheckIn = require('../models/CheckIn');
const { logActivity, createNotification } = require('../services/activity.service');

exports.listOperations = async (req, res, next) => {
  try {
    const isAdmin = req.auth?.type === 'admin' || req.auth?.role === 'admin' || req.auth?.role === 'superadmin';
    const userId = req.auth?.userId || req.auth?.id || '';
    const query = isAdmin ? { isArchived: { $ne: true } } : { isArchived: { $ne: true }, memberIds: userId };

    const [operations, teams, users, latestLocations, recentCheckIns] = await Promise.all([
      Operation.find(query).sort({ updatedAt: -1 }).lean(),
      OperationTeam.find().lean(),
      isAdmin ? User.find({ isActive: true }).select('_id name username status lastSeen').lean() : Promise.resolve([]),
      isAdmin ? LatestLocation.find().lean() : Promise.resolve([]),
      isAdmin ? CheckIn.find().sort({ createdAt: -1 }).limit(400).lean() : Promise.resolve([]),
    ]);

    const teamsByOp = new Map();
    for (const t of teams) {
      if (!teamsByOp.has(t.operationId)) teamsByOp.set(t.operationId, []);
      teamsByOp.get(t.operationId).push(t);
    }

    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const latestLocMap = new Map(latestLocations.map((l) => [String(l.userId), l]));
    const checkInsByOp = new Map();
    for (const c of recentCheckIns) {
      if (!c.operationId) continue;
      if (!checkInsByOp.has(c.operationId)) checkInsByOp.set(c.operationId, []);
      checkInsByOp.get(c.operationId).push(c);
    }

    const enriched = operations.map((op) => {
      const opCheckIns = checkInsByOp.get(op.operationId) || [];
      const latestCheckInByUser = new Map();
      for (const c of opCheckIns) {
        const uid = String(c.userId);
        if (!latestCheckInByUser.has(uid)) {
          latestCheckInByUser.set(uid, c);
        }
      }

      const memberStatuses = (op.memberIds || []).map((mid) => {
        const uid = String(mid);
        const u = userMap.get(uid);
        const loc = latestLocMap.get(uid);
        const latestChk = latestCheckInByUser.get(uid);
        return {
          userId: uid,
          name: u?.name || u?.username || latestChk?.userName || 'Field Operator',
          username: u?.username || '',
          connectionState: u?.status === 'online' || loc?.connectionState === 'connected' ? 'connected' : 'disconnected',
          currentStatus: latestChk?.type || '',
          lastStatusAt: latestChk?.createdAt || null,
          lastCheckInId: latestChk?.checkInId || '',
          acknowledgedAt: latestChk?.acknowledgedAt || null,
          acknowledgedByName: latestChk?.acknowledgedByName || '',
          latitude: loc?.latitude ?? latestChk?.latitude ?? null,
          longitude: loc?.longitude ?? latestChk?.longitude ?? null,
          accuracy: loc?.accuracy ?? latestChk?.accuracy ?? null,
          locationStatus: loc?.locationStatus || 'no_gps',
        };
      });

      return {
        ...op,
        teams: teamsByOp.get(op.operationId) || [],
        memberStatuses,
        checkIns: opCheckIns,
      };
    });

    return res.json({ success: true, operations: enriched });
  } catch (err) {
    return next(err);
  }
};

exports.getMyActiveOperation = async (req, res, next) => {
  try {
    const userId = req.auth?.userId || req.auth?.id || '';
    if (!userId) {
      return res.json({ success: true, operation: null, team: null, members: [] });
    }

    const op = await Operation.findOne({ status: 'active', isArchived: { $ne: true }, memberIds: userId })
      .sort({ updatedAt: -1 })
      .lean();

    if (!op) {
      return res.json({ success: true, operation: null, team: null, members: [] });
    }

    const [teams, members] = await Promise.all([
      OperationTeam.find({ operationId: op.operationId }).lean(),
      User.find({ _id: { $in: op.memberIds || [] }, isActive: true })
        .select('_id name username status lastSeen')
        .lean(),
    ]);

    const myTeam = teams.find((t) => (t.memberIds || []).includes(userId)) || null;

    return res.json({
      success: true,
      operation: { ...op, teams },
      team: myTeam,
      members: members.map((m) => ({
        id: m._id.toString(),
        name: m.name || m.username,
        username: m.username,
        status: m.status,
        lastSeen: m.lastSeen,
      })),
    });
  } catch (err) {
    return next(err);
  }
};

exports.createOperation = async (req, res, next) => {
  try {
    const {
      name,
      description = '',
      type = 'other',
      status = 'planned',
      startAt = null,
      endAt = null,
      baseStation = {},
      boundary = [],
      sectors = [],
      checkpoints = [],
      plannedRoutes = [],
      memberIds = [],
      trackingPolicy = {},
      checkInPolicy = {},
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Operation name is required' });
    }

    const operationId = `op_${uuidv4().slice(0, 8)}`;
    const op = await Operation.create({
      operationId,
      name: String(name).trim(),
      description: String(description || ''),
      type,
      status,
      startAt: startAt ? new Date(startAt) : new Date(),
      endAt: endAt ? new Date(endAt) : null,
      adminId: req.auth.id,
      baseStation,
      boundary,
      sectors,
      checkpoints,
      plannedRoutes,
      memberIds: [...new Set((memberIds || []).map(String))],
      trackingPolicy: {
        minIntervalSeconds: Number(trackingPolicy.minIntervalSeconds) || 20,
        minDistanceMeters: Number(trackingPolicy.minDistanceMeters) || 15,
        backgroundEnabled: trackingPolicy.backgroundEnabled !== false,
      },
      checkInPolicy: {
        expectedIntervalMinutes: Number(checkInPolicy.expectedIntervalMinutes) || 15,
        graceMinutes: Number(checkInPolicy.graceMinutes) || 5,
      },
    });

    const payload = op.toObject();
    if (global.io) {
      global.io.to('admin').emit('operation:created', payload);
      for (const uid of payload.memberIds) {
        global.io.to(uid).emit('operation:updated', payload);
      }
    }

    await logActivity({
      category: 'operation',
      action: 'OPERATION_CREATED',
      description: `Created operation "${op.name}" (${op.status})`,
      actorId: req.auth.id,
      actorName: req.auth.name || 'Admin',
      status: 'success',
      metadata: { operationId },
    });

    return res.status(201).json({ success: true, operation: { ...payload, teams: [] } });
  } catch (err) {
    return next(err);
  }
};

exports.updateOperation = async (req, res, next) => {
  try {
    const { operationId } = req.params;
    const allowed = [
      'name',
      'description',
      'type',
      'status',
      'startAt',
      'endAt',
      'baseStation',
      'boundary',
      'sectors',
      'checkpoints',
      'plannedRoutes',
      'memberIds',
      'trackingPolicy',
      'checkInPolicy',
    ];
    const updates = {};
    for (const k of allowed) {
      if (req.body[k] !== undefined) updates[k] = req.body[k];
    }
    if (Array.isArray(updates.memberIds)) {
      updates.memberIds = [...new Set(updates.memberIds.map(String))];
    }

    const op = await Operation.findOneAndUpdate(
      { operationId },
      { $set: updates },
      { new: true }
    ).lean();

    if (!op) {
      return res.status(404).json({ success: false, message: 'Operation not found' });
    }

    const teams = await OperationTeam.find({ operationId }).lean();
    const enriched = { ...op, teams };

    if (global.io) {
      global.io.to('admin').emit('operation:updated', enriched);
      if (op.status === 'active') {
        global.io.to(`op_${operationId}`).emit('operation:activated', enriched);
      } else if (op.status === 'completed') {
        global.io.to(`op_${operationId}`).emit('operation:completed', enriched);
      }
      for (const uid of op.memberIds || []) {
        global.io.to(uid).emit('operation:updated', enriched);
      }
    }

    await logActivity({
      category: 'operation',
      action: 'OPERATION_UPDATED',
      description: `Updated operation "${op.name}" (status: ${op.status})`,
      actorId: req.auth.id,
      actorName: req.auth.name || 'Admin',
      status: 'info',
      metadata: { operationId, status: op.status },
    });

    return res.json({ success: true, operation: enriched });
  } catch (err) {
    return next(err);
  }
};

exports.createTeam = async (req, res, next) => {
  try {
    const { operationId } = req.params;
    const { name, leaderId = '', memberIds = [], assignedSector = '', color = '#16A34A' } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Team name is required' });
    }

    const op = await Operation.findOne({ operationId });
    if (!op) {
      return res.status(404).json({ success: false, message: 'Operation not found' });
    }

    const cleanMembers = [...new Set((memberIds || []).map(String))];
    const team = await OperationTeam.create({
      teamId: `team_${uuidv4().slice(0, 8)}`,
      operationId,
      name: String(name).trim(),
      leaderId: String(leaderId || ''),
      memberIds: cleanMembers,
      assignedSector: String(assignedSector || ''),
      color,
    });

    // Ensure team members are also in operation.memberIds
    if (cleanMembers.length > 0) {
      await Operation.updateOne(
        { operationId },
        { $addToSet: { memberIds: { $each: cleanMembers } } }
      );
    }

    const payload = team.toObject();
    if (global.io) {
      global.io.to('admin').emit('operation:team-updated', payload);
      for (const uid of cleanMembers) {
        global.io.to(uid).emit('operation:team-updated', payload);
      }
    }

    return res.status(201).json({ success: true, team: payload });
  } catch (err) {
    return next(err);
  }
};

exports.updateTeam = async (req, res, next) => {
  try {
    const { operationId, teamId } = req.params;
    const updates = {};
    for (const k of ['name', 'leaderId', 'memberIds', 'assignedSector', 'color']) {
      if (req.body[k] !== undefined) updates[k] = req.body[k];
    }
    if (Array.isArray(updates.memberIds)) {
      updates.memberIds = [...new Set(updates.memberIds.map(String))];
      await Operation.updateOne(
        { operationId },
        { $addToSet: { memberIds: { $each: updates.memberIds } } }
      );
    }

    const team = await OperationTeam.findOneAndUpdate(
      { operationId, teamId },
      { $set: updates },
      { new: true }
    ).lean();

    if (!team) {
      return res.status(404).json({ success: false, message: 'Team not found' });
    }

    if (global.io) {
      global.io.to('admin').emit('operation:team-updated', team);
      for (const uid of team.memberIds || []) {
        global.io.to(uid).emit('operation:team-updated', team);
      }
    }

    return res.json({ success: true, team });
  } catch (err) {
    return next(err);
  }
};

exports.deleteTeam = async (req, res, next) => {
  try {
    const { operationId, teamId } = req.params;
    const deleted = await OperationTeam.findOneAndDelete({ operationId, teamId }).lean();
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Team not found' });
    }
    if (global.io) {
      global.io.to('admin').emit('operation:team-updated', { operationId, teamId, deleted: true });
    }
    return res.json({ success: true });
  } catch (err) {
    return next(err);
  }
};

exports.deleteOperation = async (req, res, next) => {
  try {
    const { operationId } = req.params;
    const now = new Date();
    const existing = await Operation.findOne({ operationId, isArchived: { $ne: true } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Operation not found' });
    }

    existing.isArchived = true;
    existing.archivedAt = now;
    existing.archivedBy = String(req.auth?.id || '');
    if (existing.status === 'active') {
      existing.status = 'completed';
    }
    await existing.save();

    const payload = { operationId, deleted: true, archived: true, name: existing.name };
    if (global.io) {
      global.io.to('admin').emit('operation:deleted', payload);
      global.io.to('admin').emit('operation:updated', payload);
      global.io.to(`op_${operationId}`).emit('operation:deleted', payload);
      for (const uid of existing.memberIds || []) {
        global.io.to(String(uid)).emit('operation:deleted', payload);
        global.io.to(String(uid)).emit('operation:updated', payload);
      }
    }

    await logActivity({
      category: 'operation',
      action: 'OPERATION_DELETED',
      description: `Archived/deleted operation "${existing.name}" (audit & emergency history preserved)`,
      actorId: req.auth.id,
      actorName: req.auth.name || 'Admin',
      status: 'warning',
      metadata: { operationId, preservedAuditHistory: true },
    });

    return res.json({ success: true, archived: true, operationId });
  } catch (err) {
    return next(err);
  }
};
