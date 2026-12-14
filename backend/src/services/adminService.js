const { getPool, withTransaction } = require('../database/pool');
const { AppError } = require('../middleware/errorHandler');
const { requireNonEmptyString, validateEnum } = require('../middleware/validate');
const { mapUserRow } = require('../utils/helpers');
const { parsePagination, formatPaginatedResult } = require('../utils/pagination');
const { createNotification } = require('./notificationService');

async function listUsers(query = {}) {
  const pool = getPool();
  const pagination = parsePagination(query);

  const conditions = [];
  const params = [];
  let idx = 1;

  if (query.userType) {
    const userType = validateEnum(String(query.userType).trim(), 'userType', [
      'student',
      'alumni',
      'admin',
    ]);
    conditions.push(`user_type = $${idx++}`);
    params.push(userType);
  }

  if (query.verified !== undefined && query.verified !== '') {
    conditions.push(`verified = $${idx++}`);
    params.push(query.verified === 'true' || query.verified === true);
  }

  if (query.search && String(query.search).trim()) {
    const q = `%${String(query.search).trim()}%`;
    conditions.push(
      `(full_name ILIKE $${idx} OR email ILIKE $${idx} OR branch ILIKE $${idx} OR course ILIKE $${idx} OR enrollment_number ILIKE $${idx})`
    );
    params.push(q);
    idx += 1;
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM users ${whereSql}`, params);
  const total = Number(countRes.rows[0]?.total || 0);

  const dataParams = [...params, pagination.limit, pagination.offset];
  const { rows } = await pool.query(
    `SELECT * FROM users ${whereSql} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
    dataParams
  );

  return formatPaginatedResult(rows.map(mapUserRow), total, pagination);
}

async function verifyUser(targetUserId) {
  return withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM users WHERE id = $1', [targetUserId]);
    if (rows.length === 0) {
      throw new AppError(404, 'User not found');
    }

    const { rows: updatedRows } = await client.query(
      'UPDATE users SET verified = TRUE, updated_at = NOW() WHERE id = $1 RETURNING *',
      [targetUserId]
    );

    if (!rows[0].verified) {
      await createNotification(client, {
        userId: targetUserId,
        title: 'Account Verified!',
        message: 'Your REALM account has been verified. You now have full access.',
        type: 'success',
      });
    }

    return mapUserRow(updatedRows[0]);
  });
}

async function deleteUser(targetUserId, actor) {
  if (targetUserId === actor.id) {
    throw new AppError(400, 'You cannot delete your own account');
  }

  const pool = getPool();
  const { rows } = await pool.query('SELECT id, user_type FROM users WHERE id = $1', [
    targetUserId,
  ]);
  if (rows.length === 0) {
    throw new AppError(404, 'User not found');
  }
  if (rows[0].user_type === 'admin' || rows[0].id === 'admin-001') {
    throw new AppError(400, 'Cannot delete administrator accounts');
  }

  await pool.query('DELETE FROM users WHERE id = $1', [targetUserId]);
}

async function getAdminStats() {
  const pool = getPool();
  const last30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const last7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [
    totalUsers,
    students,
    alumni,
    verified,
    pending,
    newLast30,
    newLast7,
    events,
    activeEvents,
    articles,
    questions,
    answeredQuestions,
    mentorshipRequests,
    pendingMentorship,
  ] = await Promise.all([
    pool.query("SELECT COUNT(*)::int AS cnt FROM users WHERE user_type <> 'admin'"),
    pool.query("SELECT COUNT(*)::int AS cnt FROM users WHERE user_type = 'student'"),
    pool.query("SELECT COUNT(*)::int AS cnt FROM users WHERE user_type = 'alumni'"),
    pool.query(
      "SELECT COUNT(*)::int AS cnt FROM users WHERE verified = TRUE AND user_type <> 'admin'"
    ),
    pool.query(
      "SELECT COUNT(*)::int AS cnt FROM users WHERE verified = FALSE AND user_type <> 'admin'"
    ),
    pool.query('SELECT COUNT(*)::int AS cnt FROM users WHERE created_at >= $1', [last30]),
    pool.query('SELECT COUNT(*)::int AS cnt FROM users WHERE created_at >= $1', [last7]),
    pool.query('SELECT COUNT(*)::int AS cnt FROM events'),
    pool.query(
      "SELECT COUNT(*)::int AS cnt FROM events WHERE status = 'active' AND event_date >= CURRENT_DATE"
    ),
    pool.query('SELECT COUNT(*)::int AS cnt FROM articles WHERE published = TRUE'),
    pool.query('SELECT COUNT(*)::int AS cnt FROM questions'),
    pool.query('SELECT COUNT(DISTINCT question_id)::int AS cnt FROM answers'),
    pool.query('SELECT COUNT(*)::int AS cnt FROM mentorship_requests'),
    pool.query("SELECT COUNT(*)::int AS cnt FROM mentorship_requests WHERE status = 'pending'"),
  ]);

  return {
    users: {
      total: Number(totalUsers.rows[0]?.cnt || 0),
      students: Number(students.rows[0]?.cnt || 0),
      alumni: Number(alumni.rows[0]?.cnt || 0),
      verified: Number(verified.rows[0]?.cnt || 0),
      pending: Number(pending.rows[0]?.cnt || 0),
      newLast30: Number(newLast30.rows[0]?.cnt || 0),
      newLast7: Number(newLast7.rows[0]?.cnt || 0),
    },
    content: {
      events: Number(events.rows[0]?.cnt || 0),
      activeEvents: Number(activeEvents.rows[0]?.cnt || 0),
      articles: Number(articles.rows[0]?.cnt || 0),
      questions: Number(questions.rows[0]?.cnt || 0),
      answeredQuestions: Number(answeredQuestions.rows[0]?.cnt || 0),
      mentorshipRequests: Number(mentorshipRequests.rows[0]?.cnt || 0),
      pendingMentorship: Number(pendingMentorship.rows[0]?.cnt || 0),
    },
  };
}

async function broadcastNotification({ title, message, targetType }) {
  const cleanTitle = requireNonEmptyString(title, 'title', { min: 2, max: 200 });
  const cleanMessage = requireNonEmptyString(message, 'message', { min: 2, max: 2000 });

  let filterSql = "user_type <> 'admin'";
  const params = [];
  if (targetType) {
    const validTarget = validateEnum(targetType, 'targetType', ['student', 'alumni']);
    filterSql = 'user_type = $1';
    params.push(validTarget);
  }

  return withTransaction(async (client) => {
    const { rows: targets } = await client.query(`SELECT id FROM users WHERE ${filterSql}`, params);
    for (const target of targets) {
      await createNotification(client, {
        userId: target.id,
        title: cleanTitle,
        message: cleanMessage,
        type: 'info',
      });
    }
    return { count: targets.length };
  });
}

module.exports = {
  listUsers,
  verifyUser,
  deleteUser,
  getAdminStats,
  broadcastNotification,
};
