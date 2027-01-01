const express = require('express');
const router = express.Router();
const systemController = require('../controllers/system.controller');
const notificationsController = require('../controllers/notifications.controller');
const activityController = require('../controllers/activity.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

// Public health & server discovery info
router.get('/health', systemController.getHealth);
router.get('/api/health', systemController.getHealth);
router.get('/server-info', systemController.getPublicServerInfo);
router.get('/api/server/discovery', systemController.getPublicServerInfo);

// Public radar HTTP announce fallback for LAN devices where UDP broadcast is filtered
router.post('/api/radar/announce', systemController.announceRadarDevice);

// Protected Admin endpoints
router.get('/api/dashboard/overview', authenticate, requireAdmin, systemController.getDashboardOverview);
router.get('/api/analytics', authenticate, requireAdmin, systemController.getAnalytics);
router.get('/api/settings', authenticate, requireAdmin, systemController.getSettings);
router.put('/api/settings', authenticate, requireAdmin, systemController.updateSettings);

router.get('/api/radar/devices', authenticate, requireAdmin, systemController.getRadarDevices);
router.post('/api/radar/scan', authenticate, requireAdmin, systemController.triggerRadarScan);
router.post('/api/system/restart', authenticate, requireAdmin, systemController.restartServer);

router.get('/api/notifications', authenticate, requireAdmin, notificationsController.getNotifications);
router.patch('/api/notifications/:id/read', authenticate, requireAdmin, notificationsController.markRead);
router.post('/api/notifications/read-all', authenticate, requireAdmin, notificationsController.markAllRead);
router.delete('/api/notifications/:id', authenticate, requireAdmin, notificationsController.deleteNotification);
router.delete('/api/notifications', authenticate, requireAdmin, notificationsController.clearNotifications);

router.get('/api/activity-logs', authenticate, requireAdmin, activityController.getActivityLogs);

module.exports = router;
