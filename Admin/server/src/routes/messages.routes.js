const express = require('express');
const router = express.Router();
const messagesController = require('../controllers/messages.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

router.use(authenticate);

router.get('/conversations', messagesController.getConversations);
router.get('/users', requireAdmin, messagesController.getAdminMessageUsers);
router.get('/explore', requireAdmin, messagesController.exploreConversation);
router.get('/broadcasts', messagesController.getBroadcasts);
router.post('/broadcast', requireAdmin, messagesController.sendBroadcast);
router.get('/conversation/:roomId', messagesController.getMessages);
router.post('/send', messagesController.sendMessage);
router.post('/conversation/:roomId/read', messagesController.markConversationRead);
router.delete('/:id', requireAdmin, messagesController.deleteMessage);

module.exports = router;
