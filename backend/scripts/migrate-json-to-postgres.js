require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { pool } = require('../db/repositories');

const dbPath = path.join(__dirname, '../../database');

function readJson(fileName) {
    const filepath = path.join(dbPath, fileName);
    if (!fs.existsSync(filepath)) return [];
    const raw = fs.readFileSync(filepath, 'utf8');
    return JSON.parse(raw);
}

async function migrateUsers(client, users) {
    for (const user of users) {
        await client.query(
            `
            INSERT INTO users (
                id, full_name, email, password_hash, user_type, course, branch, year,
                enrollment_number, verified, profile_image, bio, login_attempts,
                locked_until, last_active, created_at
            ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8,
                $9, $10, $11, $12, $13,
                $14, $15, $16
            )
            ON CONFLICT (id) DO NOTHING
            `,
            [
                user.id,
                user.fullName,
                (user.email || '').toLowerCase(),
                user.password,
                user.userType,
                user.course || 'Unknown',
                user.branch || 'Unknown',
                user.year || new Date().getFullYear(),
                user.enrollmentNumber || `AUTO-${user.id}`,
                Boolean(user.verified),
                user.profileImage || null,
                user.bio || '',
                user.loginAttempts || 0,
                user.lockedUntil || null,
                user.lastActive || null,
                user.createdAt || new Date().toISOString()
            ]
        );
    }
}

async function migrateEvents(client, events) {
    for (const event of events) {
        await client.query(
            `
            INSERT INTO events (
                id, title, description, event_date, event_time, type, max_participants,
                created_by, created_by_name, status, location, created_at
            ) VALUES (
                $1, $2, $3, $4, $5, $6, $7,
                $8, $9, $10, $11, $12
            )
            ON CONFLICT (id) DO NOTHING
            `,
            [
                event.id,
                event.title,
                event.description || '',
                event.date,
                event.time || '00:00',
                event.type || 'general',
                event.maxParticipants || 1,
                event.createdBy,
                event.createdByName || 'Unknown',
                event.status || 'active',
                event.location || 'TBD',
                event.createdAt || new Date().toISOString()
            ]
        );

        for (const participantId of event.participants || []) {
            await client.query(
                `INSERT INTO event_participants (event_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
                [event.id, participantId]
            );
        }

        for (const tag of event.tags || []) {
            await client.query(
                `INSERT INTO event_tags (event_id, tag) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
                [event.id, tag]
            );
        }
    }
}

async function migrateArticles(client, articles) {
    for (const article of articles) {
        await client.query(
            `
            INSERT INTO articles (
                id, title, content, author_id, author_name, published, views, likes,
                featured, read_time, created_at
            ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8,
                $9, $10, $11
            )
            ON CONFLICT (id) DO NOTHING
            `,
            [
                article.id,
                article.title,
                article.content || '',
                article.authorId,
                article.authorName || 'Unknown',
                article.published !== false,
                article.views || 0,
                article.likes || 0,
                Boolean(article.featured),
                article.readTime || null,
                article.createdAt || new Date().toISOString()
            ]
        );

        for (const tag of article.tags || []) {
            await client.query(
                `INSERT INTO article_tags (article_id, tag) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
                [article.id, tag]
            );
        }
    }
}

async function run() {
    const users = readJson('users.json');
    const events = readJson('events.json');
    const articles = readJson('articles.json');

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await migrateUsers(client, users);
        await migrateEvents(client, events);
        await migrateArticles(client, articles);
        await client.query('COMMIT');

        console.log(`✅ Migrated ${users.length} users, ${events.length} events, ${articles.length} articles.`);
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('❌ Migration failed:', error.message);
        process.exitCode = 1;
    } finally {
        client.release();
        await pool.end();
    }
}

run();
