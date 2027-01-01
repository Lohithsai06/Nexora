const { v4: uuidv4 } = require('uuid');
const LocationRecord = require('../models/LocationRecord');
const LatestLocation = require('../models/LatestLocation');
const Operation = require('../models/Operation');
const OperationTeam = require('../models/OperationTeam');
const Emergency = require('../models/Emergency');
const User = require('../models/User');
const Admin = require('../models/Admin');
const Device = require('../models/Device');
const ServerSettings = require('../models/ServerSettings');

function isValidCoord(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

async function upsertLocationPoint(userId, deviceId, point, sourceOverride) {
  const lat = Number(point.latitude);
  const lng = Number(point.longitude);
  if (!isValidCoord(lat, lng)) return null;

  const locationId = point.locationId ? String(point.locationId) : uuidv4();
  const capturedAt = point.capturedAt ? new Date(point.capturedAt) : new Date();
  const receivedAt = new Date();
  const operationId = String(point.operationId || '');
  const teamId = String(point.teamId || '');

  // Verify operation membership if operationId is provided
  if (operationId) {
    const op = await Operation.findOne({ operationId }).select('memberIds status').lean();
    if (!op || !(op.memberIds || []).includes(userId)) {
      return null;
    }
  }

  const recordDoc = {
    locationId,
    userId,
    deviceId: String(deviceId || point.deviceId || ''),
    operationId,
    teamId,
    latitude: lat,
    longitude: lng,
    accuracy: point.accuracy != null ? Number(point.accuracy) : null,
    altitude: point.altitude != null ? Number(point.altitude) : null,
    speed: point.speed != null ? Number(point.speed) : null,
    heading: point.heading != null ? Number(point.heading) : null,
    batteryLevel: point.batteryLevel != null ? Number(point.batteryLevel) : null,
    capturedAt,
    receivedAt,
    source: sourceOverride || point.source || 'live',
    syncStatus: 'synced',
  };

  await LocationRecord.updateOne(
    { locationId },
    { $setOnInsert: recordDoc },
    { upsert: true }
  );

  // Update LatestLocation only if this capturedAt is >= existing capturedAt
  const existingLatest = await LatestLocation.findOne({ userId }).lean();
  const shouldUpdateLatest =
    !existingLatest ||
    !existingLatest.capturedAt ||
    capturedAt.getTime() >= new Date(existingLatest.capturedAt).getTime();

  let latestDoc = existingLatest;
  if (shouldUpdateLatest) {
    latestDoc = await LatestLocation.findOneAndUpdate(
      { userId },
      {
        $set: {
          userId,
          deviceId: recordDoc.deviceId,
          operationId,
          teamId,
          latitude: lat,
          longitude: lng,
          accuracy: recordDoc.accuracy,
          altitude: recordDoc.altitude,
          speed: recordDoc.speed,
          heading: recordDoc.heading,
          batteryLevel: recordDoc.batteryLevel,
          capturedAt,
          receivedAt,
          lastCommunicationAt: receivedAt,
          connectionState: 'connected',
          locationStatus: 'live',
        },
      },
      { upsert: true, new: true }
    ).lean();
  } else {
    await LatestLocation.updateOne(
      { userId },
      { $set: { lastCommunicationAt: receivedAt, connectionState: 'connected' } }
    );
  }

  return { locationId, latestDoc, recordDoc };
}

exports.postLocationUpdate = async (req, res, next) => {
  try {
    const userId = req.auth?.userId || req.auth?.id || '';
    const deviceId = req.auth?.deviceId || req.body.deviceId || '';
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authenticated user required' });
    }

    const result = await upsertLocationPoint(userId, deviceId, req.body, 'live');
    if (!result) {
      return res.status(400).json({ success: false, message: 'Invalid coordinates or unauthorized operation' });
    }

    if (global.io && result.latestDoc) {
      if (result.latestDoc.operationId) {
        global.io.to('admin').emit('location:latest', result.latestDoc);
        global.io.to(`op_${result.latestDoc.operationId}`).emit('location:latest', result.latestDoc);
      } else {
        global.io.emit('location:latest', result.latestDoc);
      }
    }

    return res.json({ success: true, locationId: result.locationId, latest: result.latestDoc });
  } catch (err) {
    return next(err);
  }
};

