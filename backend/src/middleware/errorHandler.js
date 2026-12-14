const { getConfig } = require('../config/env');

class AppError extends Error {
  constructor(statusCode, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
  }
}

const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

function notFoundHandler(req, res, next) {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'Endpoint not found' });
  }
  return next();
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const config = getConfig();

  // Map common PostgreSQL constraint errors cleanly
  if (err && err.code) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Resource already exists' });
    }
    if (err.code === '23503') {
      return res.status(400).json({ error: 'Referenced resource does not exist' });
    }
    if (err.code === '22P02' || err.code === '23514') {
      return res.status(400).json({ error: 'Invalid input data' });
    }
  }

  // Handle malformed JSON body
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }

  if (err instanceof AppError) {
    const body = { error: err.message };
    if (err.details) body.details = err.details;
    return res.status(err.statusCode).json(body);
  }

  console.error('[error]', {
    message: err?.message || 'Unknown error',
    method: req.method,
    path: req.originalUrl,
    ...(config.isProduction ? {} : { stack: err?.stack }),
  });

  if (config.isProduction) {
    return res.status(500).json({ error: 'Internal server error' });
  }

  return res.status(500).json({
    error: err?.message || 'Internal server error',
  });
}

module.exports = {
  AppError,
  asyncHandler,
  notFoundHandler,
  errorHandler,
};
