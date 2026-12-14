const { asyncHandler } = require('../middleware/errorHandler');
const officeHourService = require('../services/officeHourService');

const listSlots = asyncHandler(async (req, res) => {
  const slots = await officeHourService.listOfficeHours(req.query, req.user);
  res.json(slots);
});

const createSlot = asyncHandler(async (req, res) => {
  const slot = await officeHourService.createOfficeHourSlot(req.user, req.body || {});
  res.status(201).json({ message: 'Office hours slot created', slot });
});

const bookSlot = asyncHandler(async (req, res) => {
  const booking = await officeHourService.bookOfficeHourSlot(req.params.id, req.user, req.body || {});
  res.json({ message: 'Booked successfully', ...booking });
});

const deleteSlot = asyncHandler(async (req, res) => {
  await officeHourService.deleteOfficeHourSlot(req.params.id, req.user);
  res.json({ message: 'Office hours slot deleted' });
});

module.exports = {
  listSlots,
  createSlot,
  bookSlot,
  deleteSlot,
};
