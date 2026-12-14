const { Pool } = require('pg');
const { getConfig } = require('../config/env');

let activePool = null;

function createPgMemPool() {
  const { newDb } = require('pg-mem');
  const mem = newDb({ autoCreateForeignKeyIndices: true });
  const pgAdapter = mem.adapters.createPg();
  const pool = new pgAdapter.Pool();
  pool.isPgMem = true;
  return pool;
}

function createPool(overrideConfig = null) {
  const config = overrideConfig || getConfig();

  if (config.databaseUrl && !config.usePgMem) {
    const pool = new Pool({
      connectionString: config.databaseUrl,
      ssl: config.dbSsl
        ? { rejectUnauthorized: config.dbSslRejectUnauthorized }
        : false,
      max: Number.parseInt(process.env.DB_POOL_MAX || '20', 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
    pool.isPgMem = false;
    pool.on('error', (err) => {
      console.error('[db] Unexpected idle client error:', err.message);
    });
    return pool;
  }

  if (config.usePgMem || config.nodeEnv === 'test') {
    return createPgMemPool();
  }

  throw new Error(
    'FATAL: DATABASE_URL is required to connect to PostgreSQL. ' +
      'Start PostgreSQL (e.g. `docker compose up -d`), set DATABASE_URL in .env, ' +
      'or set USE_PG_MEM=true for ephemeral in-memory development.'
  );
}

function getPool() {
  if (!activePool) {
    activePool = createPool();
  }
  return activePool;
}

function setPool(pool) {
  activePool = pool;
}

async function withTransaction(fn, pool = getPool()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('[db] Rollback error:', rollbackErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

async function closePool() {
  if (activePool) {
    await activePool.end();
    activePool = null;
  }
}

module.exports = {
  createPool,
  createPgMemPool,
  getPool,
  setPool,
  withTransaction,
  closePool,
};
