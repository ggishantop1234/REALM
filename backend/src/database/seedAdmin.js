const bcrypt = require('bcryptjs');
const { getPool, closePool } = require('./pool');
const { runMigrations } = require('./migrator');
const { isValidEmail, validatePasswordStrength } = require('../middleware/validate');
const { genId } = require('../utils/helpers');

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i += 1;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

async function ensureBootstrapAdmin(pool = getPool(), options = {}) {
  const email = (options.email || process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
  const password = options.password || process.env.ADMIN_BOOTSTRAP_PASSWORD || '';
  const fullName = (options.fullName || process.env.ADMIN_BOOTSTRAP_NAME || 'System Administrator').trim();

  if (!email && !password) {
    return { created: false, reason: 'No bootstrap admin credentials provided' };
  }

  if (!isValidEmail(email)) {
    throw new Error('ADMIN_BOOTSTRAP_EMAIL must be a valid email address');
  }

  const strength = validatePasswordStrength(password);
  if (!strength.isValid) {
    throw new Error(`Admin password is too weak: ${strength.errors.join('; ')}`);
  }

  const existingAdmin = await pool.query("SELECT id, email FROM users WHERE user_type = 'admin' LIMIT 1");
  if (existingAdmin.rows.length > 0 && !options.forceAdditional) {
    return {
      created: false,
      reason: 'An administrator account already exists',
      email: existingAdmin.rows[0].email,
    };
  }

  const existingEmail = await pool.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [email]);
  if (existingEmail.rows.length > 0) {
    throw new Error(`Email ${email} is already registered`);
  }

  const rounds = Number.parseInt(process.env.BCRYPT_ROUNDS || '10', 10);
  const passwordHash = await bcrypt.hash(password, rounds);
  const id = genId('admin');
  const enrollmentNumber = `ADMIN-${Date.now().toString(36).toUpperCase()}`;

  await pool.query(
    `INSERT INTO users (
      id, full_name, email, password_hash, user_type, course, branch,
      graduation_year, enrollment_number, verified, bio, skills, last_active
    ) VALUES ($1, $2, $3, $4, 'admin', 'System', 'Administration', $5, $6, TRUE, 'Platform Administrator', '["Administration"]'::jsonb, NOW())`,
    [id, fullName, email, passwordHash, new Date().getFullYear(), enrollmentNumber]
  );

  return { created: true, id, email };
}

if (require.main === module) {
  (async () => {
    try {
      const cli = parseCliArgs(process.argv.slice(2));
      const pool = getPool();
      await runMigrations(pool);
      const res = await ensureBootstrapAdmin(pool, {
        email: cli.email,
        password: cli.password,
        fullName: cli.name,
        forceAdditional: Boolean(cli.force),
      });
      if (res.created) {
        console.log(`[seed-admin] Created administrator account: ${res.email} (id: ${res.id})`);
      } else {
        console.log(`[seed-admin] Skipped: ${res.reason}`);
      }
      await closePool();
    } catch (err) {
      console.error('[seed-admin] Error:', err.message);
      await closePool();
      process.exit(1);
    }
  })();
}

module.exports = { ensureBootstrapAdmin };
