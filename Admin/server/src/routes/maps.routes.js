const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/maps.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

// Tiles are served over LAN; Leaflet/FlutterMap <img> tile requests don't attach Bearer headers
router.get('/tiles/:regionId/:z/:x/:y.png', ctrl.serveTile);
router.get('/regions/:regionId/manifest', authenticate, ctrl.getRegionManifest);
router.post('/regions/prepare', authenticate, requireAdmin, ctrl.prepareRegion);

module.exports = router;
