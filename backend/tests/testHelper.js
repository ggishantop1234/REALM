process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-super-secret-jwt-key-1234567890';
process.env.USE_PG_MEM = process.env.TEST_DATABASE_URL ? 'false' : 'true';
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

const request = require('supertest');
const { createPgMemPool, createPool, setPool } = require('../src/database/pool');
const { runMigrations } = require('../src/database/migrator');
const { ensureBootstrapAdmin } = require('../src/database/seedAdmin');
const { createApp } = require('../src/app');

async function setupTestContext() {
  const pool = process.env.TEST_DATABASE_URL ? createPool() : createPgMemPool();
  setPool(pool);
  await runMigrations(pool);
  const app = createApp({ skipRateLimit: true });
  return { app, pool };
}

function extractCookie(setCookieHeaders, cookieName) {
  if (!Array.isArray(setCookieHeaders)) return null;
  const prefix = `${cookieName}=`;
  for (const raw of setCookieHeaders) {
    if (raw.startsWith(prefix)) {
      return decodeURIComponent(raw.slice(prefix.length).split(';')[0]);
    }
  }
  return null;
}

function createAuthenticatedClient(app) {
  const agent = request.agent(app);
  let csrfToken = '';

  async function login(email, password, rememberMe = false) {
    const res = await agent.post('/api/login').send({ email, password, rememberMe });
    if (res.status === 200) {
      csrfToken = extractCookie(res.headers['set-cookie'], 'realm_csrf') || res.body.csrfToken || '';
    }
    return res;
  }

  return {
    agent,
    getCsrf: () => csrfToken,
    setCsrf: (v) => {
      csrfToken = v;
    },
    login,
    get: (url) => agent.get(url),
    post: (url, body) => agent.post(url).set('X-CSRF-Token', csrfToken).send(body),
    put: (url, body) => agent.put(url).set('X-CSRF-Token', csrfToken).send(body),
    patch: (url, body) => agent.patch(url).set('X-CSRF-Token', csrfToken).send(body),
    delete: (url) => agent.delete(url).set('X-CSRF-Token', csrfToken),
  };
}

async function seedAdmin(pool, email = 'admin@test.edu', password = 'AdminPassword123') {
  return ensureBootstrapAdmin(pool, {
    email,
    password,
    fullName: 'Test Admin',
    forceAdditional: true,
  });
}

module.exports = {
  setupTestContext,
  createAuthenticatedClient,
  seedAdmin,
  extractCookie,
};
