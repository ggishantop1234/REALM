const express = require('express');
const notificationController = require('../controllers/notificationController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticate, notificationController.listNotifications);
router.post('/mark-read', authenticate, notificationController.markRead);

module.exports = router;
