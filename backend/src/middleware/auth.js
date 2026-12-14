const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { getConfig } = require('../config/env');
const { getPool } = require('../database/pool');
const { AppError, asyncHandler } = require('./errorHandler');
const { mapUserRow } = require('../utils/helpers');

const TOKEN_COOKIE = 'realm_token';
const CSRF_COOKIE = 'realm_csrf';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function generateToken(user, expiresIn = '1d') {
  const config = getConfig();
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      userType: user.userType || user.user_type,
    },
    config.jwtSecret,
    { expiresIn }
  );
}

function generateCsrfToken() {
  return crypto.randomBytes(24).toString('hex');
}

function setAuthCookies(res, token, maxAgeMs) {
  const config = getConfig();
  const csrfToken = generateCsrfToken();

  res.cookie(TOKEN_COOKIE, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
    maxAge: maxAgeMs,
  });

  res.cookie(CSRF_COOKIE, csrfToken, {
    httpOnly: false,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
    maxAge: maxAgeMs,
  });

  return csrfToken;
}

function clearAuthCookies(res) {
  const config = getConfig();
  const baseOpts = {
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
  };
  res.clearCookie(TOKEN_COOKIE, { ...baseOpts, httpOnly: true });
  res.clearCookie(CSRF_COOKIE, { ...baseOpts, httpOnly: false });
}

function extractAuthToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), viaCookie: false };
  }
  if (req.cookies && req.cookies[TOKEN_COOKIE]) {
    return { token: req.cookies[TOKEN_COOKIE], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function verifyCsrfIfCookieAuth(req, viaCookie) {
  if (!viaCookie || SAFE_METHODS.has(req.method)) {
    return;
  }
  const cookieToken = req.cookies ? req.cookies[CSRF_COOKIE] : null;
  const headerToken = req.headers['x-csrf-token'];
  if (
    !cookieToken ||
    !headerToken ||
    typeof headerToken !== 'string' ||
    cookieToken.length !== headerToken.length ||
    !crypto.timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken))
  ) {
    throw new AppError(403, 'Invalid or missing CSRF token');
  }
}

async function resolveAuthenticatedUser(token) {
  const config = getConfig();
  let decoded;
  try {
    decoded = jwt.verify(token, config.jwtSecret);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new AppError(401, 'Session expired. Please log in again.');
    }
    throw new AppError(401, 'Invalid authentication token');
  }

  const pool = getPool();
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [decoded.id]);
  if (rows.length === 0) {
    throw new AppError(401, 'Account no longer exists');
  }

  const user = mapUserRow(rows[0]);
  return user;
}

const authenticate = asyncHandler(async (req, res, next) => {
  const { token, viaCookie } = extractAuthToken(req);
  if (!token) {
    throw new AppError(401, 'Authentication required');
  }
  verifyCsrfIfCookieAuth(req, viaCookie);
  req.user = await resolveAuthenticatedUser(token);
  req.authViaCookie = viaCookie;
  next();
});

const optionalAuth = asyncHandler(async (req, res, next) => {
  const { token, viaCookie } = extractAuthToken(req);
  if (!token) {
    req.user = null;
    return next();
  }
  try {
    verifyCsrfIfCookieAuth(req, viaCookie);
    req.user = await resolveAuthenticatedUser(token);
    req.authViaCookie = viaCookie;
  } catch {
    req.user = null;
  }
  next();
});

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required'));
    }
    if (!roles.includes(req.user.userType)) {
      return next(new AppError(403, 'You do not have permission to perform this action'));
    }
    return next();
  };
}

const requireAdmin = requireRoles('admin');
const requireAlumniOrAdmin = requireRoles('alumni', 'admin');

module.exports = {
  TOKEN_COOKIE,
  CSRF_COOKIE,
  generateToken,
  generateCsrfToken,
  setAuthCookies,
  clearAuthCookies,
  authenticate,
  optionalAuth,
  requireRoles,
  requireAdmin,
  requireAlumniOrAdmin,
};
