const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const pairingController = require('../controllers/pairing.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

const pairingLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many pairing requests. Please wait a moment.' },
});

router.get('/current', authenticate, requireAdmin, pairingController.getCurrentSession);
router.post('/generate', authenticate, requireAdmin, pairingController.generateSession);
router.get('/requests', authenticate, requireAdmin, pairingController.getPairingRequestsAndHistory);
router.post('/:id/approve', authenticate, requireAdmin, pairingController.approvePairing);
router.post('/:id/reject', authenticate, requireAdmin, pairingController.rejectPairing);

// Public endpoint for mobile/nearby devices presenting a valid one-time pairing code or qrToken
router.post('/request', pairingLimiter, pairingController.requestPairing);
router.get('/status/:sessionId', pairingLimiter, pairingController.getPairingStatus);

module.exports = router;
