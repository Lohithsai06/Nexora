const express = require('express');
const router = express.Router();
const devicesController = require('../controllers/devices.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

router.use(authenticate, requireAdmin);

router.get('/', devicesController.getDevices);
router.get('/:id', devicesController.getDeviceById);
router.post('/:id/revoke', devicesController.revokeDevice);
router.delete('/:id', devicesController.deleteDevice);

module.exports = router;
