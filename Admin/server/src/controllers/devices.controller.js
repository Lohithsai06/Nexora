const Device = require('../models/Device');
const { logActivity } = require('../services/activity.service');

exports.getDevices = async (req, res, next) => {
  try {
    const { search = '', status = 'all' } = req.query;
    const query = {};

    if (status && status !== 'all') {
      query.status = status;
    }

    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [
        { name: regex },
        { ownerName: regex },
        { platform: regex },
        { ipAddress: regex },
        { deviceId: regex },
      ];
    }

    const [devices, total, online, offline, revoked] = await Promise.all([
      Device.find(query).populate('userId', 'name username email').sort({ lastActive: -1 }).lean(),
      Device.countDocuments(),
      Device.countDocuments({ status: 'online' }),
      Device.countDocuments({ status: 'offline' }),
      Device.countDocuments({ status: 'revoked' }),
    ]);

    return res.json({
      success: true,
      devices,
      stats: { total, online, offline, revoked },
    });
  } catch (err) {
    return next(err);
  }
};

exports.getDeviceById = async (req, res, next) => {
  try {
    const device = await Device.findById(req.params.id).populate('userId', 'name username email').lean();
    if (!device) {
      return res.status(404).json({ success: false, message: 'Device not found' });
    }
    return res.json({ success: true, device });
  } catch (err) {
    return next(err);
  }
};

exports.revokeDevice = async (req, res, next) => {
  try {
    const device = await Device.findById(req.params.id);
    if (!device) {
      return res.status(404).json({ success: false, message: 'Device not found' });
    }

    device.isRevoked = true;
    device.isPaired = false;
    device.status = 'revoked';
    device.revokedAt = new Date();
    await device.save();

    if (global.io) {
      global.io.to(device.deviceId).emit('device:revoked', {
        deviceId: device.deviceId,
        message: 'This device has been revoked by the administrator.',
      });
      global.io.to('admin').emit('device:updated', device.toObject());
    }

    await logActivity({
      category: 'device',
      action: 'DEVICE_REVOKED',
      description: `Revoked access for device "${device.name}" (${device.ipAddress})`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      deviceId: device.deviceId,
      deviceName: device.name,
      status: 'warning',
    });

    return res.json({ success: true, device, message: 'Device revoked successfully' });
  } catch (err) {
    return next(err);
  }
};

exports.deleteDevice = async (req, res, next) => {
  try {
    const device = await Device.findByIdAndDelete(req.params.id);
    if (!device) {
      return res.status(404).json({ success: false, message: 'Device not found' });
    }

    await logActivity({
      category: 'device',
      action: 'DEVICE_DELETED',
      description: `Removed device "${device.name}"`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      deviceId: device.deviceId,
      deviceName: device.name,
      status: 'info',
    });

    return res.json({ success: true, message: 'Device removed' });
  } catch (err) {
    return next(err);
  }
};
