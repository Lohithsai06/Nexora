const express = require('express');
const router = express.Router();
const groupsController = require('../controllers/groups.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

router.use(authenticate, requireAdmin);

router.get('/', groupsController.getGroups);
router.get('/:id', groupsController.getGroupById);
router.post('/', groupsController.createGroup);
router.put('/:id', groupsController.updateGroup);
router.post('/:id/members', groupsController.addMember);
router.delete('/:id/members/:userId', groupsController.removeMember);
router.delete('/:id', groupsController.deleteGroup);

module.exports = router;
