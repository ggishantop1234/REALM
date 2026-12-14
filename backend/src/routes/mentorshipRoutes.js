const express = require('express');
const mentorshipController = require('../controllers/mentorshipController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.post('/', authenticate, mentorshipController.createRequest);
router.get('/', authenticate, mentorshipController.listRequests);
router.patch('/:id', authenticate, mentorshipController.updateStatus);

module.exports = router;
