const express = require('express');
const eventController = require('../controllers/eventController');
const { authenticate, optionalAuth, requireAlumniOrAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/', eventController.listEvents);
router.get('/:id', optionalAuth, eventController.getEvent);
router.post('/', authenticate, requireAlumniOrAdmin, eventController.createEvent);
router.put('/:id', authenticate, eventController.updateEvent);
router.delete('/:id', authenticate, eventController.deleteEvent);
router.post('/:id/register', authenticate, eventController.registerForEvent);
router.post('/:id/unregister', authenticate, eventController.unregisterFromEvent);

module.exports = router;
