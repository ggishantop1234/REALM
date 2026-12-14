const { asyncHandler } = require('../middleware/errorHandler');
const notificationService = require('../services/notificationService');

const listNotifications = asyncHandler(async (req, res) => {
  const notifications = await notificationService.getUserNotifications(req.user.id, {
    limit: req.query.limit,
    unreadOnly: req.query.unreadOnly === 'true',
  });
  res.json(notifications);
});

const markRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markNotificationsRead(req.user.id, req.body || {});
  res.json({ message: 'Marked as read', ...result });
});

module.exports = {
  listNotifications,
  markRead,
};
