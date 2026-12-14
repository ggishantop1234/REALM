const { getPool, withTransaction } = require('../database/pool');
const { AppError } = require('../middleware/errorHandler');
const {
  requireNonEmptyString,
  validateDateString,
  validateTimeString,
  validateIntRange,
  validateEnum,
} = require('../middleware/validate');
const {
  genId,
  formatDateOnly,
  toIsoString,
  parseTags,
  buildInPlaceholders,
} = require('../utils/helpers');
const { parsePagination, formatPaginatedResult } = require('../utils/pagination');
const { createNotification } = require('./notificationService');

const EVENT_TYPES = ['workshop', 'webinar', 'networking', 'ama', 'seminar', 'other'];
const EVENT_STATUSES = ['active', 'cancelled', 'completed'];

function mapEventRow(row, participantIds = []) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    date: formatDateOnly(row.event_date),
    time: row.event_time,
    type: row.event_type,
    maxParticipants: row.max_participants,
    location: row.location,
    tags: Array.isArray(row.tags) ? row.tags : [],
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    participants: participantIds,
    participantCount: participantIds.length,
    status: row.status,
    featured: Boolean(row.featured),
    createdAt: toIsoString(row.created_at),
  };
}

async function getParticipantMap(pool, eventIds) {
  if (!eventIds.length) return new Map();
  const placeholders = buildInPlaceholders(eventIds, 1);
  const { rows } = await pool.query(
    `SELECT event_id, user_id FROM event_participants WHERE event_id IN (${placeholders}) ORDER BY registered_at ASC`,
    eventIds
  );
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.event_id)) map.set(r.event_id, []);
    map.get(r.event_id).push(r.user_id);
  }
  return map;
}

