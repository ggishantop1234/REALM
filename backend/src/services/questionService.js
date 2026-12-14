const { getPool, withTransaction } = require('../database/pool');
const { AppError } = require('../middleware/errorHandler');
const { requireNonEmptyString } = require('../middleware/validate');
const { genId, toIsoString, parseTags, buildInPlaceholders } = require('../utils/helpers');
const { parsePagination, formatPaginatedResult } = require('../utils/pagination');
const { createNotification } = require('./notificationService');

function mapAnswerRow(row) {
  return {
    id: row.id,
    questionId: row.question_id,
    content: row.content,
    answeredBy: row.answered_by,
    answeredByName: row.answered_by_name,
    answeredByType: row.answered_by_type,
    votes: Number(row.votes || 0),
    accepted: Boolean(row.accepted),
    createdAt: toIsoString(row.created_at),
  };
}

function mapQuestionRow(row, answers = []) {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    tags: Array.isArray(row.tags) ? row.tags : [],
    askedBy: row.asked_by,
    askedByName: row.asked_by_name,
    answers,
    votes: Number(row.votes || 0),
    views: Number(row.views || 0),
    solved: Boolean(row.solved),
    createdAt: toIsoString(row.created_at),
  };
}

async function hydrateQuestions(pool, rows) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = buildInPlaceholders(ids, 1);
  const { rows: answerRows } = await pool.query(
    `SELECT * FROM answers WHERE question_id IN (${placeholders}) ORDER BY accepted DESC, created_at ASC`,
    ids
  );

  const answerMap = new Map();
  for (const a of answerRows) {
    if (!answerMap.has(a.question_id)) answerMap.set(a.question_id, []);
    answerMap.get(a.question_id).push(mapAnswerRow(a));
  }

  return rows.map((row) => mapQuestionRow(row, answerMap.get(row.id) || []));
}

async function listQuestions(query = {}) {
  const pool = getPool();
  const pagination = parsePagination(query);

  const conditions = [];
  const params = [];
  let idx = 1;

  if (query.unanswered === 'true') {
    conditions.push('id NOT IN (SELECT question_id FROM answers)');
  }

  if (query.tag && String(query.tag).trim()) {
    conditions.push(`tags @> $${idx++}::jsonb`);
    params.push(JSON.stringify([String(query.tag).trim()]));
  }

  if (query.search && String(query.search).trim()) {
    const q = `%${String(query.search).trim()}%`;
    conditions.push(
      `(title ILIKE $${idx} OR content ILIKE $${idx} OR asked_by_name ILIKE $${idx} OR CAST(tags AS TEXT) ILIKE $${idx})`
    );
    params.push(q);
    idx += 1;
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS total FROM questions ${whereSql}`,
    params
  );
  const total = Number(countRes.rows[0]?.total || 0);

  const dataParams = [...params, pagination.limit, pagination.offset];
  const { rows } = await pool.query(
    `SELECT * FROM questions ${whereSql} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
    dataParams
  );

  const questions = await hydrateQuestions(pool, rows);
  return formatPaginatedResult(questions, total, pagination);
}

async function getQuestionById(questionId) {
  const pool = getPool();
  const { rows } = await pool.query('SELECT * FROM questions WHERE id = $1', [questionId]);
  if (rows.length === 0) {
    throw new AppError(404, 'Question not found');
  }
  const hydrated = await hydrateQuestions(pool, rows);
  return hydrated[0];
}

async function createQuestion(user, payload) {
  const title = requireNonEmptyString(payload.title, 'title', { min: 5, max: 250 });
  const content = requireNonEmptyString(payload.content, 'content', { min: 10, max: 10000 });
  const tags = parseTags(payload.tags);

  const pool = getPool();
  const id = genId('qst');
  const { rows } = await pool.query(
    `INSERT INTO questions (id, title, content, tags, asked_by, asked_by_name)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6)
     RETURNING *`,
    [id, title, content, JSON.stringify(tags), user.id, user.fullName]
  );

  return mapQuestionRow(rows[0], []);
}

async function addAnswer(questionId, user, payload) {
  const content = requireNonEmptyString(payload.content, 'content', { min: 2, max: 10000 });

  return withTransaction(async (client) => {
    const { rows: qRows } = await client.query('SELECT * FROM questions WHERE id = $1', [
      questionId,
    ]);
    if (qRows.length === 0) {
      throw new AppError(404, 'Question not found');
    }
    const question = qRows[0];

    const answerId = genId('ans');
    const { rows } = await client.query(
      `INSERT INTO answers (id, question_id, answered_by, answered_by_name, answered_by_type, content)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [answerId, questionId, user.id, user.fullName, user.userType, content]
    );

    if (question.asked_by && question.asked_by !== user.id) {
      await createNotification(client, {
        userId: question.asked_by,
        title: 'New Answer',
        message: `${user.fullName} answered: "${question.title}"`,
        type: 'info',
      });
    }

    return mapAnswerRow(rows[0]);
  });
}

async function acceptAnswer(questionId, answerId, user) {
  return withTransaction(async (client) => {
    const { rows: qRows } = await client.query('SELECT * FROM questions WHERE id = $1', [
      questionId,
    ]);
    if (qRows.length === 0) {
      throw new AppError(404, 'Question not found');
    }
    const question = qRows[0];

    if (question.asked_by !== user.id && user.userType !== 'admin') {
      throw new AppError(403, 'Only the question author can accept an answer');
    }

    const { rows: aRows } = await client.query(
      'SELECT * FROM answers WHERE id = $1 AND question_id = $2',
      [answerId, questionId]
    );
    if (aRows.length === 0) {
      throw new AppError(404, 'Answer not found for this question');
    }

    await client.query('UPDATE answers SET accepted = FALSE WHERE question_id = $1', [questionId]);
    await client.query('UPDATE answers SET accepted = TRUE WHERE id = $1', [answerId]);
    await client.query('UPDATE questions SET solved = TRUE, updated_at = NOW() WHERE id = $1', [
      questionId,
    ]);

    const answer = aRows[0];
    if (answer.answered_by && answer.answered_by !== user.id) {
      await createNotification(client, {
        userId: answer.answered_by,
        title: 'Answer Accepted!',
        message: `Your answer to "${question.title}" was marked as accepted.`,
        type: 'success',
      });
    }
  });
}

async function deleteQuestion(questionId, user) {
  const pool = getPool();
  const { rows } = await pool.query('SELECT id, asked_by FROM questions WHERE id = $1', [
    questionId,
  ]);
  if (rows.length === 0) {
    throw new AppError(404, 'Question not found');
  }
  if (rows[0].asked_by !== user.id && user.userType !== 'admin') {
    throw new AppError(403, 'Not authorized to delete this question');
  }
  await pool.query('DELETE FROM questions WHERE id = $1', [questionId]);
}

module.exports = {
  listQuestions,
  getQuestionById,
  createQuestion,
  addAnswer,
  acceptAnswer,
  deleteQuestion,
};
