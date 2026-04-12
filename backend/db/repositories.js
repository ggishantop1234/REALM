const pool = require('./pool');

const normalizeUserRow = (row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    password: row.password_hash,
    userType: row.user_type,
    course: row.course,
    branch: row.branch,
    year: row.year,
    enrollmentNumber: row.enrollment_number,
    verified: row.verified,
    profileImage: row.profile_image,
    bio: row.bio,
    loginAttempts: row.login_attempts,
    lockedUntil: row.locked_until,
    lastActive: row.last_active,
    createdAt: row.created_at
});

const userRepo = {
    async findByEmail(email) {
        const { rows } = await pool.query('SELECT * FROM users WHERE email = $1 LIMIT 1', [email.toLowerCase()]);
        return rows[0] ? normalizeUserRow(rows[0]) : null;
    },

    async findByEnrollmentNumber(enrollmentNumber) {
        const { rows } = await pool.query('SELECT * FROM users WHERE enrollment_number = $1 LIMIT 1', [enrollmentNumber]);
        return rows[0] ? normalizeUserRow(rows[0]) : null;
    },

    async create(user) {
        const query = `
            INSERT INTO users (
                id, full_name, email, password_hash, user_type, course, branch, year,
                enrollment_number, verified, profile_image, bio, login_attempts,
                locked_until, last_active, created_at
            )
            VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8,
                $9, $10, $11, $12, $13,
                $14, $15, $16
            )
            RETURNING *
        `;

        const values = [
            user.id,
            user.fullName,
            user.email.toLowerCase().trim(),
            user.password,
            user.userType,
            user.course,
            user.branch,
            user.year,
            user.enrollmentNumber,
            user.verified,
            user.profileImage,
            user.bio,
            user.loginAttempts,
            user.lockedUntil,
            user.lastActive,
            user.createdAt
        ];

        const { rows } = await pool.query(query, values);
        return normalizeUserRow(rows[0]);
    },

    async updateLoginState(id, { loginAttempts, lockedUntil, lastActive }) {
        const { rows } = await pool.query(
            `
            UPDATE users
            SET login_attempts = $2,
                locked_until = $3,
                last_active = COALESCE($4, last_active)
            WHERE id = $1
            RETURNING *
            `,
            [id, loginAttempts, lockedUntil, lastActive]
        );

        return rows[0] ? normalizeUserRow(rows[0]) : null;
    },

    async upsertAdminSeed() {
        await pool.query(
            `
            INSERT INTO users (
                id, full_name, email, password_hash, user_type, course, branch, year,
                enrollment_number, verified, profile_image, bio, login_attempts,
                locked_until, last_active, created_at
            ) VALUES (
                'admin-seed-001', 'System Administrator', 'admin@realm.com',
                '$2a$12$LQv3c1yqBwEHcxk4BzOQhOgVYPnJp4X9Hq3s9Kx2yF8qJ0r3VKPJ6',
                'admin', 'System', 'Administration', EXTRACT(YEAR FROM NOW())::int,
                'ADMIN001', true, null, 'System Administrator', 0,
                null, NOW(), NOW()
            )
            ON CONFLICT (email) DO NOTHING
            `
        );
    }
};

const notificationRepo = {
    async create(notification) {
        await pool.query(
            `
            INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            `,
            [
                notification.id,
                notification.userId,
                notification.title,
                notification.message,
                notification.type || 'info',
                notification.read || false,
                notification.createdAt
            ]
        );
    },

    async countUnreadByUserId(userId) {
        const { rows } = await pool.query(
            'SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE',
            [userId]
        );
        return rows[0].count;
    }
};

const analyticsRepo = {
    async getAdminSummary() {
        const { rows } = await pool.query('SELECT * FROM admin_platform_summary LIMIT 1');
        return rows[0] || {
            total_users: 0,
            students: 0,
            alumni: 0,
            pending_verifications: 0,
            active_events: 0,
            total_articles: 0,
            total_questions: 0
        };
    }
};

module.exports = {
    pool,
    userRepo,
    notificationRepo,
    analyticsRepo
};
