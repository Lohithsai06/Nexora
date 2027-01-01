const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many authentication attempts. Please try again later.' },
});

router.post('/admin/login', authLimiter, authController.adminLogin);
router.get('/admin/me', authenticate, requireAdmin, authController.getAdminMe);
router.put('/admin/profile', authenticate, requireAdmin, authController.updateAdminProfile);
router.post('/admin/logout', authenticate, requireAdmin, authController.adminLogout);

router.post('/register', authLimiter, authController.registerUser);
router.post('/login', authLimiter, authController.loginUser);

module.exports = router;
