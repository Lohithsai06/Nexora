const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Device = require('../models/Device');
const { logActivity } = require('../services/activity.service');

exports.getUsers = async (req, res, next) => {
  try {
    const { search = '', status = 'all' } = req.query;
    const query = {};
    if (status && status !== 'all') {
      query.status = status;
    }
    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [{ name: regex }, { username: regex }, { email: regex }];
    }

    const [users, total, online, offline] = await Promise.all([
      User.find(query).select('-passwordHash').sort({ lastSeen: -1 }).lean(),
      User.countDocuments(),
      User.countDocuments({ status: 'online' }),
      User.countDocuments({ status: 'offline' }),
    ]);

    const deviceCounts = await Device.aggregate([
      { $match: { userId: { $ne: null } } },
      { $group: { _id: '$userId', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(deviceCounts.map((d) => [d._id.toString(), d.count]));

    const enriched = users.map((u) => ({
      ...u,
      deviceCount: countMap.get(u._id.toString()) || 0,
    }));

    return res.json({
      success: true,
      users: enriched,
      stats: { total, online, offline },
    });
  } catch (err) {
    return next(err);
  }
};

exports.getUserDetails = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).select('-passwordHash').lean();
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const devices = await Device.find({ userId: user._id }).lean();
    return res.json({ success: true, user, devices });
  } catch (err) {
    return next(err);
  }
};

exports.createUser = async (req, res, next) => {
  try {
    const { username, name, email, password, role = 'user' } = req.body;
    if (!username || !name || !password) {
      return res.status(400).json({ success: false, message: 'Username, name, and password are required' });
    }

    const normalizedUsername = username.toLowerCase().trim();
    const exists = await User.findOne({ username: normalizedUsername });
    if (exists) {
      return res.status(409).json({ success: false, message: 'Username already exists' });
    }

    const allowedRole = ['user', 'moderator'].includes(role) ? role : 'user';
    const passwordHash = await bcrypt.hash(password, 10);

    const user = await User.create({
      username: normalizedUsername,
      name: name.trim(),
      email: email?.toLowerCase().trim() || '',
      passwordHash,
      role: allowedRole,
      status: 'offline',
      lastSeen: new Date(),
    });

    await logActivity({
      category: 'admin',
      action: 'USER_CREATED',
      description: `Created user "${user.name}" (@${user.username})`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      status: 'success',
    });

    const userObj = user.toObject();
    delete userObj.passwordHash;
    return res.status(201).json({ success: true, user: userObj });
  } catch (err) {
    return next(err);
  }
};

exports.toggleUserActive = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    user.isActive = !user.isActive;
    await user.save();

    await logActivity({
      category: 'admin',
      action: user.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      description: `${user.isActive ? 'Activated' : 'Deactivated'} user "${user.name}"`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      status: 'info',
    });

    const userObj = user.toObject();
    delete userObj.passwordHash;
    return res.json({ success: true, user: userObj });
  } catch (err) {
    return next(err);
  }
};

exports.deleteUser = async (req, res, next) => {
  try {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    await Device.updateMany({ userId: user._id }, { $set: { userId: null, ownerName: 'Unassigned' } });

    await logActivity({
      category: 'admin',
      action: 'USER_DELETED',
      description: `Deleted user "${user.name}" (@${user.username})`,
      actorId: req.auth?.id || '',
      actorName: req.auth?.name || 'Admin',
      status: 'warning',
    });

    return res.json({ success: true, message: 'User deleted' });
  } catch (err) {
    return next(err);
  }
};
