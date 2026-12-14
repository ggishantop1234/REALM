const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.get('/stats', authenticate, dashboardController.getStats);
router.get('/activities', authenticate, dashboardController.getActivities);

module.exports = router;
