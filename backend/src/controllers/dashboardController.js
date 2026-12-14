const { asyncHandler } = require('../middleware/errorHandler');
const dashboardService = require('../services/dashboardService');

const getStats = asyncHandler(async (req, res) => {
  const stats = await dashboardService.getDashboardStats(req.user);
  res.json(stats);
});

const getActivities = asyncHandler(async (req, res) => {
  const activities = await dashboardService.getRecentActivities(req.user);
  res.json(activities);
});

module.exports = {
  getStats,
  getActivities,
};