exports.postLocationBatch = async (req, res, next) => {
  try {
    const userId = req.auth?.userId || req.auth?.id || '';
    const deviceId = req.auth?.deviceId || '';
    const items = Array.isArray(req.body?.locations) ? req.body.locations.slice(0, 200) : [];

    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authenticated user required' });
    }

    const syncedIds = [];
    let newestLatest = null;

    for (const item of items) {
      const result = await upsertLocationPoint(userId, deviceId || item.deviceId, item, 'offline_sync');
      if (result) {
        syncedIds.push(result.locationId);
        newestLatest = result.latestDoc;
      }
    }

    if (global.io && newestLatest) {
      if (newestLatest.operationId) {
        global.io.to('admin').emit('location:latest', newestLatest);
        global.io.to(`op_${newestLatest.operationId}`).emit('location:latest', newestLatest);
      } else {
        global.io.emit('location:latest', newestLatest);
      }
    }

    return res.json({ success: true, syncedIds, count: syncedIds.length });
  } catch (err) {
    return next(err);
  }
};

exports.getLiveLocations = async (req, res, next) => {
  try {
    const isAdmin = req.auth?.type === 'admin' || req.auth?.role === 'admin' || req.auth?.role === 'superadmin';
    const viewerId = req.auth?.userId || req.auth?.id || '';
    const { operationId = '', teamId = '' } = req.query;

    let targetOperations = [];
    if (isAdmin) {
      targetOperations = operationId
        ? await Operation.find({ operationId }).lean()
        : await Operation.find({ status: 'active' }).lean();
    } else {
      targetOperations = await Operation.find({
        status: 'active',
        memberIds: viewerId,
        ...(operationId ? { operationId } : {}),
      }).lean();
    }

    const allowedMemberIds = new Set();
    const opByMember = new Map();
    for (const op of targetOperations) {
      for (const mid of op.memberIds || []) {
        allowedMemberIds.add(mid);
        opByMember.set(mid, op);
      }
    }
    if (!isAdmin && viewerId) {
      allowedMemberIds.add(viewerId);
    }

    const opIds = targetOperations.map((o) => o.operationId);
    const scopeToOperation = allowedMemberIds.size > 0 && targetOperations.length > 0;
    const [users, devices, latestList, teams, activeEmergencies] = await Promise.all([
      scopeToOperation
        ? User.find({ _id: { $in: [...allowedMemberIds] }, isActive: true }).select('-passwordHash').lean()
        : User.find({ isActive: true }).select('-passwordHash').lean(),
      Device.find({ isRevoked: false }).select('deviceId name userId status lastActive').lean(),
      LatestLocation.find(
        scopeToOperation
          ? { userId: { $in: [...allowedMemberIds] } }
          : {}
      ).lean(),
      OperationTeam.find(opIds.length ? { operationId: { $in: opIds } } : {}).lean(),
      Emergency.find({ status: { $in: ['delivered', 'acknowledged', 'response_assigned'] } }).lean(),
    ]);

    const latestMap = new Map(latestList.map((l) => [l.userId, l]));
    const deviceMap = new Map();
    for (const d of devices) {
      if (d.userId) deviceMap.set(d.userId.toString(), d);
    }
    const teamByMember = new Map();
    for (const t of teams) {
      for (const mid of t.memberIds || []) {
        teamByMember.set(mid, t);
      }
    }
    const emergencyByUser = new Map();
    for (const e of activeEmergencies) {
      if (!emergencyByUser.has(e.userId)) emergencyByUser.set(e.userId, e);
    }

    const now = Date.now();
    const results = users
      .map((u) => {
        const uid = u._id.toString();
        const latest = latestMap.get(uid);
        const dev = deviceMap.get(uid);
        const op = opByMember.get(uid);
        const team = teamByMember.get(uid);
        const emergency = emergencyByUser.get(uid) || null;

        if (teamId && team?.teamId !== teamId) return null;

        const isOnline = u.status === 'online' || dev?.status === 'online';
        const hasCoords = latest && isValidCoord(latest.latitude, latest.longitude);
        const ageMs = latest?.receivedAt ? now - new Date(latest.receivedAt).getTime() : Infinity;
        const staleThresholdMs = ((op?.trackingPolicy?.minIntervalSeconds || 20) * 4 + 30) * 1000;

        let locationStatus = 'unavailable';
        if (hasCoords) {
          if (!isOnline) {
            locationStatus = 'last_known';
          } else if (ageMs <= staleThresholdMs) {
            locationStatus = 'live';
          } else {
            locationStatus = 'stale';
          }
        }

        return {
          userId: uid,
          name: u.name || u.username,
          username: u.username,
          userStatus: u.status,
          deviceId: dev?.deviceId || latest?.deviceId || '',
          deviceName: dev?.name || '',
          operationId: op?.operationId || latest?.operationId || '',
          operationName: op?.name || '',
          teamId: team?.teamId || latest?.teamId || '',
          teamName: team?.name || '',
          teamColor: team?.color || '#1D5CE5',
          latitude: hasCoords ? latest.latitude : null,
          longitude: hasCoords ? latest.longitude : null,
          accuracy: latest?.accuracy ?? null,
          altitude: latest?.altitude ?? null,
          speed: latest?.speed ?? null,
          heading: latest?.heading ?? null,
          batteryLevel: latest?.batteryLevel ?? null,
          capturedAt: latest?.capturedAt || null,
          receivedAt: latest?.receivedAt || null,
          lastCommunicationAt: latest?.lastCommunicationAt || dev?.lastActive || u.lastSeen || null,
          connectionState: isOnline ? 'connected' : 'communication_lost',
          locationStatus,
          checkInOverdue: Boolean(latest?.checkInOverdue),
          lastCheckInAt: latest?.lastCheckInAt || null,
          lastCheckInType: latest?.lastCheckInType || '',
          activeEmergency: emergency,
        };
      })
      .filter(Boolean);

    const counts = {
      totalUsers: results.length,
      connectedUsers: results.filter((r) => r.connectionState === 'connected').length,
      disconnected: results.filter((r) => r.connectionState === 'communication_lost').length,
      liveLocations: results.filter((r) => r.locationStatus === 'live').length,
      staleLocations: results.filter((r) => r.locationStatus === 'stale' || r.locationStatus === 'last_known').length,
      noGps: results.filter((r) => r.locationStatus === 'unavailable').length,
    };

    const [settings, admin] = await Promise.all([
      ServerSettings.findOne({ key: 'default' }).select('adminLocation').lean().catch(() => null),
      Admin.findOne().select('_id name').lean().catch(() => null),
    ]);
    const admLoc = settings?.adminLocation;
    const adminLocation =
      admLoc && isValidCoord(admLoc.latitude, admLoc.longitude)
        ? {
            adminId: admin?._id?.toString() || 'admin',
            baseStationId: 'base_station_default',
            adminName: admin?.name || 'Admin',
            latitude: admLoc.latitude,
            longitude: admLoc.longitude,
            accuracy: admLoc.accuracy ?? null,
            source: admLoc.source || 'manual',
            label: admLoc.label || 'NEXORA Base Station',
            capturedAt: admLoc.updatedAt || null,
            updatedAt: admLoc.updatedAt || null,
          }
        : null;

    return res.json({ success: true, members: results, counts, adminLocation });
  } catch (err) {
    return next(err);
  }
};

