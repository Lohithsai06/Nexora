const Call = require('../models/Call');
const logger = require('../utils/logger');

let sweeperTimer = null;

const RINGING_TTL_MS = 45 * 1000; // 45s unanswered ring timeout
const ACTIVE_HEARTBEAT_TTL_MS = 45 * 1000; // 45s grace period for Wi-Fi hiccups

async function reconcileStaleCallsOnStartup() {
  try {
    const now = new Date();
    const res = await Call.updateMany(
      { status: { $in: ['ringing', 'connecting', 'active'] } },
      {
        $set: {
          status: 'failed',
          endedAt: now,
          supervisorJoined: false,
          supervisorLeftAt: now,
          endReason: 'server_restart',
        },
      }
    );
    if (res.modifiedCount > 0) {
      logger.info(`Reconciled ${res.modifiedCount} stale call(s) on server startup`);
    }
  } catch (err) {
    logger.error('Failed to reconcile stale calls on startup:', err.message);
  }
}

async function sweepExpiredCalls(io) {
  try {
    const now = new Date();
    const ringCutoff = new Date(now.getTime() - RINGING_TTL_MS);
    const activeCutoff = new Date(now.getTime() - ACTIVE_HEARTBEAT_TTL_MS);

    const expiredRinging = await Call.find({
      status: 'ringing',
      createdAt: { $lt: ringCutoff },
    }).lean();

    for (const c of expiredRinging) {
      const updated = await Call.findOneAndUpdate(
        { callId: c.callId, status: 'ringing' },
        {
          $set: {
            status: 'missed',
            endedAt: now,
            supervisorJoined: false,
            endReason: 'ringing_timeout',
          },
        },
        { new: true }
      ).lean();

      if (updated && io) {
        io.to('admin').emit('call:update', updated);
        io.to(updated.callerId).emit('call:ended', { callId: updated.callId, reason: 'ringing_timeout' });
        io.to(updated.receiverId).emit('call:ended', { callId: updated.callId, reason: 'ringing_timeout' });
      }
    }

    const expiredActive = await Call.find({
      status: { $in: ['connecting', 'active'] },
      $or: [
        { lastHeartbeatAt: { $lt: activeCutoff } },
        { lastHeartbeatAt: { $exists: false }, updatedAt: { $lt: activeCutoff } },
      ],
    }).lean();

    for (const c of expiredActive) {
      const duration = c.startedAt
        ? Math.max(0, Math.round((now.getTime() - new Date(c.startedAt).getTime()) / 1000))
        : 0;
      const updated = await Call.findOneAndUpdate(
        { callId: c.callId, status: { $in: ['connecting', 'active'] } },
        {
          $set: {
            status: 'failed',
            endedAt: now,
            duration,
            supervisorJoined: false,
            supervisorLeftAt: c.supervisorJoined ? now : c.supervisorLeftAt,
            endReason: 'heartbeat_timeout',
          },
        },
        { new: true }
      ).lean();

      if (updated && io) {
        io.to('admin').emit('call:update', updated);
        io.to(updated.callerId).emit('call:ended', { callId: updated.callId, reason: 'heartbeat_timeout' });
        io.to(updated.receiverId).emit('call:ended', { callId: updated.callId, reason: 'heartbeat_timeout' });
      }
    }
  } catch (err) {
    logger.error('Call sweeper error:', err.message);
  }
}

function startCallSweeper(io) {
  stopCallSweeper();
  sweeperTimer = setInterval(() => {
    sweepExpiredCalls(io);
  }, 15000);
  if (sweeperTimer.unref) sweeperTimer.unref();
}

function stopCallSweeper() {
  if (sweeperTimer) {
    clearInterval(sweeperTimer);
    sweeperTimer = null;
  }
}

module.exports = {
  reconcileStaleCallsOnStartup,
  sweepExpiredCalls,
  startCallSweeper,
  stopCallSweeper,
};
