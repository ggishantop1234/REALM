const { asyncHandler } = require('../middleware/errorHandler');
const adminService = require('../services/adminService');

const listUsers = asyncHandler(async (req, res) => {
  const result = await adminService.listUsers(req.query);
  res.json(result);
});

const verifyUser = asyncHandler(async (req, res) => {
  const user = await adminService.verifyUser(req.params.id);
  res.json({ message: 'User verified', user });
});

const deleteUser = asyncHandler(async (req, res) => {
  await adminService.deleteUser(req.params.id, req.user);
  res.json({ message: 'User deleted' });
});

const getStats = asyncHandler(async (req, res) => {
  const stats = await adminService.getAdminStats();
  res.json(stats);
});

const broadcastNotification = asyncHandler(async (req, res) => {
  const result = await adminService.broadcastNotification(req.body || {});
  res.json({ message: `Sent to ${result.count} users`, ...result });
});

module.exports = {
  listUsers,
  verifyUser,
  deleteUser,
  getStats,
  broadcastNotification,
};
