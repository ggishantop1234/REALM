const { asyncHandler } = require('../middleware/errorHandler');
const eventService = require('../services/eventService');

const listEvents = asyncHandler(async (req, res) => {
  const result = await eventService.listEvents(req.query);
  res.json(result);
});

const getEvent = asyncHandler(async (req, res) => {
  const event = await eventService.getEventById(req.params.id, req.user);
  res.json(event);
});

const createEvent = asyncHandler(async (req, res) => {
  const event = await eventService.createEvent(req.user, req.body || {});
  res.status(201).json({ message: 'Event created', event });
});

const updateEvent = asyncHandler(async (req, res) => {
  const event = await eventService.updateEvent(req.params.id, req.user, req.body || {});
  res.json({ message: 'Event updated', event });
});

const deleteEvent = asyncHandler(async (req, res) => {
  await eventService.deleteEvent(req.params.id, req.user);
  res.json({ message: 'Event deleted' });
});

const registerForEvent = asyncHandler(async (req, res) => {
  const result = await eventService.registerForEvent(req.params.id, req.user);
  res.json({ message: 'Registered successfully', ...result });
});

const unregisterFromEvent = asyncHandler(async (req, res) => {
  await eventService.unregisterFromEvent(req.params.id, req.user);
  res.json({ message: 'Unregistered successfully' });
});

const getMyEvents = asyncHandler(async (req, res) => {
  const scope = req.query.scope === 'registered' ? 'registered' : 'created';
  const events = await eventService.getMyEvents(req.user.id, scope);
  res.json(events);
});

module.exports = {
  listEvents,
  getEvent,
  createEvent,
  updateEvent,
  deleteEvent,
  registerForEvent,
  unregisterFromEvent,
  getMyEvents,
};
