const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/emergencies.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

router.use(authenticate);

router.get('/', ctrl.listEmergencies);
router.post('/sos', ctrl.triggerSos);
router.post('/:emergencyId/cancel', ctrl.cancelSos);
router.patch('/:emergencyId/action', requireAdmin, ctrl.adminActionEmergency);

module.exports = router;
