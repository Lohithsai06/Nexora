const express = require('express');
const router = express.Router();
const mobileController = require('../controllers/mobile.controller');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

router.get('/overview', mobileController.getOverview);
router.get('/admin-info', mobileController.getAdminInfo);
router.get('/users', mobileController.getUsers);
router.get('/devices', mobileController.getDevices);
router.get('/radar', mobileController.getRadar);
router.get('/groups', mobileController.getGroups);
router.post('/groups', mobileController.createGroup);
router.post('/device/link', mobileController.linkDeviceToUser);

module.exports = router;
