const jwt = require('jsonwebtoken');
const config = require('../config/env');

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.query && typeof req.query.token === 'string' && req.query.token.length > 0) {
    return req.query.token;
  }
  return null;
}

const authenticate = (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ success: false, message: 'Authentication token required' });
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    req.auth = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid or expired authentication token' });
  }
};

const requireAdmin = (req, res, next) => {
  if (!req.auth) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  if (req.auth.type !== 'admin' && req.auth.role !== 'admin' && req.auth.role !== 'superadmin') {
    return res.status(403).json({ success: false, message: 'Administrator privileges required' });
  }
  return next();
};

module.exports = { authenticate, requireAdmin };
