const { getPool } = require('../database/pool');
const { toIsoString } = require('../utils/helpers');

async function getDashboardStats(user) {
  const pool = getPool();
  const uid = user.id;

  if (user.userType === 'student') {
    const [evReg, qAsked, unread, upcomingEv, alumniAvail, artAvail] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS cnt FROM event_participants WHERE user_id = $1', [uid]),
      pool.query('SELECT COUNT(*)::int AS cnt FROM questions WHERE asked_by = $1', [uid]),
      pool.query(
        'SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND read = FALSE',
        [uid]
      ),
      pool.query(
        "SELECT COUNT(*)::int AS cnt FROM events WHERE status = 'active' AND event_date >= CURRENT_DATE"
      ),
      pool.query(
        "SELECT COUNT(*)::int AS cnt FROM users WHERE user_type = 'alumni' AND verified = TRUE"
      ),
      pool.query('SELECT COUNT(*)::int AS cnt FROM articles WHERE published = TRUE'),
    ]);

    return {
      'Events Registered': Number(evReg.rows[0]?.cnt || 0),
      'Questions Asked': Number(qAsked.rows[0]?.cnt || 0),
      'Unread Notifications': Number(unread.rows[0]?.cnt || 0),
      'Upcoming Events': Number(upcomingEv.rows[0]?.cnt || 0),
      'Alumni Available': Number(alumniAvail.rows[0]?.cnt || 0),
      'Articles Available': Number(artAvail.rows[0]?.cnt || 0),
    };
  }

  if (user.userType === 'alumni') {
    const [evHosted, artPub, qAns, ohSlots, pendMnt, artViews] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS cnt FROM events WHERE created_by = $1', [uid]),
      pool.query('SELECT COUNT(*)::int AS cnt FROM articles WHERE author_id = $1', [uid]),
      pool.query('SELECT COUNT(*)::int AS cnt FROM answers WHERE answered_by = $1', [uid]),
      pool.query('SELECT COUNT(*)::int AS cnt FROM office_hours WHERE alumni_id = $1', [uid]),
      pool.query(
        "SELECT COUNT(*)::int AS cnt FROM mentorship_requests WHERE alumni_id = $1 AND status = 'pending'",
        [uid]
      ),
      pool.query('SELECT COALESCE(SUM(views), 0)::int AS total FROM articles WHERE author_id = $1', [
        uid,
      ]),
    ]);

    return {
      'Events Hosted': Number(evHosted.rows[0]?.cnt || 0),
      'Articles Published': Number(artPub.rows[0]?.cnt || 0),
      'Questions Answered': Number(qAns.rows[0]?.cnt || 0),
      'Office Hours Slots': Number(ohSlots.rows[0]?.cnt || 0),
      'Pending Mentorship': Number(pendMnt.rows[0]?.cnt || 0),
      'Total Article Views': Number(artViews.rows[0]?.total || 0),
    };
  }

  const last30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const [totalUsers, students, alumni, pendingVer, activeEv, totalArt, totalQ, newUsers] =
    await Promise.all([
      pool.query("SELECT COUNT(*)::int AS cnt FROM users WHERE user_type <> 'admin'"),
      pool.query("SELECT COUNT(*)::int AS cnt FROM users WHERE user_type = 'student'"),
      pool.query("SELECT COUNT(*)::int AS cnt FROM users WHERE user_type = 'alumni'"),
      pool.query(
        "SELECT COUNT(*)::int AS cnt FROM users WHERE verified = FALSE AND user_type <> 'admin'"
      ),
      pool.query(
        "SELECT COUNT(*)::int AS cnt FROM events WHERE status = 'active' AND event_date >= CURRENT_DATE"
      ),
      pool.query('SELECT COUNT(*)::int AS cnt FROM articles'),
      pool.query('SELECT COUNT(*)::int AS cnt FROM questions'),
      pool.query('SELECT COUNT(*)::int AS cnt FROM users WHERE created_at >= $1', [last30]),
    ]);

  return {
    'Total Users': Number(totalUsers.rows[0]?.cnt || 0),
    Students: Number(students.rows[0]?.cnt || 0),
    Alumni: Number(alumni.rows[0]?.cnt || 0),
    'Pending Verifications': Number(pendingVer.rows[0]?.cnt || 0),
    'Active Events': Number(activeEv.rows[0]?.cnt || 0),
    'Total Articles': Number(totalArt.rows[0]?.cnt || 0),
    'Total Questions': Number(totalQ.rows[0]?.cnt || 0),
    'New Users (30d)': Number(newUsers.rows[0]?.cnt || 0),
  };
}

async function getRecentActivities(user) {
  const pool = getPool();
  const [evRes, artRes, qRes] = await Promise.all([
    pool.query('SELECT id, title, created_at FROM events ORDER BY created_at DESC LIMIT 4'),
    pool.query(
      'SELECT id, title, created_at FROM articles WHERE published = TRUE ORDER BY created_at DESC LIMIT 3'
    ),
    pool.query('SELECT id, title, created_at FROM questions ORDER BY created_at DESC LIMIT 3'),
  ]);

  const activities = [];
  for (const e of evRes.rows) {
    activities.push({
      id: `ev-${e.id}`,
      type: 'event',
      title: 'Event Created',
      description: e.title,
      time: toIsoString(e.created_at),
      color: 'blue',
    });
  }
  for (const a of artRes.rows) {
    activities.push({
      id: `ar-${a.id}`,
      type: 'article',
      title: 'Article Published',
      description: a.title,
      time: toIsoString(a.created_at),
      color: 'green',
    });
  }
  for (const q of qRes.rows) {
    activities.push({
      id: `qu-${q.id}`,
      type: 'question',
      title: 'Question Asked',
      description: q.title,
      time: toIsoString(q.created_at),
      color: 'orange',
    });
  }

  // Only expose mentorship activity for the authenticated user's own requests (or admin)
  const mntRes =
    user.userType === 'admin'
      ? await pool.query(
          'SELECT id, topic, created_at FROM mentorship_requests ORDER BY created_at DESC LIMIT 2'
        )
      : await pool.query(
          'SELECT id, topic, created_at FROM mentorship_requests WHERE student_id = $1 OR alumni_id = $1 ORDER BY created_at DESC LIMIT 2',
          [user.id]
        );

  for (const m of mntRes.rows) {
    activities.push({
      id: `mr-${m.id}`,
      type: 'mentorship',
      title: 'Mentorship Request',
      description: m.topic,
      time: toIsoString(m.created_at),
      color: 'purple',
    });
  }

  activities.sort((a, b) => new Date(b.time) - new Date(a.time));
  return activities.slice(0, 10);
}

module.exports = {
  getDashboardStats,
  getRecentActivities,
};
