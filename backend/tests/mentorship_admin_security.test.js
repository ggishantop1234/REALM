const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setupTestContext, createAuthenticatedClient, seedAdmin } = require('./testHelper');

describe('Mentorship, Office Hours, Notifications, Admin & Security', () => {
  let app;
  let pool;
  let adminClient;
  let studentClient;
  let alumniClient;
  let studentId;
  let alumniId;

  before(async () => {
    ({ app, pool } = await setupTestContext());
    await seedAdmin(pool, 'admin@realm.test', 'AdminPass123');

    const sReg = await request(app).post('/api/register').send({
      fullName: 'Mentee Student',
      email: 'mentee@realm.test',
      password: 'Password123',
      userType: 'student',
      course: 'B.Tech',
      branch: 'CSE',
      year: 2027,
      enrollmentNumber: 'E-301',
    });
    studentId = sReg.body.user.id;

    const aReg = await request(app).post('/api/register').send({
      fullName: 'Mentor Alumni',
      email: 'mentor@realm.test',
      password: 'Password123',
      userType: 'alumni',
      course: 'B.Tech',
      branch: 'CSE',
      year: 2019,
      enrollmentNumber: 'E-302',
    });
    alumniId = aReg.body.user.id;

    adminClient = createAuthenticatedClient(app);
    await adminClient.login('admin@realm.test', 'AdminPass123');
    studentClient = createAuthenticatedClient(app);
    await studentClient.login('mentee@realm.test', 'Password123');
    alumniClient = createAuthenticatedClient(app);
    await alumniClient.login('mentor@realm.test', 'Password123');
  });

  after(async () => {
    await pool.end();
  });

  it('enforces admin-only user verification, stats, broadcast, and safe user deletion', async () => {
    // Student blocked from admin endpoints
    const stuUsers = await studentClient.get('/api/admin/users');
    assert.equal(stuUsers.status, 403);
    const stuVerify = await studentClient.post(`/api/admin/verify-user/${alumniId}`, {});
    assert.equal(stuVerify.status, 403);

    // Before verification, alumni does not appear in /api/alumni
    const beforeAlum = await studentClient.get('/api/alumni');
    assert.equal(beforeAlum.status, 200);
    assert.equal(beforeAlum.body.data.length, 0);

    // Admin verifies alumni
    const verifyRes = await adminClient.post(`/api/admin/verify-user/${alumniId}`, {});
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.user.verified, true);

    // Now verified alumni appears
    const afterAlum = await studentClient.get('/api/alumni');
    assert.equal(afterAlum.body.data.length, 1);

    // Admin stats & broadcast
    const statsRes = await adminClient.get('/api/admin/stats');
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.body.users.students, 1);
    assert.equal(statsRes.body.users.alumni, 1);

    // Role-specific dashboard stats & activities + health check
    const stuDash = await studentClient.get('/api/dashboard/stats');
    assert.equal(stuDash.status, 200);
    assert.equal(stuDash.body['Alumni Available'], 1);

    const actsRes = await alumniClient.get('/api/dashboard/activities');
    assert.equal(actsRes.status, 200);
    assert.ok(Array.isArray(actsRes.body));

    const healthRes = await request(app).get('/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.status, 'ok');

    const bcastRes = await adminClient.post('/api/admin/notify', {
      title: 'Maintenance Notice',
      message: 'Scheduled upgrade tonight.',
      targetType: 'student',
    });
    assert.equal(bcastRes.status, 200);
    assert.equal(bcastRes.body.count, 1);
  });

  it('handles office hours booking, duplicate prevention, and mentorship workflow', async () => {
    // Alumni creates future slot
    const slotRes = await alumniClient.post('/api/office-hours', {
      date: '2027-06-15',
      startTime: '16:00',
      endTime: '17:00',
      description: 'Resume review',
      maxBookings: 1,
    });
    assert.equal(slotRes.status, 201);
    const slotId = slotRes.body.slot.id;

    // Alumni cannot book own slot
    const selfBook = await alumniClient.post(`/api/office-hours/${slotId}/book`, {});
    assert.equal(selfBook.status, 400);

    // Student books slot
    const bookOk = await studentClient.post(`/api/office-hours/${slotId}/book`, {
      message: 'Please review my backend resume',
    });
    assert.equal(bookOk.status, 200);

    // Duplicate booking blocked
    const dupBook = await studentClient.post(`/api/office-hours/${slotId}/book`, {});
    assert.equal(dupBook.status, 409);

    // Mentorship request lifecycle
    const mReq = await studentClient.post('/api/mentorship', {
      alumniId,
      topic: 'Backend Career Advice',
      message: 'Would appreciate guidance on PostgreSQL and distributed systems.',
      preferredTime: 'Weekends',
    });
    assert.equal(mReq.status, 201);
    const reqId = mReq.body.request.id;

    // Duplicate pending mentorship request blocked
    const dupM = await studentClient.post('/api/mentorship', {
      alumniId,
      topic: 'Another Topic',
      message: 'Duplicate pending request should be rejected.',
    });
    assert.equal(dupM.status, 409);

    // Student cannot accept own mentorship request
    const stuPatch = await studentClient.patch(`/api/mentorship/${reqId}`, { status: 'accepted' });
    assert.equal(stuPatch.status, 403);

    // Alumni accepts request
    const alumPatch = await alumniClient.patch(`/api/mentorship/${reqId}`, {
      status: 'accepted',
      responseMessage: 'Happy to help! Let us meet Saturday.',
    });
    assert.equal(alumPatch.status, 200);
    assert.equal(alumPatch.body.request.status, 'accepted');
  });

  it('isolates notifications per user and blocks XSS / SQLi abuse', async () => {
    const stuNotifs = await studentClient.get('/api/notifications');
    assert.equal(stuNotifs.status, 200);
    assert.ok(stuNotifs.body.length >= 2);
    const stuNotifId = stuNotifs.body[0].id;

    // Alumni tries to mark student's notification read -> 0 updated, student's unread untouched
    const crossMark = await alumniClient.post('/api/notifications/mark-read', {
      notificationIds: [stuNotifId],
    });
    assert.equal(crossMark.status, 200);
    assert.equal(crossMark.body.updated, 0);

    // Student marks own notification read
    const ownMark = await studentClient.post('/api/notifications/mark-read', {
      notificationIds: [stuNotifId],
    });
    assert.equal(ownMark.status, 200);
    assert.equal(ownMark.body.updated, 1);

    // SQL injection attempt in login & search safely handled
    const sqliLogin = await request(app).post('/api/login').send({
      email: "admin@realm.test' OR '1'='1",
      password: "' OR '1'='1",
    });
    assert.equal(sqliLogin.status, 400);

    const sqliSearch = await studentClient.get("/api/search?q=' OR 1=1; DROP TABLE users;--");
    assert.equal(sqliSearch.status, 200);

    // XSS payload in question & CSP header check
    const xssQ = await studentClient.post('/api/questions', {
      title: '<script>alert(1)</script> Question',
      content: 'Testing <img src=x onerror=alert(1)> payload handling cleanly.',
    });
    assert.equal(xssQ.status, 201);

    const homeRes = await request(app).get('/');
    assert.equal(homeRes.status, 200);
    assert.ok(!homeRes.headers['content-security-policy'].includes("'unsafe-inline'") ||
      homeRes.headers['content-security-policy'].includes("script-src 'self'"));
    assert.ok(homeRes.headers['content-security-policy'].includes("script-src 'self'"));
    assert.ok(!homeRes.text.includes('onclick='));

    // Admin cannot delete self, can delete non-admin
    const delSelf = await adminClient.delete(`/api/admin/users/${(await adminClient.get('/api/profile')).body.id}`);
    assert.equal(delSelf.status, 400);

    const delStudent = await adminClient.delete(`/api/admin/users/${studentId}`);
    assert.equal(delStudent.status, 200);
  });
});
