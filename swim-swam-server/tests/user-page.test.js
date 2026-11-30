const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const auth = require('../dist/services/auth.service');
const db = require('../dist/services/dbService');
const authRoutes = require('../dist/routes/auth.routes').default;

test('profile uses the signed-in user and rejects unauthenticated requests', async () => {
  const original = {
    getSessionUser: auth.getSessionUser,
    getSessionCookieValue: auth.getSessionCookieValue,
    getUserBySessionId: auth.getUserBySessionId,
    query: db.query,
  };
  const calls = [];
  auth.getSessionUser = () => null;
  auth.getSessionCookieValue = (cookie) => cookie ? 'session' : undefined;
  auth.getUserBySessionId = async () => ({ publicUserId: '42' });
  db.query = async (sql, params) => {
    calls.push(params);
    return sql.includes('FROM swimswam_user')
      ? { rows: [{ created_on: '2026-01-01', total_points_scored: '12', competitions_entered: '1', highest_rank: '2' }] }
      : { rows: [{ comp_id: 7, title: 'Meet', status: 'completed', total_score: 12 }] };
  };
  const app = express();
  app.use('/api/auth', authRoutes);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/auth/profile`;
    const anonymous = await fetch(url);
    assert.equal(anonymous.status, 401);
    assert.deepEqual(calls, []);
    const response = await fetch(`${url}?publicUserId=99`, { headers: { cookie: 'test=session' } });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.stats.total_points_scored, '12');
    assert.equal(body.data.competitions[0].title, 'Meet');
    assert.deepEqual(calls, [['42'], ['42']]);
  } finally {
    Object.assign(auth, {
      getSessionUser: original.getSessionUser,
      getSessionCookieValue: original.getSessionCookieValue,
      getUserBySessionId: original.getUserBySessionId,
    });
    db.query = original.query;
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
