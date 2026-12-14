const express = require('express');
const adminController = require('../controllers/adminController');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate, requireAdmin);

router.get('/users', adminController.listUsers);
router.post('/verify-user/:id', adminController.verifyUser);
router.delete('/users/:id', adminController.deleteUser);
router.get('/stats', adminController.getStats);
router.post('/notify', adminController.broadcastNotification);

module.exports = router;
