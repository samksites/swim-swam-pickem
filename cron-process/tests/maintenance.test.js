const assert = require('node:assert/strict');
const test = require('node:test');
const { createRequire } = require('node:module');
const serverRequire = createRequire(require('node:path').resolve(__dirname, '../../swim-swam-server/package.json'));
serverRequire('dotenv/config');
const { Pool } = serverRequire('pg');
const config = serverRequire('./src/config/config.json');
const { removeStaleSessions, updateCompetitionStatuses } = serverRequire('./dist/cron-worker/cron-process/src/services/maintenance.service');
const { startScheduler } = serverRequire('./dist/cron-worker/cron-process/src/services/scheduler.service');
const { maintenanceJobs } = serverRequire('./dist/cron-worker/cron-process/src/services/maintenance.jobs');

test('maintenance jobs update only eligible temporary database rows', async () => {
  const db = config.database;
  const pool = new Pool({
    user: db.username,
    password: process.env.DB_PASSWORD,
    host: db.host,
    port: db.port,
    database: db.database,
    ssl: db.options?.ssl || false,
  });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL TIME ZONE 'Asia/Tokyo'");
    await client.query('CREATE TEMP TABLE signed_in_user (session_id text, last_active timestamp NOT NULL) ON COMMIT DROP');
    await client.query('CREATE TEMP TABLE competitions (comp_id int, status text, entries_open timestamptz, starts_on timestamptz) ON COMMIT DROP');
    await client.query(`
      INSERT INTO signed_in_user VALUES
        ('stale', CURRENT_TIMESTAMP - INTERVAL '10 minutes 1 second'),
        ('boundary', CURRENT_TIMESTAMP - INTERVAL '10 minutes'),
        ('recent', CURRENT_TIMESTAMP - INTERVAL '9 minutes');
    `);
    await client.query(`
      INSERT INTO competitions VALUES
        (1, 'upcoming', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '1 hour'),
        (2, 'open', CURRENT_TIMESTAMP - INTERVAL '1 hour', CURRENT_TIMESTAMP),
        (3, 'upcoming', CURRENT_TIMESTAMP - INTERVAL '2 hours', CURRENT_TIMESTAMP - INTERVAL '1 hour'),
        (4, 'upcoming', CURRENT_TIMESTAMP + INTERVAL '1 hour', CURRENT_TIMESTAMP + INTERVAL '2 hours'),
        (5, 'open', CURRENT_TIMESTAMP - INTERVAL '1 hour', CURRENT_TIMESTAMP + INTERVAL '1 hour'),
        (6, 'current', CURRENT_TIMESTAMP - INTERVAL '2 hours', CURRENT_TIMESTAMP - INTERVAL '1 hour'),
        (7, 'completed', CURRENT_TIMESTAMP - INTERVAL '2 hours', CURRENT_TIMESTAMP - INTERVAL '1 hour'),
        (8, 'incomplete', CURRENT_TIMESTAMP - INTERVAL '2 hours', CURRENT_TIMESTAMP - INTERVAL '1 hour');
    `);

    const runQuery = (text) => client.query(text);
    assert.equal(await removeStaleSessions(runQuery), 1);
    assert.deepEqual((await client.query('SELECT session_id FROM signed_in_user ORDER BY session_id')).rows.map((row) => row.session_id), ['boundary', 'recent']);
    assert.equal(await updateCompetitionStatuses(runQuery), 3);
    const statuses = (await client.query('SELECT status FROM competitions ORDER BY comp_id')).rows.map((row) => row.status);
    assert.deepEqual(statuses, ['open', 'current', 'current', 'upcoming', 'open', 'current', 'completed', 'incomplete']);
    assert.equal(await updateCompetitionStatuses(runQuery), 0);
    assert.equal(await removeStaleSessions(runQuery), 0);
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});

test('jobs run at startup and do not overlap; shutdown waits for active work', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let runs = 0;
  let finish;
  const stop = startScheduler([{
    name: 'test-job',
    intervalMs: 300000,
    run: () => {
      runs += 1;
      return new Promise((resolve) => { finish = resolve; });
    },
  }]);

  await Promise.resolve();
  assert.equal(runs, 1);
  t.mock.timers.tick(300000);
  await Promise.resolve();
  assert.equal(runs, 1);

  let stopped = false;
  const stopping = stop().then(() => { stopped = true; });
  await Promise.resolve();
  assert.equal(stopped, false);
  finish(1);
  await stopping;
  assert.equal(stopped, true);
  t.mock.timers.tick(300000);
  await Promise.resolve();
  assert.equal(runs, 1);
});

test('maintenance services propagate query errors', async () => {
  const failure = new Error('database unavailable');
  const fail = async () => { throw failure; };
  await assert.rejects(removeStaleSessions(fail), failure);
  await assert.rejects(updateCompetitionStatuses(fail), failure);
  await assert.rejects(removeStaleSessions(async () => ({ rowCount: null })), /affected row count/);
});

test('maintenance jobs run on their five-minute and hourly schedules', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const counts = new Map();
  const stop = startScheduler(maintenanceJobs.map((job) => ({
    ...job,
    run: async () => {
      counts.set(job.name, (counts.get(job.name) ?? 0) + 1);
      return 0;
    },
  })));
  const flush = async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  };
  await flush();
  assert.equal(counts.get('remove-stale-sessions'), 1);
  assert.equal(counts.get('update-competition-statuses'), 1);
  for (let i = 0; i < 11; i += 1) {
    t.mock.timers.tick(5 * 60 * 1000);
    await flush();
  }
  assert.equal(counts.get('remove-stale-sessions'), 12);
  assert.equal(counts.get('update-competition-statuses'), 1);
  t.mock.timers.tick(5 * 60 * 1000);
  await flush();
  assert.equal(counts.get('remove-stale-sessions'), 13);
  assert.equal(counts.get('update-competition-statuses'), 2);
  await stop();
});
