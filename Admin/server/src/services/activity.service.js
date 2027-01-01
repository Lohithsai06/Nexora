const ActivityLog = require('../models/ActivityLog');
const Notification = require('../models/Notification');

async function logActivity({
  category,
  action,
  description,
  actorId = '',
  actorName = 'System',
  deviceId = '',
  deviceName = '',
  status = 'info',
  ipAddress = '',
  metadata = {},
}) {
  try {
    const entry = await ActivityLog.create({
      category,
      action,
      description,
      actorId,
      actorName,
      deviceId,
      deviceName,
      status,
      ipAddress,
      metadata,
    });

    if (global.io) {
      global.io.to('admin').emit('activity:new', entry.toObject());
    }
    return entry;
  } catch (err) {
    console.error('Failed to write activity log:', err.message);
    return null;
  }
}

async function createNotification({
  type = 'system',
  title,
  message,
  recipientId = 'admin',
  metadata = {},
}) {
  try {
    const notif = await Notification.create({
      type,
      title,
      message,
      recipientId,
      metadata,
    });

    if (global.io) {
      if (recipientId === 'admin') {
        global.io.to('admin').emit('notification:new', notif.toObject());
      } else {
        global.io.to(recipientId).emit('notification:new', notif.toObject());
      }
    }
    return notif;
  } catch (err) {
    console.error('Failed to create notification:', err.message);
    return null;
  }
}

module.exports = { logActivity, createNotification };