async function listEvents(query = {}) {
  const pool = getPool();
  const pagination = parsePagination(query);

  const conditions = [];
  const params = [];
  let idx = 1;

  const statusFilter = query.status && EVENT_STATUSES.includes(query.status) ? query.status : 'active';
  if (query.includeAllStatuses !== 'true') {
    conditions.push(`status = $${idx++}`);
    params.push(statusFilter);
  }

  if (query.type) {
    const cleanType = String(query.type).trim().toLowerCase();
    conditions.push(`event_type = $${idx++}`);
    params.push(cleanType);
  }

  if (query.dateFrom) {
    const df = validateDateString(query.dateFrom, 'dateFrom');
    conditions.push(`event_date >= $${idx++}`);
    params.push(df);
  }

  if (query.dateTo) {
    const dt = validateDateString(query.dateTo, 'dateTo');
    conditions.push(`event_date <= $${idx++}`);
    params.push(dt);
  }

  if (query.search && String(query.search).trim()) {
    const q = `%${String(query.search).trim()}%`;
    conditions.push(
      `(title ILIKE $${idx} OR description ILIKE $${idx} OR CAST(tags AS TEXT) ILIKE $${idx})`
    );
    params.push(q);
    idx += 1;
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM events ${whereSql}`, params);
  const total = Number(countRes.rows[0]?.total || 0);

  const dataParams = [...params, pagination.limit, pagination.offset];
  const { rows } = await pool.query(
    `SELECT * FROM events ${whereSql} ORDER BY event_date ASC, event_time ASC LIMIT $${idx} OFFSET $${idx + 1}`,
    dataParams
  );

  const participantMap = await getParticipantMap(
    pool,
    rows.map((r) => r.id)
  );
  const events = rows.map((row) => mapEventRow(row, participantMap.get(row.id) || []));

  return formatPaginatedResult(events, total, pagination);
}

async function getEventById(eventId, requester = null) {
  const pool = getPool();
  const { rows } = await pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
  if (rows.length === 0) {
    throw new AppError(404, 'Event not found');
  }
  const eventRow = rows[0];
  const isOwnerOrAdmin =
    requester && (requester.userType === 'admin' || requester.id === eventRow.created_by);

  if (eventRow.status !== 'active' && !isOwnerOrAdmin) {
    throw new AppError(404, 'Event not found');
  }

  const participantMap = await getParticipantMap(pool, [eventId]);
  const event = mapEventRow(eventRow, participantMap.get(eventId) || []);

  if (isOwnerOrAdmin) {
    const pDetails = await pool.query(
      `SELECT u.id, u.full_name, u.user_type, u.course, u.branch, ep.registered_at
       FROM event_participants ep
       JOIN users u ON u.id = ep.user_id
       WHERE ep.event_id = $1
       ORDER BY ep.registered_at ASC`,
      [eventId]
    );
    event.participantDetails = pDetails.rows.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      userType: r.user_type,
      course: r.course,
      branch: r.branch,
      registeredAt: toIsoString(r.registered_at),
    }));
  }

  return event;
}

async function createEvent(user, payload) {
  const title = requireNonEmptyString(payload.title, 'title', { min: 3, max: 200 });
  const description = requireNonEmptyString(payload.description, 'description', {
    min: 10,
    max: 5000,
  });
  const date = validateDateString(payload.date, 'date');
  const time = validateTimeString(payload.time, 'time');
  const type = validateEnum(payload.type, 'type', EVENT_TYPES);
  const maxParticipants = validateIntRange(payload.maxParticipants, 'maxParticipants', 1, 10000, 50);
  const location = payload.location
    ? requireNonEmptyString(payload.location, 'location', { min: 1, max: 255 })
    : 'Virtual';
  const tags = parseTags(payload.tags);

  const pool = getPool();
  const id = genId('ev');

  const { rows } = await pool.query(
    `INSERT INTO events (
      id, title, description, event_date, event_time, event_type,
      max_participants, location, tags, created_by, created_by_name, status, featured
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, 'active', FALSE)
    RETURNING *`,
    [id, title, description, date, time, type, maxParticipants, location, JSON.stringify(tags), user.id, user.fullName]
  );

  return mapEventRow(rows[0], []);
}

async function updateEvent(eventId, user, payload) {
  const pool = getPool();
  const { rows: existingRows } = await pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
  if (existingRows.length === 0) {
    throw new AppError(404, 'Event not found');
  }
  const existing = existingRows[0];
  if (existing.created_by !== user.id && user.userType !== 'admin') {
    throw new AppError(403, 'Not authorized to modify this event');
  }

  const title =
    payload.title !== undefined
      ? requireNonEmptyString(payload.title, 'title', { min: 3, max: 200 })
      : existing.title;
  const description =
    payload.description !== undefined
      ? requireNonEmptyString(payload.description, 'description', { min: 10, max: 5000 })
      : existing.description;
  const date =
    payload.date !== undefined
      ? validateDateString(payload.date, 'date')
      : formatDateOnly(existing.event_date);
  const time =
    payload.time !== undefined ? validateTimeString(payload.time, 'time') : existing.event_time;
  const type =
    payload.type !== undefined ? validateEnum(payload.type, 'type', EVENT_TYPES) : existing.event_type;
  const maxParticipants =
    payload.maxParticipants !== undefined
      ? validateIntRange(payload.maxParticipants, 'maxParticipants', 1, 10000)
      : existing.max_participants;
  const location =
    payload.location !== undefined
      ? requireNonEmptyString(payload.location, 'location', { min: 1, max: 255 })
      : existing.location;
  const tags = payload.tags !== undefined ? parseTags(payload.tags) : existing.tags || [];
  const status =
    payload.status !== undefined
      ? validateEnum(payload.status, 'status', EVENT_STATUSES)
      : existing.status;

  const participantMap = await getParticipantMap(pool, [eventId]);
  const participantIds = participantMap.get(eventId) || [];
  if (maxParticipants < participantIds.length) {
    throw new AppError(
      400,
      `maxParticipants cannot be less than current registrations (${participantIds.length})`
    );
  }

  const { rows } = await pool.query(
    `UPDATE events
     SET title = $1, description = $2, event_date = $3, event_time = $4, event_type = $5,
         max_participants = $6, location = $7, tags = $8::jsonb, status = $9, updated_at = NOW()
     WHERE id = $10
     RETURNING *`,
    [title, description, date, time, type, maxParticipants, location, JSON.stringify(tags), status, eventId]
  );

  return mapEventRow(rows[0], participantIds);
}

async function deleteEvent(eventId, user) {
  const pool = getPool();
  const { rows } = await pool.query('SELECT id, created_by FROM events WHERE id = $1', [eventId]);
  if (rows.length === 0) {
    throw new AppError(404, 'Event not found');
  }
  if (rows[0].created_by !== user.id && user.userType !== 'admin') {
    throw new AppError(403, 'Not authorized to delete this event');
  }
  await pool.query('DELETE FROM events WHERE id = $1', [eventId]);
}

async function registerForEvent(eventId, user) {
  return withTransaction(async (client) => {
    const { rows: eventRows } = await client.query(
      'SELECT * FROM events WHERE id = $1 FOR UPDATE',
      [eventId]
    );
    if (eventRows.length === 0) {
      throw new AppError(404, 'Event not found');
    }
    const event = eventRows[0];
    if (event.status !== 'active') {
      throw new AppError(400, 'Registration is only open for active events');
    }

    const existingReg = await client.query(
      'SELECT 1 FROM event_participants WHERE event_id = $1 AND user_id = $2',
      [eventId, user.id]
    );
    if (existingReg.rows.length > 0) {
      throw new AppError(409, 'Already registered for this event');
    }

    const countRes = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM event_participants WHERE event_id = $1',
      [eventId]
    );
    const currentCount = Number(countRes.rows[0]?.cnt || 0);
    if (currentCount >= event.max_participants) {
      throw new AppError(409, 'Event is full');
    }

    await client.query(
      'INSERT INTO event_participants (event_id, user_id) VALUES ($1, $2)',
      [eventId, user.id]
    );

    if (event.created_by && event.created_by !== user.id) {
      await createNotification(client, {
        userId: event.created_by,
        title: 'New Event Registration',
        message: `${user.fullName} registered for "${event.title}"`,
        type: 'info',
      });
    }

    return {
      eventId,
      participantCount: currentCount + 1,
    };
  });
}

async function unregisterFromEvent(eventId, user) {
  const pool = getPool();
  const { rows } = await pool.query('SELECT id FROM events WHERE id = $1', [eventId]);
  if (rows.length === 0) {
    throw new AppError(404, 'Event not found');
  }

  const res = await pool.query(
    'DELETE FROM event_participants WHERE event_id = $1 AND user_id = $2',
    [eventId, user.id]
  );
  if (res.rowCount === 0) {
    throw new AppError(400, 'You are not registered for this event');
  }
}

async function getMyEvents(userId, scope = 'created') {
  const pool = getPool();
  let rows;
  if (scope === 'registered') {
    const result = await pool.query(
      `SELECT e.* FROM events e
       JOIN event_participants ep ON ep.event_id = e.id
       WHERE ep.user_id = $1
       ORDER BY e.event_date ASC`,
      [userId]
    );
    rows = result.rows;
  } else {
    const result = await pool.query(
      'SELECT * FROM events WHERE created_by = $1 ORDER BY event_date ASC, created_at DESC',
      [userId]
    );
    rows = result.rows;
  }

  const participantMap = await getParticipantMap(
    pool,
    rows.map((r) => r.id)
  );
  return rows.map((row) => mapEventRow(row, participantMap.get(row.id) || []));
}

module.exports = {
  listEvents,
  getEventById,
  createEvent,
  updateEvent,
  deleteEvent,
  registerForEvent,
  unregisterFromEvent,
  getMyEvents,
};
