const bcrypt = require('bcryptjs');
const { getPool, withTransaction } = require('../database/pool');
const { AppError } = require('../middleware/errorHandler');
const {
  isValidEmail,
  isValidHttpUrl,
  validatePasswordStrength,
  requireNonEmptyString,
  validateIntRange,
  validateEnum,
} = require('../middleware/validate');
const { genId, mapUserRow, parseTags } = require('../utils/helpers');
const { createNotification } = require('./notificationService');

const BCRYPT_ROUNDS = Number.parseInt(process.env.BCRYPT_ROUNDS || '10', 10);

async function registerUser(payload) {
  const fullName = requireNonEmptyString(payload.fullName, 'fullName', { min: 2, max: 150 });
  if (!isValidEmail(payload.email)) {
    throw new AppError(400, 'A valid email address is required');
  }
  const email = payload.email.trim().toLowerCase();

  const passwordCheck = validatePasswordStrength(payload.password);
  if (!passwordCheck.isValid) {
    throw new AppError(400, passwordCheck.errors[0], passwordCheck.errors);
  }

  const userType = validateEnum(payload.userType, 'userType', ['student', 'alumni']);
  const course = requireNonEmptyString(payload.course, 'course', { min: 2, max: 120 });
  const branch = requireNonEmptyString(payload.branch, 'branch', { min: 2, max: 120 });
  const year = validateIntRange(payload.year, 'year', 1950, 2100);
  const enrollmentNumber = requireNonEmptyString(payload.enrollmentNumber, 'enrollmentNumber', {
    min: 2,
    max: 80,
  });

  const pool = getPool();
  const existingEmail = await pool.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [
    email,
  ]);
  if (existingEmail.rows.length > 0) {
    throw new AppError(409, 'Email already registered');
  }

  const existingEnrollment = await pool.query(
    'SELECT id FROM users WHERE enrollment_number = $1',
    [enrollmentNumber]
  );
  if (existingEnrollment.rows.length > 0) {
    throw new AppError(409, 'Enrollment number already registered');
  }

  const passwordHash = await bcrypt.hash(payload.password, BCRYPT_ROUNDS);
  const userId = genId('usr');

  const createdUser = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO users (
        id, full_name, email, password_hash, user_type, course, branch,
        graduation_year, enrollment_number, verified, last_active
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, FALSE, NOW())
      RETURNING *`,
      [userId, fullName, email, passwordHash, userType, course, branch, year, enrollmentNumber]
    );

    await createNotification(client, {
      userId,
      title: 'Welcome to REALM!',
      message: 'Your account has been created. Complete your profile to get started.',
      type: 'success',
    });

    return mapUserRow(rows[0]);
  }, pool);

  return createdUser;
}

async function authenticateUser({ email, password, rememberMe = false }) {
  if (!isValidEmail(email) || typeof password !== 'string' || !password) {
    throw new AppError(400, 'Valid email and password are required');
  }

  const pool = getPool();
  const normalizedEmail = email.trim().toLowerCase();
  const { rows } = await pool.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [
    normalizedEmail,
  ]);

  if (rows.length === 0) {
    throw new AppError(401, 'Invalid credentials');
  }

  const userRow = rows[0];
  if (userRow.locked_until && new Date() < new Date(userRow.locked_until)) {
    throw new AppError(423, 'Account temporarily locked due to multiple failed login attempts');
  }

  const valid = await bcrypt.compare(password, userRow.password_hash);
  if (!valid) {
    const nextAttempts = (userRow.login_attempts || 0) + 1;
    const lockedUntil =
      nextAttempts >= 5 ? new Date(Date.now() + 30 * 60 * 1000).toISOString() : null;
    await pool.query(
      'UPDATE users SET login_attempts = $1, locked_until = $2, updated_at = NOW() WHERE id = $3',
      [nextAttempts, lockedUntil, userRow.id]
    );
    throw new AppError(401, 'Invalid credentials');
  }

  const { rows: updatedRows } = await pool.query(
    `UPDATE users
     SET login_attempts = 0, locked_until = NULL, last_active = NOW(), updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [userRow.id]
  );

  return {
    user: mapUserRow(updatedRows[0]),
    rememberMe: Boolean(rememberMe),
  };
}

