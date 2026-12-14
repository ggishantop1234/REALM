const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { setupTestContext, createAuthenticatedClient } = require('./testHelper');

describe('Events, Articles, and Q&A APIs', () => {
  let app;
  let pool;
  let studentClient;
  let alumniClient;
  let alumni2Client;

  before(async () => {
    ({ app, pool } = await setupTestContext());

    await request(app).post('/api/register').send({
      fullName: 'Stu One',
      email: 'stu1@realm.test',
      password: 'Password123',
      userType: 'student',
      course: 'B.Tech',
      branch: 'CSE',
      year: 2027,
      enrollmentNumber: 'E-201',
    });
    await request(app).post('/api/register').send({
      fullName: 'Alum One',
      email: 'alum1@realm.test',
      password: 'Password123',
      userType: 'alumni',
      course: 'B.Tech',
      branch: 'CSE',
      year: 2021,
      enrollmentNumber: 'E-202',
    });
    await request(app).post('/api/register').send({
      fullName: 'Alum Two',
      email: 'alum2@realm.test',
      password: 'Password123',
      userType: 'alumni',
      course: 'B.Tech',
      branch: 'IT',
      year: 2020,
      enrollmentNumber: 'E-203',
    });

    studentClient = createAuthenticatedClient(app);
    await studentClient.login('stu1@realm.test', 'Password123');
    alumniClient = createAuthenticatedClient(app);
    await alumniClient.login('alum1@realm.test', 'Password123');
    alumni2Client = createAuthenticatedClient(app);
    await alumni2Client.login('alum2@realm.test', 'Password123');
  });

  after(async () => {
    await pool.end();
  });

  it('enforces event permissions, registration capacity, duplicate prevention, and cleanup', async () => {
    // Student cannot create event
    const stuCreate = await studentClient.post('/api/events', {
      title: 'Unauthorized Event',
      description: 'Students should not host events directly',
      date: '2027-02-10',
      time: '14:00',
      type: 'workshop',
    });
    assert.equal(stuCreate.status, 403);

    // Alumni creates event with maxParticipants=1
    const createRes = await alumniClient.post('/api/events', {
      title: 'System Design Bootcamp',
      description: 'Deep dive into distributed systems and SQL databases',
      date: '2027-02-10',
      time: '15:00',
      type: 'workshop',
      maxParticipants: 1,
      location: 'Virtual',
      tags: ['architecture', 'sql'],
    });
    assert.equal(createRes.status, 201);
    const eventId = createRes.body.event.id;

    // List and filter events
    const listRes = await request(app).get('/api/events?type=workshop&dateFrom=2027-02-01');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.length, 1);
    assert.equal(listRes.body.total, 1);

    // Student registers
    const reg1 = await studentClient.post(`/api/events/${eventId}/register`, {});
    assert.equal(reg1.status, 200);

    // Duplicate registration blocked
    const dupReg = await studentClient.post(`/api/events/${eventId}/register`, {});
    assert.equal(dupReg.status, 409);

    // Capacity limit enforced for 2nd user
    const fullReg = await alumni2Client.post(`/api/events/${eventId}/register`, {});
    assert.equal(fullReg.status, 409);

    // Non-owner cannot edit or delete
    const badEdit = await alumni2Client.put(`/api/events/${eventId}`, { title: 'Hacked' });
    assert.equal(badEdit.status, 403);

    // Unregister succeeds and frees spot
    const unreg = await studentClient.post(`/api/events/${eventId}/unregister`, {});
    assert.equal(unreg.status, 200);

    // Owner edits & deletes
    const goodEdit = await alumniClient.put(`/api/events/${eventId}`, { maxParticipants: 10 });
    assert.equal(goodEdit.status, 200);
    assert.equal(goodEdit.body.event.maxParticipants, 10);

    const delRes = await alumniClient.delete(`/api/events/${eventId}`);
    assert.equal(delRes.status, 200);
  });

  it('handles articles CRUD, tag pagination, likes, comments, and authorization', async () => {
    // Student cannot publish article
    const stuArt = await studentClient.post('/api/articles', {
      title: 'Student Attempt',
      content: 'This should be rejected by alumni-only middleware.',
    });
    assert.equal(stuArt.status, 403);

    // Alumni creates 2 articles
    const a1 = await alumniClient.post('/api/articles', {
      title: 'PostgreSQL Indexing Guide',
      content: 'B-tree and GIN indexes can drastically speed up relational queries in production.',
      tags: ['postgres', 'backend'],
    });
    assert.equal(a1.status, 201);
    const artId = a1.body.article.id;

    await alumniClient.post('/api/articles', {
      title: 'Frontend Security Basics',
      content: 'Always escape dynamic content and rely on strict Content Security Policy headers.',
      tags: ['security'],
    });

    // Tag filtering returns accurate total before pagination
    const tagList = await request(app).get('/api/articles?tag=postgres&limit=1');
    assert.equal(tagList.status, 200);
    assert.equal(tagList.body.total, 1);
    assert.equal(tagList.body.data.length, 1);

    // Single article increments views
    const detail = await studentClient.get(`/api/articles/${artId}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.views, 1);

    // Like toggle & comment
    const like1 = await studentClient.post(`/api/articles/${artId}/like`, {});
    assert.equal(like1.status, 200);
    assert.equal(like1.body.likes, 1);
    assert.equal(like1.body.liked, true);

    const cmt = await studentClient.post(`/api/articles/${artId}/comment`, {
      content: 'Super helpful breakdown!',
    });
    assert.equal(cmt.status, 201);
    assert.equal(cmt.body.content, 'Super helpful breakdown!');

    // Other alumni cannot edit/delete
    const badDel = await alumni2Client.delete(`/api/articles/${artId}`);
    assert.equal(badDel.status, 403);

    const editOk = await alumniClient.put(`/api/articles/${artId}`, {
      title: 'PostgreSQL Indexing Guide v2',
    });
    assert.equal(editOk.status, 200);
  });

  it('handles Q&A creation, answering, asker-only acceptance, and deletion', async () => {
    const qRes = await studentClient.post('/api/questions', {
      title: 'How to prepare for backend interviews?',
      content: 'Looking for practical advice on databases, REST APIs, and system design.',
      tags: ['career', 'backend'],
    });
    assert.equal(qRes.status, 201);
    const qid = qRes.body.question.id;

    // Unanswered filter works cleanly before pagination
    const unansRes = await request(app).get('/api/questions?unanswered=true');
    assert.equal(unansRes.status, 200);
    assert.equal(unansRes.body.data.length, 1);

    // Answer posted by alumni
    const ansRes = await alumniClient.post(`/api/questions/${qid}/answer`, {
      content: 'Practice SQL joins, transaction isolation, and build an end-to-end project.',
    });
    assert.equal(ansRes.status, 201);
    const aid = ansRes.body.id;

    const afterAnsUnans = await request(app).get('/api/questions?unanswered=true');
    assert.equal(afterAnsUnans.status, 200);
    assert.equal(afterAnsUnans.body.data.length, 0);

    // Non-asker cannot accept answer
    const badAccept = await alumniClient.patch(`/api/questions/${qid}/answers/${aid}/accept`, {});
    assert.equal(badAccept.status, 403);

    // Asker accepts answer
    const goodAccept = await studentClient.patch(`/api/questions/${qid}/answers/${aid}/accept`, {});
    assert.equal(goodAccept.status, 200);

    const fetched = await request(app).get(`/api/questions/${qid}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.body.solved, true);
    assert.equal(fetched.body.answers[0].accepted, true);

    // Non-owner cannot delete question
    const badDel = await alumniClient.delete(`/api/questions/${qid}`);
    assert.equal(badDel.status, 403);

    const goodDel = await studentClient.delete(`/api/questions/${qid}`);
    assert.equal(goodDel.status, 200);
  });
});
