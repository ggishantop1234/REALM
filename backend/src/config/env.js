const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const backendRoot = path.resolve(__dirname, '../..');
const repoRoot = path.resolve(backendRoot, '..');

// Load backend/.env first, then repo root .env without overriding already-set env vars
[path.join(backendRoot, '.env'), path.join(repoRoot, '.env')].forEach((envPath) => {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
});

const INSECURE_SECRETS = new Set([
  'realm-super-secret-jwt-key-2024',
  'your-super-secret-jwt-key-change-in-production',
  'secret',
  'changeme',
]);

let ephemeralDevSecret = null;

function getJwtSecret(nodeEnv) {
  const secret = process.env.JWT_SECRET;
  if (nodeEnv === 'production') {
    if (!secret || secret.trim().length < 32 || INSECURE_SECRETS.has(secret.trim())) {
      throw new Error(
        'FATAL: JWT_SECRET must be set in production to a strong random string of at least 32 characters.'
      );
    }
    return secret.trim();
  }

  if (secret && secret.trim().length > 0) {
    if (INSECURE_SECRETS.has(secret.trim())) {
      throw new Error('FATAL: Refusing to start with a known insecure JWT_SECRET.');
    }
    return secret.trim();
  }

  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString('hex');
    if (nodeEnv !== 'test') {
      console.warn(
        '[config] JWT_SECRET is not set; using an ephemeral random secret for this process. Set JWT_SECRET in .env for persistent sessions.'
      );
    }
  }
  return ephemeralDevSecret;
}

function getConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const port = Number.parseInt(process.env.PORT || '3000', 10);
  if (Number.isNaN(port) || port <= 0 || port > 65535) {
    throw new Error(`FATAL: Invalid PORT "${process.env.PORT}".`);
  }

  const databaseUrl = process.env.DATABASE_URL ? process.env.DATABASE_URL.trim() : '';
  const usePgMem = process.env.USE_PG_MEM === 'true';

  if (nodeEnv === 'production' && !databaseUrl) {
    throw new Error(
      'FATAL: DATABASE_URL must be set in production to connect to PostgreSQL.'
    );
  }

  if (nodeEnv === 'production' && usePgMem) {
    throw new Error('FATAL: USE_PG_MEM cannot be enabled in production.');
  }

  const jwtSecret = getJwtSecret(nodeEnv);

  const corsOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
    : nodeEnv === 'production'
      ? []
      : [
          'http://localhost:3000',
          'http://127.0.0.1:3000',
          'http://localhost:5500',
          'http://127.0.0.1:5500',
        ];

  const cookieSecure =
    process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === 'true'
      : nodeEnv === 'production';

  const dbSsl =
    process.env.DB_SSL !== undefined
      ? process.env.DB_SSL === 'true'
      : nodeEnv === 'production';

  const trustProxy =
    process.env.TRUST_PROXY !== undefined
      ? Number.parseInt(process.env.TRUST_PROXY, 10) || 1
      : nodeEnv === 'production'
        ? 1
        : 0;

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    isTest: nodeEnv === 'test',
    port,
    jwtSecret,
    databaseUrl,
    usePgMem,
    dbSsl,
    dbSslRejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true',
    corsOrigins,
    cookieSecure,
    cookieSameSite: process.env.COOKIE_SAMESITE || 'lax',
    trustProxy,
    paths: {
      backendRoot,
      repoRoot,
      frontendDir: path.join(repoRoot, 'frontend'),
      legacyJsonDir: path.join(repoRoot, 'database'),
      migrationsDir: path.join(__dirname, '../database/migrations'),
    },
  };
}

module.exports = { getConfig };
