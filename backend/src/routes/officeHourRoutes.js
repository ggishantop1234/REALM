const express = require('express');
const officeHourController = require('../controllers/officeHourController');
const { authenticate, requireAlumniOrAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticate, officeHourController.listSlots);
router.post('/', authenticate, requireAlumniOrAdmin, officeHourController.createSlot);
router.post('/:id/book', authenticate, officeHourController.bookSlot);
router.delete('/:id', authenticate, officeHourController.deleteSlot);

module.exports = router;
