const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const {
  setupTestContext,
  createAuthenticatedClient,
  seedAdmin,
  extractCookie,
} = require('./testHelper');

describe('Authentication and User Profile APIs', () => {
  let app;
  let pool;

  before(async () => {
    ({ app, pool } = await setupTestContext());
    await seedAdmin(pool, 'admin@realm.test', 'AdminPass123');
  });

  after(async () => {
    await pool.end();
  });

  it('registers student and alumni accounts and enforces validation rules', async () => {
    const resStudent = await request(app).post('/api/register').send({
      fullName: 'Alice Student',
      email: 'alice@realm.test',
      password: 'Password123',
      userType: 'student',
      course: 'B.Tech',
      branch: 'CSE',
      year: 2027,
      enrollmentNumber: 'ENR-101',
    });
    assert.equal(resStudent.status, 201);
    assert.equal(resStudent.body.user.email, 'alice@realm.test');
    assert.equal(resStudent.body.user.password, undefined);
    assert.equal(resStudent.body.user.passwordHash, undefined);

    const resAlumni = await request(app).post('/api/register').send({
      fullName: 'Bob Alumni',
      email: 'bob@realm.test',
      password: 'Password123',
      userType: 'alumni',
      course: 'B.Tech',
      branch: 'ECE',
      year: 2020,
      enrollmentNumber: 'ENR-102',
    });
    assert.equal(resAlumni.status, 201);
    assert.equal(resAlumni.body.user.userType, 'alumni');

    // Duplicate email
    const dupEmail = await request(app).post('/api/register').send({
      fullName: 'Alice Clone',
      email: 'ALICE@realm.test',
      password: 'Password123',
      userType: 'student',
      course: 'B.Tech',
      branch: 'CSE',
      year: 2027,
      enrollmentNumber: 'ENR-999',
    });
    assert.equal(dupEmail.status, 409);

    // Duplicate enrollment
    const dupEnroll = await request(app).post('/api/register').send({
      fullName: 'Enroll Clone',
      email: 'unique@realm.test',
      password: 'Password123',
      userType: 'student',
      course: 'B.Tech',
      branch: 'CSE',
      year: 2027,
      enrollmentNumber: 'ENR-101',
    });
    assert.equal(dupEnroll.status, 409);

    // Invalid email
    const badEmail = await request(app).post('/api/register').send({
      fullName: 'Bad Email',
      email: 'not-an-email',
      password: 'Password123',
      userType: 'student',
      course: 'B.Tech',
      branch: 'CSE',
      year: 2027,
      enrollmentNumber: 'ENR-103',
    });
    assert.equal(badEmail.status, 400);

    // Weak password
    const weakPwd = await request(app).post('/api/register').send({
      fullName: 'Weak Pass',
      email: 'weak@realm.test',
      password: 'weak',
      userType: 'student',
      course: 'B.Tech',
      branch: 'CSE',
      year: 2027,
      enrollmentNumber: 'ENR-104',
    });
    assert.equal(weakPwd.status, 400);

    // Role escalation on registration
    const adminReg = await request(app).post('/api/register').send({
      fullName: 'Hacker Admin',
      email: 'hacker@realm.test',
      password: 'Password123',
      userType: 'admin',
      course: 'B.Tech',
      branch: 'CSE',
      year: 2027,
      enrollmentNumber: 'ENR-105',
    });
    assert.equal(adminReg.status, 400);
  });

  it('logs in with HttpOnly cookie + CSRF, supports profile update, and handles logout', async () => {
    const client = createAuthenticatedClient(app);
    const loginRes = await client.login('alice@realm.test', 'Password123');
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.token, undefined);

    const setCookies = loginRes.headers['set-cookie'];
    const tokenCookie = setCookies.find((c) => c.startsWith('realm_token='));
    assert.ok(tokenCookie.includes('HttpOnly'));
    assert.ok(extractCookie(setCookies, 'realm_csrf'));

    // Profile retrieval
    const profRes = await client.get('/api/profile');
    assert.equal(profRes.status, 200);
    assert.equal(profRes.body.email, 'alice@realm.test');
    assert.ok(profRes.body.stats);

    // Profile update with privilege escalation attempt ignored & valid fields saved
    const updateRes = await client.put('/api/profile', {
      fullName: 'Alice Updated',
      bio: 'CS student interested in backend systems',
      skills: ['Node.js', 'PostgreSQL'],
      socialLinks: { github: 'https://github.com/alice' },
      userType: 'admin',
      verified: true,
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.user.fullName, 'Alice Updated');
    assert.equal(updateRes.body.user.userType, 'student');
    assert.equal(updateRes.body.user.verified, false);

    // Reject javascript: URL in socialLinks
    const badUrl = await client.put('/api/profile', {
      socialLinks: { linkedin: 'javascript:alert(1)' },
    });
    assert.equal(badUrl.status, 400);

    // Reject state-changing cookie request without CSRF header
    const noCsrf = await client.agent.put('/api/profile').send({ fullName: 'CSRF Bypass' });
    assert.equal(noCsrf.status, 403);

    // Logout clears cookies and invalidates session
    const logoutRes = await client.post('/api/logout', {});
    assert.equal(logoutRes.status, 200);

    const afterLogout = await client.get('/api/profile');
    assert.equal(afterLogout.status, 401);
  });

  it('rejects invalid credentials, locks account after 5 failures, and rejects expired/bad tokens', async () => {
    const unauth = await request(app).get('/api/profile');
    assert.equal(unauth.status, 401);

    const badBearer = await request(app)
      .get('/api/profile')
      .set('Authorization', 'Bearer invalid.jwt.token');
    assert.equal(badBearer.status, 401);

    const expiredToken = jwt.sign(
      { id: 'x', email: 'bob@realm.test', userType: 'alumni' },
      process.env.JWT_SECRET,
      { expiresIn: -10 }
    );
    const expRes = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${expiredToken}`);
    assert.equal(expRes.status, 401);

    for (let i = 0; i < 5; i += 1) {
      const failRes = await request(app)
        .post('/api/login')
        .send({ email: 'bob@realm.test', password: 'WrongPassword1' });
      assert.equal(failRes.status, 401);
    }

    const lockedRes = await request(app)
      .post('/api/login')
      .send({ email: 'bob@realm.test', password: 'Password123' });
    assert.equal(lockedRes.status, 423);
  });
});
