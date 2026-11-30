const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const auth = require('../dist/services/auth.service');
const db = require('../dist/services/dbService');
const routes = require('../dist/routes/competition.routes').default;
const { competitionPageQueries } = require('../dist/sql/competitionPage.queries');
const competitionService = require('../dist/services/competition.service').default;

test('public search restricts statuses and returns only public fields', async () => {
  const original = competitionService.getCompetitionsByFilters;
  const calls = [];
  competitionService.getCompetitionsByFilters = async (filters) => {
    calls.push(filters);
    return {
      items: [{ comp_id: 1, title: 'Meet', status: 'completed', starts_on: '2026-01-01', private_field: 'hidden' }],
      totalPages: 2,
    };
  };
  const app = express();
  app.use('/api/competitions', routes);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/competitions/search`;
    const result = await (await fetch(`${url}?search=Meet&page=2&statuses=incomplete`)).json();
    assert.deepEqual(calls[0], {
      statuses: ['upcoming', 'open', 'current', 'completed'], search: 'Meet', page: 2, pageSize: 10,
    });
    assert.deepEqual(result.data, {
      items: [{ comp_id: 1, title: 'Meet', status: 'completed', starts_on: '2026-01-01' }],
      totalPages: 2,
    });
    assert.equal((await fetch(`${url}?page=0`)).status, 400);
    assert.equal((await fetch(`${url}?page=1&page=2`)).status, 400);
    assert.equal(calls.length, 1);
    competitionService.getCompetitionsByFilters = async () => { throw new Error('database unavailable'); };
    assert.equal((await fetch(url)).status, 500);
  } finally {
    competitionService.getCompetitionsByFilters = original;
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('overview returns public rankings and only the signed-in user’s picks', async () => {
  const original = {
    getSessionUser: auth.getSessionUser,
    getSessionCookieValue: auth.getSessionCookieValue,
    getUserBySessionId: auth.getUserBySessionId,
    query: db.query,
  };
  let picksQueries = 0;
  auth.getSessionUser = () => null;
  auth.getSessionCookieValue = (cookie) => cookie ? 'session' : undefined;
  auth.getUserBySessionId = async () => ({ publicUserId: '42' });
  db.query = async (sql, params) => {
    if (sql === competitionPageQueries.competition) {
      return { rows: params[0] === 1 ? [{ comp_id: 1, title: 'Meet', status: 'current', submitted_entries: 1 }] : [] };
    }
    if (sql === competitionPageQueries.leaderboard) {
      return { rows: [
        { user_competition_id: 3, public_user_id: 42, username: 'Amy', total_score: 9, rank: 1 },
        { user_competition_id: 4, public_user_id: 99, username: 'Bob', total_score: 4, rank: 2 },
      ] };
    }
    if (sql === competitionPageQueries.picks) {
      picksQueries += 1;
      assert.equal(params[0], 1);
      assert.ok([3, 4].includes(params[1]));
      return { rows: [{ event_title: 'Event', first_pick: params[1] === 3 ? 'Swimmer' : 'Bob swimmer', pick_points: [3, 1, 0, null] }] };
    }
    if (sql === competitionPageQueries.publicEntry) {
      return { rows: params[0] === 1 && params[1] === 4 ? [{ user_competition_id: 4, username: 'Bob' }] : [] };
    }
    throw new Error('Unexpected query');
  };
  const app = express();
  app.use('/api/competitions', routes);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/competitions/public/1/overview`;
    const anonymous = await (await fetch(url)).json();
    assert.equal(anonymous.data.signedIn, false);
    assert.equal(anonymous.data.myEntry, null);
    assert.deepEqual(anonymous.data.picks, []);
    assert.equal(picksQueries, 0);
    assert.equal(anonymous.data.leaderboard.length, 2);
    assert.equal(anonymous.data.leaderboard[0].public_user_id, undefined);
    assert.equal(anonymous.data.leaderboard[1].user_competition_id, 4);
    const signedIn = await (await fetch(`${url}?publicUserId=99`, { headers: { cookie: 'test=session' } })).json();
    assert.equal(signedIn.data.myEntry.user_competition_id, 3);
    assert.equal(signedIn.data.myEntry.rank, 1);
    assert.equal(signedIn.data.picks[0].first_pick, 'Swimmer');
    assert.deepEqual(signedIn.data.picks[0].pick_points, [3, 1, 0, null]);
    assert.equal(picksQueries, 1);
    const picksUrl = url.replace('/overview', '/entries/4/picks');
    const other = await (await fetch(picksUrl)).json();
    assert.equal(other.data.username, 'Bob');
    assert.equal(other.data.picks[0].first_pick, 'Bob swimmer');
    assert.deepEqual(other.data.picks[0].pick_points, [3, 1, 0, null]);
    assert.equal((await fetch(picksUrl.replace('/1/', '/2/'))).status, 404);
    assert.equal((await fetch(picksUrl.replace('/4/', '/999/'))).status, 404);
    assert.equal((await fetch(picksUrl.replace('/4/', '/0/'))).status, 400);
    assert.equal(picksQueries, 2);
    const notFound = await fetch(url.replace('/1/', '/2/'));
    assert.equal(notFound.status, 404);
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
