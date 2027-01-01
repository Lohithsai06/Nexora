const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/operations.controller');
const { authenticate, requireAdmin } = require('../middleware/auth.middleware');

router.use(authenticate);

router.get('/', ctrl.listOperations);
router.get('/my-active', ctrl.getMyActiveOperation);
router.post('/', requireAdmin, ctrl.createOperation);
router.put('/:operationId', requireAdmin, ctrl.updateOperation);
router.delete('/:operationId', requireAdmin, ctrl.deleteOperation);

router.post('/:operationId/teams', requireAdmin, ctrl.createTeam);
router.put('/:operationId/teams/:teamId', requireAdmin, ctrl.updateTeam);
router.delete('/:operationId/teams/:teamId', requireAdmin, ctrl.deleteTeam);

module.exports = router;