exports.getAdminLocation = async (req, res, next) => {
  try {
    const [settings, admin] = await Promise.all([
      ServerSettings.findOne({ key: 'default' }).select('adminLocation').lean().catch(() => null),
      Admin.findOne().select('_id name').lean().catch(() => null),
    ]);
    const admLoc = settings?.adminLocation;
    if (!admLoc || !isValidCoord(admLoc.latitude, admLoc.longitude)) {
      return res.json({ success: true, adminLocation: null });
    }
    return res.json({
      success: true,
      adminLocation: {
        adminId: admin?._id?.toString() || 'admin',
        baseStationId: 'base_station_default',
        adminName: admin?.name || 'Admin',
        latitude: admLoc.latitude,
        longitude: admLoc.longitude,
        accuracy: admLoc.accuracy ?? null,
        source: admLoc.source || 'manual',
        label: admLoc.label || 'NEXORA Base Station',
        capturedAt: admLoc.updatedAt || null,
        updatedAt: admLoc.updatedAt || null,
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateAdminLocation = async (req, res, next) => {
  try {
    if (req.body.latitude == null || req.body.longitude == null) {
      return res.status(400).json({ success: false, message: 'Latitude and longitude are required' });
    }
    const lat = Number(req.body.latitude);
    const lng = Number(req.body.longitude);
    if (!isValidCoord(lat, lng)) {
      return res.status(400).json({ success: false, message: 'Valid latitude (-90..90) and longitude (-180..180) are required' });
    }
    const source = req.body.source === 'gps' ? 'gps' : 'manual';
    const force = req.body.force === true;
    const accuracy = req.body.accuracy != null ? Number(req.body.accuracy) : null;
    const label = String(req.body.label || 'NEXORA Base Station').trim();
    const capturedAt = req.body.capturedAt ? new Date(req.body.capturedAt) : new Date();
    const updatedAt = new Date();

    const [existingSettings, admin] = await Promise.all([
      ServerSettings.findOne({ key: 'default' }).select('adminLocation').lean().catch(() => null),
      Admin.findById(req.auth.id).select('_id name').lean().catch(() => null),
    ]);

    const existingAdm = existingSettings?.adminLocation;
    if (
      source === 'gps' &&
      !force &&
      existingAdm?.source === 'manual' &&
      isValidCoord(existingAdm.latitude, existingAdm.longitude)
    ) {
      return res.json({
        success: true,
        skippedOverwrite: true,
        adminLocation: {
          adminId: admin?._id?.toString() || req.auth.id,
          baseStationId: 'base_station_default',
          adminName: admin?.name || req.auth.name || 'Admin',
          latitude: existingAdm.latitude,
          longitude: existingAdm.longitude,
          accuracy: existingAdm.accuracy ?? null,
          source: 'manual',
          label: existingAdm.label || 'NEXORA Base Station',
          capturedAt: existingAdm.updatedAt || null,
          updatedAt: existingAdm.updatedAt || null,
        },
      });
    }

    await ServerSettings.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          adminLocation: {
            latitude: lat,
            longitude: lng,
            accuracy,
            source,
            label,
            updatedAt,
          },
        },
      },
      { upsert: true, new: true }
    );

    const payload = {
      adminId: req.auth.id,
      baseStationId: 'base_station_default',
      adminName: admin?.name || req.auth.name || 'Admin',
      latitude: lat,
      longitude: lng,
      accuracy,
      source,
      label,
      capturedAt,
      updatedAt,
    };

    if (global.io) {
      global.io.emit('admin:location-updated', payload);
    }

    return res.json({ success: true, adminLocation: payload });
  } catch (err) {
    return next(err);
  }
};

exports.clearAdminLocation = async (req, res, next) => {
  try {
    await ServerSettings.findOneAndUpdate(
      { key: 'default' },
      {
        $set: {
          adminLocation: {
            latitude: null,
            longitude: null,
            accuracy: null,
            source: 'unavailable',
            label: 'NEXORA Base Station',
            updatedAt: null,
          },
        },
      },
      { upsert: true }
    );
    if (global.io) {
      global.io.emit('admin:location-updated', null);
    }
    return res.json({ success: true, adminLocation: null });
  } catch (err) {
    return next(err);
  }
};

exports.getLocationHistory = async (req, res, next) => {
  try {
    const isAdmin = req.auth?.type === 'admin' || req.auth?.role === 'admin' || req.auth?.role === 'superadmin';
    const requesterId = req.auth?.userId || req.auth?.id || '';
    const { userId } = req.params;
    const { operationId = '', limit = 200 } = req.query;

    if (!isAdmin && requesterId !== userId) {
      return res.status(403).json({ success: false, message: 'Forbidden: cannot view another user history' });
    }

    const query = { userId };
    if (operationId) query.operationId = operationId;

    const points = await LocationRecord.find(query)
      .sort({ capturedAt: 1 })
      .limit(Math.min(500, Math.max(1, parseInt(limit, 10) || 200)))
      .lean();

    return res.json({ success: true, points });
  } catch (err) {
    return next(err);
  }
};
