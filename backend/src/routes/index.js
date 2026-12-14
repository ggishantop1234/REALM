const express = require('express');
const { createAuthRouter } = require('./authRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const eventRoutes = require('./eventRoutes');
const articleRoutes = require('./articleRoutes');
const questionRoutes = require('./questionRoutes');
const officeHourRoutes = require('./officeHourRoutes');
const mentorshipRoutes = require('./mentorshipRoutes');
const notificationRoutes = require('./notificationRoutes');
const adminRoutes = require('./adminRoutes');
const eventController = require('../controllers/eventController');
const mentorshipController = require('../controllers/mentorshipController');
const searchController = require('../controllers/searchController');
const { authenticate } = require('../middleware/auth');
const { getPool } = require('../database/pool');
const { getConfig } = require('../config/env');

function createApiRouter(options = {}) {
  const router = express.Router();

  router.use('/', createAuthRouter(options));
  router.use('/dashboard', dashboardRoutes);
  router.use('/events', eventRoutes);
  router.get('/my-events', authenticate, eventController.getMyEvents);
  router.use('/articles', articleRoutes);
  router.use('/questions', questionRoutes);
  router.use('/office-hours', officeHourRoutes);
  router.get('/alumni', authenticate, mentorshipController.listAlumni);
  router.use('/mentorship', mentorshipRoutes);
  router.use('/notifications', notificationRoutes);
  router.get('/search', authenticate, searchController.search);
  router.use('/admin', adminRoutes);

  router.get('/health', async (req, res) => {
    const config = getConfig();
    try {
      const pool = getPool();
      await pool.query('SELECT 1 AS ok');
      return res.json({
        status: 'ok',
        database: pool.isPgMem ? 'connected (in-memory)' : 'connected',
        env: config.nodeEnv,
        uptime: Math.floor(process.uptime()),
        ts: new Date().toISOString(),
      });
    } catch {
      return res.status(503).json({
        status: 'degraded',
        database: 'disconnected',
        env: config.nodeEnv,
        uptime: Math.floor(process.uptime()),
        ts: new Date().toISOString(),
      });
    }
  });

  return router;
}

module.exports = { createApiRouter };
