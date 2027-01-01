const express = require('express');
const router = express.Router();
const usersController = require('../controllers/users.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

router.use(authenticate, requireAdmin);

router.get('/', usersController.getUsers);
router.get('/:id', usersController.getUserDetails);
router.post('/', usersController.createUser);
router.patch('/:id/toggle-active', usersController.toggleUserActive);
router.delete('/:id', usersController.deleteUser);

module.exports = router;
