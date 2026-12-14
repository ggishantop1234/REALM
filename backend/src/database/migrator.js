const fs = require('fs');
const path = require('path');
const { getConfig } = require('../config/env');
const { getPool, closePool } = require('./pool');

async function runMigrations(pool = getPool(), migrationsDir = getConfig().paths.migrationsDir) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(120) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const { rows } = await pool.query('SELECT version FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.version));
  const newlyApplied = [];

  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
      await client.query('COMMIT');
      newlyApplied.push(file);
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${err.message}`);
    } finally {
      client.release();
    }
  }

  return { applied: newlyApplied, totalMigrations: files.length };
}

if (require.main === module) {
  runMigrations()
    .then(async (result) => {
      console.log('[migrate] Applied:', result.applied.length ? result.applied.join(', ') : 'none (up to date)');
      await closePool();
    })
    .catch(async (err) => {
      console.error('[migrate] Error:', err.message);
      await closePool();
      process.exit(1);
    });
}

module.exports = { runMigrations };
