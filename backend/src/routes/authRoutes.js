const express = require('express');
const { rateLimit } = require('express-rate-limit');
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

function createAuthRouter({ skipRateLimit = false } = {}) {
  const router = express.Router();
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => skipRateLimit,
    message: { error: 'Too many authentication attempts. Please try again later.' },
  });

  router.post('/register', authLimiter, authController.register);
  router.post('/login', authLimiter, authController.login);
  router.post('/logout', authController.logout);
  router.get('/profile', authenticate, authController.getProfile);
  router.put('/profile', authenticate, authController.updateProfile);

  return router;
}

module.exports = { createAuthRouter };
