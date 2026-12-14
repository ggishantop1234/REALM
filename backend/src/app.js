const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
const { getConfig } = require('./config/env');
const { createApiRouter } = require('./routes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

function createApp(options = {}) {
  const config = getConfig();
  const app = express();

  if (config.trustProxy > 0) {
    app.set('trust proxy', config.trustProxy);
  }

  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://fonts.googleapis.com',
            'https://cdnjs.cloudflare.com',
          ],
          fontSrc: [
            "'self'",
            'https://fonts.gstatic.com',
            'https://cdnjs.cloudflare.com',
          ],
          scriptSrc: ["'self'"],
          scriptSrcAttr: ["'none'"],
          imgSrc: ["'self'", 'data:', 'https:', 'blob:'],
          connectSrc: config.isProduction
            ? ["'self'"]
            : ["'self'", ...config.corsOrigins],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
    })
  );

  app.use(compression());

  if (!config.isTest) {
    app.use(morgan(config.isProduction ? 'combined' : 'dev'));
  }

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    })
  );

  const skipRateLimit = options.skipRateLimit ?? config.isTest;
  const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.isProduction ? 300 : 500,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => skipRateLimit,
    message: { error: 'Too many requests. Please try again later.' },
  });

  app.use('/api', generalLimiter);
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.use(
    express.static(config.paths.frontendDir, {
      maxAge: config.isProduction ? '1d' : '0',
      etag: true,
      lastModified: true,
    })
  );

  app.use('/api', createApiRouter({ skipRateLimit }));

  app.use(notFoundHandler);
  app.use((req, res) => {
    res.sendFile(path.join(config.paths.frontendDir, 'index.html'));
  });

  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
