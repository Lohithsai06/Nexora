const express = require('express');
const router = express.Router();
const callsController = require('../controllers/calls.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

router.use(authenticate);
router.get('/', callsController.getCalls);
router.get('/active', requireAdmin, callsController.getActiveCalls);

module.exports = router;
