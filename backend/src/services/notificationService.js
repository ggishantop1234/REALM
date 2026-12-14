const { getPool } = require('../database/pool');
const { AppError } = require('../middleware/errorHandler');
const { genId, toIsoString, buildInPlaceholders } = require('../utils/helpers');

function mapNotificationRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    message: row.message,
    type: row.type,
    read: Boolean(row.read),
    createdAt: toIsoString(row.created_at),
  };
}

async function createNotification(dbClient, { userId, title, message, type = 'info' }) {
  const client = dbClient || getPool();
  const id = genId('ntf');
  const { rows } = await client.query(
    `INSERT INTO notifications (id, user_id, title, message, type, read)
     VALUES ($1, $2, $3, $4, $5, FALSE)
     RETURNING *`,
    [id, userId, title, message, type]
  );
  return mapNotificationRow(rows[0]);
}

async function getUserNotifications(userId, { limit = 50, unreadOnly = false } = {}) {
  const pool = getPool();
  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 50, 1), 100);
  const whereClause = unreadOnly ? 'WHERE user_id = $1 AND read = FALSE' : 'WHERE user_id = $1';
  const { rows } = await pool.query(
    `SELECT * FROM notifications ${whereClause} ORDER BY created_at DESC LIMIT $2`,
    [userId, safeLimit]
  );
  return rows.map(mapNotificationRow);
}

async function markNotificationsRead(userId, { notificationIds, markAll = false }) {
  const pool = getPool();
  if (markAll) {
    const result = await pool.query(
      'UPDATE notifications SET read = TRUE WHERE user_id = $1 AND read = FALSE',
      [userId]
    );
    return { updated: result.rowCount || 0 };
  }

  if (!Array.isArray(notificationIds) || notificationIds.length === 0) {
    throw new AppError(400, 'notificationIds must be a non-empty array or markAll must be true');
  }

  const cleanIds = [
    ...new Set(
      notificationIds
        .filter((id) => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim())
    ),
  ];
  if (cleanIds.length === 0) {
    throw new AppError(400, 'notificationIds must contain valid string IDs');
  }

  const placeholders = buildInPlaceholders(cleanIds, 2);
  const result = await pool.query(
    `UPDATE notifications SET read = TRUE WHERE user_id = $1 AND id IN (${placeholders})`,
    [userId, ...cleanIds]
  );
  return { updated: result.rowCount || 0 };
}

module.exports = {
  createNotification,
  getUserNotifications,
  markNotificationsRead,
};