async function getUserProfile(userId) {
  const pool = getPool();
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
  if (rows.length === 0) {
    throw new AppError(404, 'User not found');
  }

  const [evCount, artCount, qCount, ansCount, mentorCount] = await Promise.all([
    pool.query('SELECT COUNT(*)::int AS cnt FROM event_participants WHERE user_id = $1', [userId]),
    pool.query('SELECT COUNT(*)::int AS cnt FROM articles WHERE author_id = $1', [userId]),
    pool.query('SELECT COUNT(*)::int AS cnt FROM questions WHERE asked_by = $1', [userId]),
    pool.query('SELECT COUNT(*)::int AS cnt FROM answers WHERE answered_by = $1', [userId]),
    pool.query(
      `SELECT COUNT(*)::int AS cnt FROM mentorship_requests
       WHERE (student_id = $1 OR alumni_id = $1) AND status IN ('accepted', 'completed')`,
      [userId]
    ),
  ]);

  const user = mapUserRow(rows[0]);
  user.stats = {
    eventsRegistered: Number(evCount.rows[0]?.cnt || 0),
    articlesPublished: Number(artCount.rows[0]?.cnt || 0),
    questionsAsked: Number(qCount.rows[0]?.cnt || 0),
    answersGiven: Number(ansCount.rows[0]?.cnt || 0),
    connections: Number(mentorCount.rows[0]?.cnt || 0),
  };

  return user;
}

async function updateUserProfile(userId, payload) {
  const pool = getPool();
  const { rows: existingRows } = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
  if (existingRows.length === 0) {
    throw new AppError(404, 'User not found');
  }
  const existing = existingRows[0];

  const fullName =
    payload.fullName !== undefined
      ? requireNonEmptyString(payload.fullName, 'fullName', { min: 2, max: 150 })
      : existing.full_name;

  const bio =
    payload.bio !== undefined
      ? (() => {
          if (typeof payload.bio !== 'string') throw new AppError(400, 'bio must be a string');
          const trimmed = payload.bio.trim();
          if (trimmed.length > 1000) throw new AppError(400, 'bio must be at most 1000 characters');
          return trimmed;
        })()
      : existing.bio;

  const course =
    payload.course !== undefined
      ? requireNonEmptyString(payload.course, 'course', { min: 2, max: 120 })
      : existing.course;

  const branch =
    payload.branch !== undefined
      ? requireNonEmptyString(payload.branch, 'branch', { min: 2, max: 120 })
      : existing.branch;

  const year =
    payload.year !== undefined
      ? validateIntRange(payload.year, 'year', 1950, 2100)
      : existing.graduation_year;

  const skills = payload.skills !== undefined ? parseTags(payload.skills) : existing.skills || [];

  let socialLinks = existing.social_links || {};
  if (payload.socialLinks !== undefined) {
    if (typeof payload.socialLinks !== 'object' || payload.socialLinks === null || Array.isArray(payload.socialLinks)) {
      throw new AppError(400, 'socialLinks must be an object');
    }
    const nextLinks = { ...socialLinks };
    for (const key of ['linkedin', 'github', 'website', 'twitter']) {
      if (payload.socialLinks[key] !== undefined) {
        const val = String(payload.socialLinks[key] || '').trim();
        if (val === '') {
          delete nextLinks[key];
        } else if (!isValidHttpUrl(val)) {
          throw new AppError(400, `${key} URL must start with http:// or https://`);
        } else {
          nextLinks[key] = val;
        }
      }
    }
    socialLinks = nextLinks;
  }

  let preferences = existing.preferences || { emailNotifications: true, theme: 'light', language: 'en' };
  if (payload.preferences !== undefined) {
    if (typeof payload.preferences !== 'object' || payload.preferences === null || Array.isArray(payload.preferences)) {
      throw new AppError(400, 'preferences must be an object');
    }
    const nextPrefs = { ...preferences };
    if (payload.preferences.theme !== undefined) {
      nextPrefs.theme = validateEnum(payload.preferences.theme, 'theme', ['light', 'dark', 'auto']);
    }
    if (payload.preferences.language !== undefined) {
      nextPrefs.language = validateEnum(payload.preferences.language, 'language', ['en', 'es', 'fr']);
    }
    if (payload.preferences.emailNotifications !== undefined) {
      nextPrefs.emailNotifications = Boolean(payload.preferences.emailNotifications);
    }
    preferences = nextPrefs;
  }

  const { rows } = await pool.query(
    `UPDATE users
     SET full_name = $1,
         bio = $2,
         course = $3,
         branch = $4,
         graduation_year = $5,
         skills = $6::jsonb,
         social_links = $7::jsonb,
         preferences = $8::jsonb,
         updated_at = NOW()
     WHERE id = $9
     RETURNING *`,
    [
      fullName,
      bio,
      course,
      branch,
      year,
      JSON.stringify(skills),
      JSON.stringify(socialLinks),
      JSON.stringify(preferences),
      userId,
    ]
  );

  return mapUserRow(rows[0]);
}

module.exports = {
  registerUser,
  authenticateUser,
  getUserProfile,
  updateUserProfile,
};
