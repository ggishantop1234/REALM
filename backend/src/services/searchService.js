const { getPool } = require('../database/pool');
const { formatDateOnly, toIsoString, mapUserRow } = require('../utils/helpers');

async function globalSearch(rawQuery) {
  const q = typeof rawQuery === 'string' ? rawQuery.trim() : '';
  if (q.length < 2) {
    return { events: [], articles: [], questions: [], alumni: [] };
  }

  const pattern = `%${q}%`;
  const pool = getPool();

  const [evRes, artRes, qRes, alRes] = await Promise.all([
    pool.query(
      `SELECT id, title, description, event_date, event_time, event_type, location, tags
       FROM events
       WHERE status = 'active'
         AND (title ILIKE $1 OR description ILIKE $1 OR CAST(tags AS TEXT) ILIKE $1)
       ORDER BY event_date ASC
       LIMIT 5`,
      [pattern]
    ),
    pool.query(
      `SELECT id, title, author_name, tags, created_at
       FROM articles
       WHERE published = TRUE
         AND (title ILIKE $1 OR content ILIKE $1 OR author_name ILIKE $1 OR CAST(tags AS TEXT) ILIKE $1)
       ORDER BY created_at DESC
       LIMIT 5`,
      [pattern]
    ),
    pool.query(
      `SELECT id, title, asked_by_name, solved, tags, created_at
       FROM questions
       WHERE title ILIKE $1 OR content ILIKE $1 OR CAST(tags AS TEXT) ILIKE $1
       ORDER BY created_at DESC
       LIMIT 5`,
      [pattern]
    ),
    pool.query(
      `SELECT *
       FROM users
       WHERE user_type = 'alumni' AND verified = TRUE
         AND (full_name ILIKE $1 OR branch ILIKE $1 OR course ILIKE $1 OR bio ILIKE $1 OR CAST(skills AS TEXT) ILIKE $1)
       ORDER BY full_name ASC
       LIMIT 5`,
      [pattern]
    ),
  ]);

  return {
    events: evRes.rows.map((e) => ({
      id: e.id,
      title: e.title,
      description: e.description,
      date: formatDateOnly(e.event_date),
      time: e.event_time,
      type: e.event_type,
      location: e.location,
      tags: Array.isArray(e.tags) ? e.tags : [],
    })),
    articles: artRes.rows.map((a) => ({
      id: a.id,
      title: a.title,
      authorName: a.author_name,
      tags: Array.isArray(a.tags) ? a.tags : [],
      createdAt: toIsoString(a.created_at),
    })),
    questions: qRes.rows.map((item) => ({
      id: item.id,
      title: item.title,
      askedByName: item.asked_by_name,
      solved: Boolean(item.solved),
      tags: Array.isArray(item.tags) ? item.tags : [],
      createdAt: toIsoString(item.created_at),
    })),
    alumni: alRes.rows.map(mapUserRow),
  };
}

module.exports = { globalSearch };
