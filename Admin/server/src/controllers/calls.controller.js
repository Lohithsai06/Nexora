const Call = require('../models/Call');
const Admin = require('../models/Admin');

async function resolveAdminCalls(calls) {
  const admin = await Admin.findOne().select('_id name').lean().catch(() => null);
  if (!admin) return calls;
  const adminId = admin._id.toString();
  return calls.map((c) => ({
    ...c,
    callerName: c.callerId === adminId ? admin.name : c.callerName,
    receiverName: c.receiverId === adminId ? admin.name : c.receiverName,
    supervisorName: c.supervisorId === adminId ? admin.name : c.supervisorName,
  }));
}

exports.getCalls = async (req, res, next) => {
  try {
    const { type = 'all', status = 'all', days = 'all' } = req.query;
    const query = {};

    if (type && type !== 'all') {
      query.type = type;
    }
    if (status && status !== 'all') {
      query.status = status;
    }
    if (days !== 'all') {
      const numDays = parseInt(days, 10);
      if (!isNaN(numDays) && numDays > 0) {
        query.createdAt = { $gte: new Date(Date.now() - numDays * 86400000) };
      }
    }

    const [calls, total, voice, video, missed] = await Promise.all([
      Call.find(query).sort({ createdAt: -1 }).limit(100).lean(),
      Call.countDocuments(),
      Call.countDocuments({ type: 'voice' }),
      Call.countDocuments({ type: 'video' }),
      Call.countDocuments({ status: 'missed' }),
    ]);

    return res.json({
      success: true,
      calls: await resolveAdminCalls(calls),
      stats: { total, voice, video, missed },
    });
  } catch (err) {
    return next(err);
  }
};

exports.getActiveCalls = async (req, res, next) => {
  try {
    const calls = await Call.find({ status: { $in: ['ringing', 'active'] } })
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ success: true, calls: await resolveAdminCalls(calls) });
  } catch (err) {
    return next(err);
  }
};
