require('dotenv').config();

const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
    throw new Error('DATABASE_URL is required. Set it in backend/.env before using PostgreSQL features.');
}

const sslEnabled = process.env.PG_SSL === 'true';

const pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: sslEnabled ? { rejectUnauthorized: false } : false
});

module.exports = pool;
