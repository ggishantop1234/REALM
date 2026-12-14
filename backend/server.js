const { getConfig } = require('./src/config/env');
const { getPool, closePool } = require('./src/database/pool');
const { runMigrations } = require('./src/database/migrator');
const { ensureBootstrapAdmin } = require('./src/database/seedAdmin');
const { createApp } = require('./src/app');

async function startServer() {
  const config = getConfig();
  const pool = getPool();

  await pool.query('SELECT 1');
  const migrationResult = await runMigrations(pool);
  if (migrationResult.applied.length > 0) {
    console.log(`[db] Applied migrations: ${migrationResult.applied.join(', ')}`);
  }

  const adminResult = await ensureBootstrapAdmin(pool);
  if (adminResult.created) {
    console.log(`[init] Created bootstrap administrator: ${adminResult.email}`);
  } else if (!config.isProduction) {
    const adminCheck = await pool.query("SELECT 1 FROM users WHERE user_type = 'admin' LIMIT 1");
    if (adminCheck.rows.length === 0) {
      console.warn(
        '[init] No administrator account found. Run `npm run seed:admin -- --email ... --password ...` or set ADMIN_BOOTSTRAP_EMAIL / ADMIN_BOOTSTRAP_PASSWORD.'
      );
    }
  }

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(
      `[server] REALM listening on http://localhost:${config.port} (env: ${config.nodeEnv}, db: ${pool.isPgMem ? 'pg-mem' : 'postgresql'})`
    );
  });

  const shutdown = async (signal) => {
    console.log(`[server] ${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
    setTimeout(() => {
      console.error('[server] Forced shutdown after timeout');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  return { app, server, pool };
}

if (require.main === module) {
  startServer().catch(async (err) => {
    console.error('[startup] Failed to start REALM:', err.message);
    await closePool();
    process.exit(1);
  });
}

module.exports = { startServer };
