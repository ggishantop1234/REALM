const fs = require('fs');
const path = require('path');
const { getConfig } = require('../config/env');
const { getPool, withTransaction, closePool } = require('./pool');
const { runMigrations } = require('./migrator');
const { genId, formatDateOnly } = require('../utils/helpers');

function readJsonFileSafe(dir, filename) {
  const filePath = path.join(dir, filename);
  if (!fs.existsSync(filePath)) {
    return { exists: false, records: [], parseError: null };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { exists: true, records: [], parseError: `${filename} root is not a JSON array` };
    }
    return { exists: true, records: parsed, parseError: null };
  } catch (err) {
    return { exists: true, records: [], parseError: `${filename}: ${err.message}` };
  }
}

async function migrateJsonToPostgres(pool = getPool(), legacyDir = getConfig().paths.legacyJsonDir) {
  const report = {
    sourceDir: legacyDir,
    migrated: {
      users: 0,
      events: 0,
      eventParticipants: 0,
      articles: 0,
      articleLikes: 0,
      articleComments: 0,
      questions: 0,
      answers: 0,
      officeHours: 0,
      officeHourBookings: 0,
      mentorshipRequests: 0,
      notifications: 0,
    },
    skippedExisting: {
      users: 0,
      events: 0,
      articles: 0,
      questions: 0,
      officeHours: 0,
      mentorshipRequests: 0,
      notifications: 0,
    },
    rejected: [],
    warnings: [],
  };

  const files = {
    users: readJsonFileSafe(legacyDir, 'users.json'),
    events: readJsonFileSafe(legacyDir, 'events.json'),
    articles: readJsonFileSafe(legacyDir, 'articles.json'),
    questions: readJsonFileSafe(legacyDir, 'questions.json'),
    officeHours: readJsonFileSafe(legacyDir, 'office_hours.json'),
    mentorship: readJsonFileSafe(legacyDir, 'mentorship_requests.json'),
    notifications: readJsonFileSafe(legacyDir, 'notifications.json'),
  };

  for (const [name, f] of Object.entries(files)) {
    if (f.parseError) {
      report.rejected.push({ collection: name, id: null, reason: f.parseError });
    }
  }

  await withTransaction(async (client) => {
    const validUserIds = new Set(
      (await client.query('SELECT id FROM users')).rows.map((r) => r.id)
    );

    // 1. Users
    for (const u of files.users.records) {
      if (!u || !u.id || !u.email || !u.password || !u.userType) {
        report.rejected.push({
          collection: 'users',
          id: u?.id || null,
          reason: 'Missing required user field (id, email, password, userType)',
        });
        continue;
      }
      if (!['student', 'alumni', 'admin'].includes(u.userType)) {
        report.rejected.push({
          collection: 'users',
          id: u.id,
          reason: `Invalid userType: ${u.userType}`,
        });
        continue;
      }
      if (validUserIds.has(String(u.id))) {
        report.skippedExisting.users += 1;
        continue;
      }

      const email = String(u.email).trim().toLowerCase();
      const emailConflict = await client.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [
        email,
      ]);
      if (emailConflict.rows.length > 0) {
        report.rejected.push({
          collection: 'users',
          id: u.id,
          reason: `Email ${email} already exists under user ${emailConflict.rows[0].id}`,
        });
        continue;
      }

      const enrollment = String(u.enrollmentNumber || `MIG-${u.id}`).trim();
      const enrollConflict = await client.query(
        'SELECT id FROM users WHERE enrollment_number = $1',
        [enrollment]
      );
      if (enrollConflict.rows.length > 0) {
        report.rejected.push({
          collection: 'users',
          id: u.id,
          reason: `Enrollment number ${enrollment} already exists`,
        });
        continue;
      }

      const gradYear = Number.parseInt(u.year, 10);
      const safeYear = Number.isFinite(gradYear) && gradYear >= 1950 && gradYear <= 2100 ? gradYear : 2025;

      await client.query(
        `INSERT INTO users (
          id, full_name, email, password_hash, user_type, course, branch,
          graduation_year, enrollment_number, verified, profile_image, bio,
          skills, social_links, preferences, login_attempts, locked_until, last_active, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16,$17,$18,$19)`,
        [
          String(u.id),
          String(u.fullName || email).trim().slice(0, 150),
          email,
          String(u.password),
          u.userType,
          String(u.course || 'General').trim().slice(0, 120),
          String(u.branch || 'General').trim().slice(0, 120),
          safeYear,
          enrollment.slice(0, 80),
          Boolean(u.verified),
          u.profileImage || null,
          String(u.bio || ''),
          JSON.stringify(Array.isArray(u.skills) ? u.skills : []),
          JSON.stringify(u.socialLinks && typeof u.socialLinks === 'object' ? u.socialLinks : {}),
          JSON.stringify(
            u.preferences && typeof u.preferences === 'object'
              ? u.preferences
              : { emailNotifications: true, theme: 'light', language: 'en' }
          ),
          Number.parseInt(u.loginAttempts, 10) || 0,
          u.lockedUntil || null,
          u.lastActive || u.createdAt || new Date().toISOString(),
          u.createdAt || new Date().toISOString(),
        ]
      );
      validUserIds.add(String(u.id));
      report.migrated.users += 1;
    }

    // 2. Events & Participants
    const existingEventIds = new Set(
      (await client.query('SELECT id FROM events')).rows.map((r) => r.id)
    );
    for (const ev of files.events.records) {
      if (!ev || !ev.id || !ev.title || !ev.date) {
        report.rejected.push({
          collection: 'events',
          id: ev?.id || null,
          reason: 'Missing required event field (id, title, date)',
        });
        continue;
      }
      if (existingEventIds.has(String(ev.id))) {
        report.skippedExisting.events += 1;
        continue;
      }

      const creatorExists = ev.createdBy && validUserIds.has(String(ev.createdBy));
      if (ev.createdBy && !creatorExists) {
        report.warnings.push(
          `Event ${ev.id}: createdBy "${ev.createdBy}" not found in users; preserving createdByName with NULL created_by FK`
        );
      }

      const eventType = ['workshop', 'webinar', 'networking', 'ama', 'seminar', 'other'].includes(
        ev.type
      )
        ? ev.type
        : 'other';
      const status = ['active', 'cancelled', 'completed'].includes(ev.status)
        ? ev.status
        : 'active';
      const maxP = Math.max(1, Number.parseInt(ev.maxParticipants, 10) || 50);

      await client.query(
        `INSERT INTO events (
          id, title, description, event_date, event_time, event_type,
          max_participants, location, tags, created_by, created_by_name, status, featured, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14)`,
        [
          String(ev.id),
          String(ev.title).slice(0, 200),
          String(ev.description || ''),
          formatDateOnly(ev.date),
          String(ev.time || '09:00').slice(0, 20),
          eventType,
          maxP,
          String(ev.location || 'Virtual').slice(0, 255),
          JSON.stringify(Array.isArray(ev.tags) ? ev.tags : []),
          creatorExists ? String(ev.createdBy) : null,
          String(ev.createdByName || 'System Administrator').slice(0, 150),
          status,
          Boolean(ev.featured),
          ev.createdAt || new Date().toISOString(),
        ]
      );
      existingEventIds.add(String(ev.id));
      report.migrated.events += 1;

      const participants = Array.isArray(ev.participants) ? [...new Set(ev.participants)] : [];
      for (const pid of participants) {
        if (!validUserIds.has(String(pid))) {
          report.warnings.push(`Event ${ev.id}: skipped nonexistent participant "${pid}"`);
          continue;
        }
        await client.query(
          'INSERT INTO event_participants (event_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [String(ev.id), String(pid)]
        );
        report.migrated.eventParticipants += 1;
      }
    }

    // 3. Articles, Likes & Comments
    const existingArticleIds = new Set(
      (await client.query('SELECT id FROM articles')).rows.map((r) => r.id)
    );
    for (const art of files.articles.records) {
      if (!art || !art.id || !art.title || !art.content) {
        report.rejected.push({
          collection: 'articles',
          id: art?.id || null,
          reason: 'Missing required article field (id, title, content)',
        });
        continue;
      }
      if (existingArticleIds.has(String(art.id))) {
        report.skippedExisting.articles += 1;
        continue;
      }

      const authorExists = art.authorId && validUserIds.has(String(art.authorId));
      if (art.authorId && !authorExists) {
        report.warnings.push(
          `Article ${art.id}: authorId "${art.authorId}" not found in users; preserving authorName with NULL author_id FK`
        );
      }

      const likedBy = Array.isArray(art.likedBy)
        ? [...new Set(art.likedBy.filter((uid) => validUserIds.has(String(uid))))]
        : [];
      const totalLegacyLikes = Number.parseInt(art.likes, 10) || 0;
      const baseLikes = Math.max(0, totalLegacyLikes - likedBy.length);

      await client.query(
        `INSERT INTO articles (
          id, title, content, tags, author_id, author_name, published,
          views, base_likes, featured, read_time, created_at
        ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          String(art.id),
          String(art.title).slice(0, 250),
          String(art.content),
          JSON.stringify(Array.isArray(art.tags) ? art.tags : []),
          authorExists ? String(art.authorId) : null,
          String(art.authorName || 'System Administrator').slice(0, 150),
          art.published !== false,
          Number.parseInt(art.views, 10) || 0,
          baseLikes,
          Boolean(art.featured),
          Math.max(1, Number.parseInt(art.readTime, 10) || 1),
          art.createdAt || new Date().toISOString(),
        ]
      );
      existingArticleIds.add(String(art.id));
      report.migrated.articles += 1;

      for (const uid of likedBy) {
        await client.query(
          'INSERT INTO article_likes (article_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [String(art.id), String(uid)]
        );
        report.migrated.articleLikes += 1;
      }

      const comments = Array.isArray(art.comments) ? art.comments : [];
      for (const c of comments) {
        if (!c || !c.content) continue;
        const cAuthorExists = c.authorId && validUserIds.has(String(c.authorId));
        await client.query(
          `INSERT INTO article_comments (id, article_id, author_id, author_name, content, created_at)
           VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
          [
            String(c.id || genId('cmt')),
            String(art.id),
            cAuthorExists ? String(c.authorId) : null,
            String(c.authorName || 'User').slice(0, 150),
            String(c.content),
            c.createdAt || new Date().toISOString(),
          ]
        );
        report.migrated.articleComments += 1;
      }
    }

    // 4. Questions & Answers
    const existingQuestionIds = new Set(
      (await client.query('SELECT id FROM questions')).rows.map((r) => r.id)
    );
    for (const q of files.questions.records) {
      if (!q || !q.id || !q.title || !q.content) {
        report.rejected.push({
          collection: 'questions',
          id: q?.id || null,
          reason: 'Missing required question field (id, title, content)',
        });
        continue;
      }
      if (existingQuestionIds.has(String(q.id))) {
        report.skippedExisting.questions += 1;
        continue;
      }
      const askerExists = q.askedBy && validUserIds.has(String(q.askedBy));
      await client.query(
        `INSERT INTO questions (id, title, content, tags, asked_by, asked_by_name, votes, views, solved, created_at)
         VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10)`,
        [
          String(q.id),
          String(q.title).slice(0, 250),
          String(q.content),
          JSON.stringify(Array.isArray(q.tags) ? q.tags : []),
          askerExists ? String(q.askedBy) : null,
          String(q.askedByName || 'User').slice(0, 150),
          Number.parseInt(q.votes, 10) || 0,
          Number.parseInt(q.views, 10) || 0,
          Boolean(q.solved),
          q.createdAt || new Date().toISOString(),
        ]
      );
      existingQuestionIds.add(String(q.id));
      report.migrated.questions += 1;

      const answers = Array.isArray(q.answers) ? q.answers : [];
      for (const a of answers) {
        if (!a || !a.content) continue;
        const ansAuthorExists = a.answeredBy && validUserIds.has(String(a.answeredBy));
        await client.query(
          `INSERT INTO answers (id, question_id, answered_by, answered_by_name, answered_by_type, content, votes, accepted, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
          [
            String(a.id || genId('ans')),
            String(q.id),
            ansAuthorExists ? String(a.answeredBy) : null,
            String(a.answeredByName || 'User').slice(0, 150),
            String(a.answeredByType || 'alumni').slice(0, 20),
            String(a.content),
            Number.parseInt(a.votes, 10) || 0,
            Boolean(a.accepted),
            a.createdAt || new Date().toISOString(),
          ]
        );
        report.migrated.answers += 1;
      }
    }

    // 5. Office Hours & Bookings
    const existingSlotIds = new Set(
      (await client.query('SELECT id FROM office_hours')).rows.map((r) => r.id)
    );
    for (const slot of files.officeHours.records) {
      if (!slot || !slot.id || !slot.alumniId || !slot.date || !slot.startTime || !slot.endTime) {
        report.rejected.push({
          collection: 'office_hours',
          id: slot?.id || null,
          reason: 'Missing required office hour field',
        });
        continue;
      }
      if (existingSlotIds.has(String(slot.id))) {
        report.skippedExisting.officeHours += 1;
        continue;
      }
      if (!validUserIds.has(String(slot.alumniId))) {
        report.rejected.push({
          collection: 'office_hours',
          id: slot.id,
          reason: `Referenced alumniId "${slot.alumniId}" not found`,
        });
        continue;
      }
      await client.query(
        `INSERT INTO office_hours (
          id, alumni_id, alumni_name, alumni_course, alumni_bio,
          slot_date, start_time, end_time, description, max_bookings, status, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          String(slot.id),
          String(slot.alumniId),
          String(slot.alumniName || 'Alumni').slice(0, 150),
          String(slot.alumniCourse || '').slice(0, 120),
          String(slot.alumniCompany || ''),
          formatDateOnly(slot.date),
          String(slot.startTime).slice(0, 20),
          String(slot.endTime).slice(0, 20),
          String(slot.description || ''),
          Math.max(1, Number.parseInt(slot.maxBookings, 10) || 1),
          ['available', 'full', 'cancelled'].includes(slot.status) ? slot.status : 'available',
          slot.createdAt || new Date().toISOString(),
        ]
      );
      existingSlotIds.add(String(slot.id));
      report.migrated.officeHours += 1;

      const bookings = Array.isArray(slot.bookings) ? slot.bookings : [];
      for (const b of bookings) {
        if (!b || !b.userId || !validUserIds.has(String(b.userId))) continue;
        await client.query(
          `INSERT INTO office_hour_bookings (id, slot_id, user_id, user_name, message, booked_at)
           VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
          [
            genId('ohb'),
            String(slot.id),
            String(b.userId),
            String(b.userName || 'Student').slice(0, 150),
            String(b.message || ''),
            b.bookedAt || new Date().toISOString(),
          ]
        );
        report.migrated.officeHourBookings += 1;
      }
    }

    // 6. Mentorship Requests
    const existingMentorshipIds = new Set(
      (await client.query('SELECT id FROM mentorship_requests')).rows.map((r) => r.id)
    );
    for (const m of files.mentorship.records) {
      if (!m || !m.id || !m.studentId || !m.alumniId || !m.topic) {
        report.rejected.push({
          collection: 'mentorship_requests',
          id: m?.id || null,
          reason: 'Missing required mentorship field',
        });
        continue;
      }
      if (existingMentorshipIds.has(String(m.id))) {
        report.skippedExisting.mentorshipRequests += 1;
        continue;
      }
      if (!validUserIds.has(String(m.studentId)) || !validUserIds.has(String(m.alumniId))) {
        report.rejected.push({
          collection: 'mentorship_requests',
          id: m.id,
          reason: 'Referenced studentId or alumniId not found',
        });
        continue;
      }
      const status = ['pending', 'accepted', 'rejected', 'completed'].includes(m.status)
        ? m.status
        : 'pending';
      await client.query(
        `INSERT INTO mentorship_requests (
          id, student_id, student_name, alumni_id, alumni_name,
          topic, message, preferred_time, status, response_message, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          String(m.id),
          String(m.studentId),
          String(m.studentName || 'Student').slice(0, 150),
          String(m.alumniId),
          String(m.alumniName || 'Alumni').slice(0, 150),
          String(m.topic).slice(0, 200),
          String(m.message || ''),
          String(m.preferredTime || '').slice(0, 120),
          status,
          m.responseMessage || null,
          m.createdAt || new Date().toISOString(),
          m.updatedAt || m.createdAt || new Date().toISOString(),
        ]
      );
      existingMentorshipIds.add(String(m.id));
      report.migrated.mentorshipRequests += 1;
    }

    // 7. Notifications
    const existingNotifIds = new Set(
      (await client.query('SELECT id FROM notifications')).rows.map((r) => r.id)
    );
    for (const n of files.notifications.records) {
      if (!n || !n.id || !n.userId || !n.title) {
        report.rejected.push({
          collection: 'notifications',
          id: n?.id || null,
          reason: 'Missing required notification field',
        });
        continue;
      }
      if (existingNotifIds.has(String(n.id))) {
        report.skippedExisting.notifications += 1;
        continue;
      }
      if (!validUserIds.has(String(n.userId))) {
        report.rejected.push({
          collection: 'notifications',
          id: n.id,
          reason: `Referenced userId "${n.userId}" not found`,
        });
        continue;
      }
      const nType = ['info', 'success', 'warning', 'error'].includes(n.type) ? n.type : 'info';
      await client.query(
        `INSERT INTO notifications (id, user_id, title, message, type, read, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          String(n.id),
          String(n.userId),
          String(n.title).slice(0, 200),
          String(n.message || ''),
          nType,
          Boolean(n.read),
          n.createdAt || new Date().toISOString(),
        ]
      );
      existingNotifIds.add(String(n.id));
      report.migrated.notifications += 1;
    }
  }, pool);

  return report;
}

if (require.main === module) {
  (async () => {
    try {
      const pool = getPool();
      await runMigrations(pool);
      const report = await migrateJsonToPostgres(pool);
      console.log('[migrate-json] Import completed:');
      console.log(JSON.stringify(report, null, 2));
      await closePool();
    } catch (err) {
      console.error('[migrate-json] Failed:', err.message);
      await closePool();
      process.exit(1);
    }
  })();
}

module.exports = { migrateJsonToPostgres };
