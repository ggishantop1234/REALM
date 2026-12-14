const { getPool, withTransaction } = require('../database/pool');
const { AppError } = require('../middleware/errorHandler');
const { requireNonEmptyString, validateEnum } = require('../middleware/validate');
const { genId, toIsoString, mapUserRow } = require('../utils/helpers');
const { parsePagination, formatPaginatedResult } = require('../utils/pagination');
const { createNotification } = require('./notificationService');

function mapMentorshipRow(row) {
  return {
    id: row.id,
    studentId: row.student_id,
    studentName: row.student_name,
    alumniId: row.alumni_id,
    alumniName: row.alumni_name,
    topic: row.topic,
    message: row.message,
    preferredTime: row.preferred_time || '',
    status: row.status,
    responseMessage: row.response_message || '',
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

async function listVerifiedAlumni(query = {}) {
  const pool = getPool();
  const pagination = parsePagination(query, { page: 1, limit: 50, maxLimit: 100 });

  const conditions = ["user_type = 'alumni'", 'verified = TRUE'];
  const params = [];
  let idx = 1;

  if (query.search && String(query.search).trim()) {
    const q = `%${String(query.search).trim()}%`;
    conditions.push(
      `(full_name ILIKE $${idx} OR branch ILIKE $${idx} OR course ILIKE $${idx} OR bio ILIKE $${idx} OR CAST(skills AS TEXT) ILIKE $${idx})`
    );
    params.push(q);
    idx += 1;
  }

  const whereSql = `WHERE ${conditions.join(' AND ')}`;
  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM users ${whereSql}`, params);
  const total = Number(countRes.rows[0]?.total || 0);

  const dataParams = [...params, pagination.limit, pagination.offset];
  const { rows } = await pool.query(
    `SELECT * FROM users ${whereSql} ORDER BY full_name ASC LIMIT $${idx} OFFSET $${idx + 1}`,
    dataParams
  );

  return formatPaginatedResult(rows.map(mapUserRow), total, pagination);
}

async function createMentorshipRequest(user, payload) {
  const alumniId = requireNonEmptyString(payload.alumniId, 'alumniId', { min: 1, max: 120 });
  const topic = requireNonEmptyString(payload.topic, 'topic', { min: 3, max: 200 });
  const message = requireNonEmptyString(payload.message, 'message', { min: 5, max: 2000 });
  const preferredTime =
    payload.preferredTime !== undefined && payload.preferredTime !== null
      ? String(payload.preferredTime).trim().slice(0, 120)
      : '';

  if (alumniId === user.id) {
    throw new AppError(400, 'You cannot send a mentorship request to yourself');
  }

  return withTransaction(async (client) => {
    const { rows: alumniRows } = await client.query('SELECT * FROM users WHERE id = $1', [
      alumniId,
    ]);
    if (alumniRows.length === 0 || alumniRows[0].user_type !== 'alumni') {
      throw new AppError(404, 'Alumni mentor not found');
    }
    const alumni = alumniRows[0];
    if (!alumni.verified) {
      throw new AppError(400, 'Selected alumni mentor is not yet verified');
    }

    const existingPending = await client.query(
      `SELECT id FROM mentorship_requests
       WHERE student_id = $1 AND alumni_id = $2 AND status = 'pending'`,
      [user.id, alumniId]
    );
    if (existingPending.rows.length > 0) {
      throw new AppError(409, 'You already have a pending mentorship request with this mentor');
    }

    const id = genId('mnt');
    const { rows } = await client.query(
      `INSERT INTO mentorship_requests (
        id, student_id, student_name, alumni_id, alumni_name,
        topic, message, preferred_time, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
      RETURNING *`,
      [id, user.id, user.fullName, alumni.id, alumni.full_name, topic, message, preferredTime]
    );

    await createNotification(client, {
      userId: alumni.id,
      title: 'Mentorship Request',
      message: `${user.fullName} requested mentorship on: ${topic}`,
      type: 'info',
    });

    return mapMentorshipRow(rows[0]);
  });
}

async function listMentorshipRequests(user) {
  const pool = getPool();
  let result;
  if (user.userType === 'admin') {
    result = await pool.query('SELECT * FROM mentorship_requests ORDER BY created_at DESC');
  } else if (user.userType === 'student') {
    result = await pool.query(
      'SELECT * FROM mentorship_requests WHERE student_id = $1 ORDER BY created_at DESC',
      [user.id]
    );
  } else {
    result = await pool.query(
      'SELECT * FROM mentorship_requests WHERE alumni_id = $1 ORDER BY created_at DESC',
      [user.id]
    );
  }
  return result.rows.map(mapMentorshipRow);
}

async function updateMentorshipStatus(requestId, user, payload) {
  const status = validateEnum(payload.status, 'status', ['accepted', 'rejected', 'completed']);
  const responseMessage =
    payload.responseMessage !== undefined && payload.responseMessage !== null
      ? String(payload.responseMessage).trim().slice(0, 1000)
      : null;

  return withTransaction(async (client) => {
    const { rows: existingRows } = await client.query(
      'SELECT * FROM mentorship_requests WHERE id = $1',
      [requestId]
    );
    if (existingRows.length === 0) {
      throw new AppError(404, 'Mentorship request not found');
    }
    const existing = existingRows[0];

    if (existing.alumni_id !== user.id && user.userType !== 'admin') {
      throw new AppError(403, 'Not authorized to manage this mentorship request');
    }

    const { rows } = await client.query(
      `UPDATE mentorship_requests
       SET status = $1,
           response_message = COALESCE($2, response_message),
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [status, responseMessage, requestId]
    );

    await createNotification(client, {
      userId: existing.student_id,
      title: 'Mentorship Update',
      message: `Your mentorship request "${existing.topic}" was ${status} by ${existing.alumni_name}`,
      type: status === 'accepted' ? 'success' : 'info',
    });

    return mapMentorshipRow(rows[0]);
  });
}

module.exports = {
  listVerifiedAlumni,
  createMentorshipRequest,
  listMentorshipRequests,
  updateMentorshipStatus,
};
