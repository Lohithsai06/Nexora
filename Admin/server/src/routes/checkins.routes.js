const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/checkins.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

router.use(authenticate);

router.get('/', ctrl.listCheckIns);
router.post('/', ctrl.createCheckIn);
router.patch('/:checkInId/acknowledge', requireAdmin, ctrl.acknowledgeCheckIn);

module.exports = router;
