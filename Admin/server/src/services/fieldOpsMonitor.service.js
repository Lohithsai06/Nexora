const Operation = require('../models/Operation');
const LatestLocation = require('../models/LatestLocation');
const User = require('../models/User');
const Device = require('../models/Device');
const logger = require('../utils/logger');

let monitorTimer = null;

async function runFieldOpsCheck(io) {
  try {
    const activeOps = await Operation.find({ status: 'active' }).lean();
    if (activeOps.length === 0) return;

    const now = Date.now();
    for (const op of activeOps) {
      const memberIds = op.memberIds || [];
      if (memberIds.length === 0) continue;

      const [users, devices, latestList] = await Promise.all([
        User.find({ _id: { $in: memberIds } }).select('_id name status lastSeen').lean(),
        Device.find({ userId: { $in: memberIds }, isRevoked: false }).select('userId status lastActive').lean(),
        LatestLocation.find({ userId: { $in: memberIds } }).lean(),
      ]);

      const userMap = new Map(users.map((u) => [u._id.toString(), u]));
      const deviceByUser = new Map();
      for (const d of devices) {
        if (d.userId) deviceByUser.set(d.userId.toString(), d);
      }
      const latestMap = new Map(latestList.map((l) => [l.userId, l]));

      const expectedMs = (op.checkInPolicy?.expectedIntervalMinutes || 15) * 60000;
      const graceMs = (op.checkInPolicy?.graceMinutes || 5) * 60000;
      const commLossCutoffMs = Math.max(60000, graceMs);

      for (const uid of memberIds) {
        const u = userMap.get(uid);
        const d = deviceByUser.get(uid);
        const latest = latestMap.get(uid);
        const isOnline = u?.status === 'online' || d?.status === 'online';

        if (!isOnline && latest && latest.connectionState !== 'communication_lost') {
          const lastComm = latest.lastCommunicationAt
            ? new Date(latest.lastCommunicationAt).getTime()
            : 0;
          if (now - lastComm > commLossCutoffMs) {
            const updated = await LatestLocation.findOneAndUpdate(
              { userId: uid },
              { $set: { connectionState: 'communication_lost', locationStatus: 'last_known' } },
              { new: true }
            ).lean();
            if (io && updated) {
              io.to('admin').emit('communication:lost', {
                userId: uid,
                userName: u?.name || uid,
                operationId: op.operationId,
                lastKnown: updated,
              });
            }
          }
        }

        if (latest) {
          const refTime = latest.lastCheckInAt
            ? new Date(latest.lastCheckInAt).getTime()
            : op.startAt
            ? new Date(op.startAt).getTime()
            : new Date(op.createdAt).getTime();

          const isOverdue = now - refTime > expectedMs + graceMs;
          if (isOverdue && !latest.checkInOverdue) {
            await LatestLocation.updateOne({ userId: uid }, { $set: { checkInOverdue: true } });
            if (io) {
              io.to('admin').emit('checkin:overdue', {
                userId: uid,
                userName: u?.name || uid,
                operationId: op.operationId,
                operationName: op.name,
              });
            }
          }
        }
      }
    }
  } catch (err) {
    logger.error('Field ops monitor error:', err.message);
  }
}

function startFieldOpsMonitor(io) {
  stopFieldOpsMonitor();
  monitorTimer = setInterval(() => runFieldOpsCheck(io), 30000);
  if (monitorTimer.unref) monitorTimer.unref();
}

function stopFieldOpsMonitor() {
  if (monitorTimer) {
    clearInterval(monitorTimer);
    monitorTimer = null;
  }
}

module.exports = { startFieldOpsMonitor, stopFieldOpsMonitor, runFieldOpsCheck };
