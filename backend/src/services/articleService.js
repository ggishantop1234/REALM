const { getPool, withTransaction } = require('../database/pool');
const { AppError } = require('../middleware/errorHandler');
const { requireNonEmptyString } = require('../middleware/validate');
const { genId, toIsoString, parseTags, buildInPlaceholders } = require('../utils/helpers');
const { parsePagination, formatPaginatedResult } = require('../utils/pagination');

function mapCommentRow(row) {
  return {
    id: row.id,
    articleId: row.article_id,
    authorId: row.author_id,
    authorName: row.author_name,
    content: row.content,
    createdAt: toIsoString(row.created_at),
  };
}

function mapArticleRow(row, { likeCount = 0, liked = false, comments = [] } = {}) {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    tags: Array.isArray(row.tags) ? row.tags : [],
    authorId: row.author_id,
    authorName: row.author_name,
    published: Boolean(row.published),
    views: Number(row.views || 0),
    likes: Number(row.base_likes || 0) + Number(likeCount || 0),
    liked: Boolean(liked),
    comments,
    commentCount: comments.length,
    featured: Boolean(row.featured),
    readTime: Number(row.read_time || 1),
    createdAt: toIsoString(row.created_at),
  };
}

async function hydrateArticles(pool, rows, requesterId = null) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = buildInPlaceholders(ids, 1);

  const [likesRes, commentsRes, userLikesRes] = await Promise.all([
    pool.query(
      `SELECT article_id, COUNT(*)::int AS cnt FROM article_likes WHERE article_id IN (${placeholders}) GROUP BY article_id`,
      ids
    ),
    pool.query(
      `SELECT * FROM article_comments WHERE article_id IN (${placeholders}) ORDER BY created_at ASC`,
      ids
    ),
    requesterId
      ? pool.query(
          `SELECT article_id FROM article_likes WHERE user_id = $1 AND article_id IN (${buildInPlaceholders(ids, 2)})`,
          [requesterId, ...ids]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const likeMap = new Map(likesRes.rows.map((r) => [r.article_id, Number(r.cnt)]));
  const likedSet = new Set(userLikesRes.rows.map((r) => r.article_id));
  const commentMap = new Map();
  for (const c of commentsRes.rows) {
    if (!commentMap.has(c.article_id)) commentMap.set(c.article_id, []);
    commentMap.get(c.article_id).push(mapCommentRow(c));
  }

  return rows.map((row) =>
    mapArticleRow(row, {
      likeCount: likeMap.get(row.id) || 0,
      liked: likedSet.has(row.id),
      comments: commentMap.get(row.id) || [],
    })
  );
}

async function listArticles(query = {}, requester = null) {
  const pool = getPool();
  const pagination = parsePagination(query);

  const conditions = [];
  const params = [];
  let idx = 1;

  const isAdmin = requester && requester.userType === 'admin';
  if (!(isAdmin && query.includeUnpublished === 'true')) {
    conditions.push('published = TRUE');
  }

  if (query.authorId) {
    conditions.push(`author_id = $${idx++}`);
    params.push(String(query.authorId).trim());
  }

  if (query.tag && String(query.tag).trim()) {
    conditions.push(`tags @> $${idx++}::jsonb`);
    params.push(JSON.stringify([String(query.tag).trim()]));
  }

  if (query.search && String(query.search).trim()) {
    const q = `%${String(query.search).trim()}%`;
    conditions.push(
      `(title ILIKE $${idx} OR content ILIKE $${idx} OR author_name ILIKE $${idx} OR CAST(tags AS TEXT) ILIKE $${idx})`
    );
    params.push(q);
    idx += 1;
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM articles ${whereSql}`, params);
  const total = Number(countRes.rows[0]?.total || 0);

  const dataParams = [...params, pagination.limit, pagination.offset];
  const { rows } = await pool.query(
    `SELECT * FROM articles ${whereSql} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
    dataParams
  );

  const articles = await hydrateArticles(pool, rows, requester?.id || null);
  return formatPaginatedResult(articles, total, pagination);
}

async function getArticleById(articleId, requester = null) {
  const pool = getPool();
  const { rows } = await pool.query('SELECT * FROM articles WHERE id = $1', [articleId]);
  if (rows.length === 0) {
    throw new AppError(404, 'Article not found');
  }
  const articleRow = rows[0];
  const canViewUnpublished =
    requester && (requester.userType === 'admin' || requester.id === articleRow.author_id);
  if (!articleRow.published && !canViewUnpublished) {
    throw new AppError(404, 'Article not found');
  }

  const { rows: updatedRows } = await pool.query(
    'UPDATE articles SET views = views + 1 WHERE id = $1 RETURNING *',
    [articleId]
  );

  const hydrated = await hydrateArticles(pool, updatedRows, requester?.id || null);
  return hydrated[0];
}

async function createArticle(user, payload) {
  const title = requireNonEmptyString(payload.title, 'title', { min: 3, max: 250 });
  const content = requireNonEmptyString(payload.content, 'content', { min: 20, max: 50000 });
  const tags = parseTags(payload.tags);
  const published = payload.published !== undefined ? Boolean(payload.published) : true;
  const wordCount = content.split(/\s+/).filter(Boolean).length;
  const readTime = Math.max(1, Math.ceil(wordCount / 200));

  const pool = getPool();
  const id = genId('art');
  const { rows } = await pool.query(
    `INSERT INTO articles (
      id, title, content, tags, author_id, author_name, published, read_time
    ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)
    RETURNING *`,
    [id, title, content, JSON.stringify(tags), user.id, user.fullName, published, readTime]
  );

  return mapArticleRow(rows[0], { likeCount: 0, liked: false, comments: [] });
}

async function updateArticle(articleId, user, payload) {
  const pool = getPool();
  const { rows: existingRows } = await pool.query('SELECT * FROM articles WHERE id = $1', [articleId]);
  if (existingRows.length === 0) {
    throw new AppError(404, 'Article not found');
  }
  const existing = existingRows[0];
  if (existing.author_id !== user.id && user.userType !== 'admin') {
    throw new AppError(403, 'Not authorized to modify this article');
  }

  const title =
    payload.title !== undefined
      ? requireNonEmptyString(payload.title, 'title', { min: 3, max: 250 })
      : existing.title;
  const content =
    payload.content !== undefined
      ? requireNonEmptyString(payload.content, 'content', { min: 20, max: 50000 })
      : existing.content;
  const tags = payload.tags !== undefined ? parseTags(payload.tags) : existing.tags || [];
  const published =
    payload.published !== undefined ? Boolean(payload.published) : Boolean(existing.published);
  const readTime = Math.max(1, Math.ceil(content.split(/\s+/).filter(Boolean).length / 200));

  const { rows } = await pool.query(
    `UPDATE articles
     SET title = $1, content = $2, tags = $3::jsonb, published = $4, read_time = $5, updated_at = NOW()
     WHERE id = $6
     RETURNING *`,
    [title, content, JSON.stringify(tags), published, readTime, articleId]
  );

  const hydrated = await hydrateArticles(pool, rows, user.id);
  return hydrated[0];
}

async function deleteArticle(articleId, user) {
  const pool = getPool();
  const { rows } = await pool.query('SELECT id, author_id FROM articles WHERE id = $1', [articleId]);
  if (rows.length === 0) {
    throw new AppError(404, 'Article not found');
  }
  if (rows[0].author_id !== user.id && user.userType !== 'admin') {
    throw new AppError(403, 'Not authorized to delete this article');
  }
  await pool.query('DELETE FROM articles WHERE id = $1', [articleId]);
}

async function toggleArticleLike(articleId, user) {
  return withTransaction(async (client) => {
    const { rows: artRows } = await client.query(
      'SELECT id, base_likes, published, author_id FROM articles WHERE id = $1',
      [articleId]
    );
    if (artRows.length === 0) {
      throw new AppError(404, 'Article not found');
    }
    const art = artRows[0];
    if (!art.published && art.author_id !== user.id && user.userType !== 'admin') {
      throw new AppError(404, 'Article not found');
    }

    const existing = await client.query(
      'SELECT 1 FROM article_likes WHERE article_id = $1 AND user_id = $2',
      [articleId, user.id]
    );

    let liked;
    if (existing.rows.length > 0) {
      await client.query('DELETE FROM article_likes WHERE article_id = $1 AND user_id = $2', [
        articleId,
        user.id,
      ]);
      liked = false;
    } else {
      await client.query('INSERT INTO article_likes (article_id, user_id) VALUES ($1, $2)', [
        articleId,
        user.id,
      ]);
      liked = true;
    }

    const countRes = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM article_likes WHERE article_id = $1',
      [articleId]
    );
    const totalLikes = Number(art.base_likes || 0) + Number(countRes.rows[0]?.cnt || 0);
    return { likes: totalLikes, liked };
  });
}

async function addArticleComment(articleId, user, payload) {
  const content = requireNonEmptyString(payload.content, 'content', { min: 1, max: 2000 });
  const pool = getPool();

  const { rows: artRows } = await pool.query(
    'SELECT id, published, author_id FROM articles WHERE id = $1',
    [articleId]
  );
  if (artRows.length === 0) {
    throw new AppError(404, 'Article not found');
  }
  if (!artRows[0].published && artRows[0].author_id !== user.id && user.userType !== 'admin') {
    throw new AppError(404, 'Article not found');
  }

  const commentId = genId('cmt');
  const { rows } = await pool.query(
    `INSERT INTO article_comments (id, article_id, author_id, author_name, content)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [commentId, articleId, user.id, user.fullName, content]
  );

  return mapCommentRow(rows[0]);
}

module.exports = {
  listArticles,
  getArticleById,
  createArticle,
  updateArticle,
  deleteArticle,
  toggleArticleLike,
  addArticleComment,
};
