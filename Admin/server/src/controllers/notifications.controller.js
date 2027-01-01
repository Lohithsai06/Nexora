const Notification = require('../models/Notification');

exports.getNotifications = async (req, res, next) => {
  try {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipientId: 'admin' }).sort({ createdAt: -1 }).limit(30).lean(),
      Notification.countDocuments({ recipientId: 'admin', isRead: false }),
    ]);
    return res.json({ success: true, notifications, unreadCount });
  } catch (err) {
    return next(err);
  }
};

exports.markRead = async (req, res, next) => {
  try {
    await Notification.findByIdAndUpdate(req.params.id, { $set: { isRead: true } });
    const unreadCount = await Notification.countDocuments({ recipientId: 'admin', isRead: false });
    if (global.io) {
      global.io.to('admin').emit('notification:read', { id: req.params.id, unreadCount });
    }
    return res.json({ success: true, unreadCount });
  } catch (err) {
    return next(err);
  }
};

exports.markAllRead = async (req, res, next) => {
  try {
    await Notification.updateMany({ recipientId: 'admin', isRead: false }, { $set: { isRead: true } });
    if (global.io) {
      global.io.to('admin').emit('notification:read', { all: true, unreadCount: 0 });
    }
    return res.json({ success: true, unreadCount: 0 });
  } catch (err) {
    return next(err);
  }
};

exports.clearNotifications = async (req, res, next) => {
  try {
    await Notification.deleteMany({ recipientId: 'admin' });
    if (global.io) {
      global.io.to('admin').emit('notification:cleared', { unreadCount: 0 });
    }
    return res.json({ success: true, unreadCount: 0 });
  } catch (err) {
    return next(err);
  }
};

exports.deleteNotification = async (req, res, next) => {
  try {
    await Notification.findOneAndDelete({ _id: req.params.id, recipientId: 'admin' });
    const unreadCount = await Notification.countDocuments({ recipientId: 'admin', isRead: false });
    if (global.io) {
      global.io.to('admin').emit('notification:deleted', { id: req.params.id, unreadCount });
    }
    return res.json({ success: true, unreadCount });
  } catch (err) {
    return next(err);
  }
};
