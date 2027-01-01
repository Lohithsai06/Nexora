const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/locations.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

router.use(authenticate);

router.post('/update', ctrl.postLocationUpdate);
router.post('/batch', ctrl.postLocationBatch);
router.get('/live', ctrl.getLiveLocations);
router.get('/history/:userId', ctrl.getLocationHistory);
router.get('/admin', ctrl.getAdminLocation);
router.put('/admin', requireAdmin, ctrl.updateAdminLocation);
router.delete('/admin', requireAdmin, ctrl.clearAdminLocation);

module.exports = router;
