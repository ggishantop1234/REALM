const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPgMemPool } = require('../src/database/pool');
const { runMigrations } = require('../src/database/migrator');
const { migrateJsonToPostgres } = require('../src/database/migrateFromJson');
const { getConfig } = require('../src/config/env');

describe('JSON-to-PostgreSQL Migration and Production Config Validation', () => {
  it('migrates JSON records idempotently and reports malformed records', async () => {
    const pool = createPgMemPool();
    await runMigrations(pool);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'realm-mig-'));
    try {
      fs.writeFileSync(
        path.join(tmpDir, 'users.json'),
        JSON.stringify([
          {
            id: 'u-1',
            fullName: 'Migrated Student',
            email: 'mig@realm.test',
            password: '$2b$10$abcdefghijklmnopqrstuv',
            userType: 'student',
            course: 'B.Tech',
            branch: 'CSE',
            year: 2026,
            enrollmentNumber: 'M-001',
            verified: true,
          },
          {
            id: 'bad-user',
            fullName: 'Broken User',
          },
        ])
      );
      fs.writeFileSync(
        path.join(tmpDir, 'events.json'),
        JSON.stringify([
          {
            id: 'ev-1',
            title: 'Migrated Event',
            description: 'Preserved event',
            date: '2026-08-01',
            time: '10:00',
            type: 'workshop',
            maxParticipants: 25,
            createdBy: 'u-1',
            createdByName: 'Migrated Student',
            participants: ['u-1'],
          },
        ])
      );

      const firstRun = await migrateJsonToPostgres(pool, tmpDir);
      assert.equal(firstRun.migrated.users, 1);
      assert.equal(firstRun.migrated.events, 1);
      assert.equal(firstRun.migrated.eventParticipants, 1);
      assert.equal(firstRun.rejected.length, 1);
      assert.equal(firstRun.rejected[0].id, 'bad-user');

      // Second run skips existing records safely
      const secondRun = await migrateJsonToPostgres(pool, tmpDir);
      assert.equal(secondRun.migrated.users, 0);
      assert.equal(secondRun.skippedExisting.users, 1);
      assert.equal(secondRun.skippedExisting.events, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      await pool.end();
    }
  });

  it('fails clearly in production when DATABASE_URL or JWT_SECRET is missing', () => {
    const prevEnv = {
      NODE_ENV: process.env.NODE_ENV,
      DATABASE_URL: process.env.DATABASE_URL,
      JWT_SECRET: process.env.JWT_SECRET,
      USE_PG_MEM: process.env.USE_PG_MEM,
    };

    try {
      process.env.NODE_ENV = 'production';
      delete process.env.DATABASE_URL;
      delete process.env.JWT_SECRET;
      delete process.env.USE_PG_MEM;

      assert.throws(() => getConfig(), /DATABASE_URL must be set in production/);

      process.env.DATABASE_URL = 'postgres://user:pass@localhost:5432/realm';
      assert.throws(() => getConfig(), /JWT_SECRET must be set in production/);
    } finally {
      process.env.NODE_ENV = prevEnv.NODE_ENV;
      if (prevEnv.DATABASE_URL !== undefined) process.env.DATABASE_URL = prevEnv.DATABASE_URL;
      else delete process.env.DATABASE_URL;
      if (prevEnv.JWT_SECRET !== undefined) process.env.JWT_SECRET = prevEnv.JWT_SECRET;
      else delete process.env.JWT_SECRET;
      if (prevEnv.USE_PG_MEM !== undefined) process.env.USE_PG_MEM = prevEnv.USE_PG_MEM;
      else delete process.env.USE_PG_MEM;
    }
  });
});
