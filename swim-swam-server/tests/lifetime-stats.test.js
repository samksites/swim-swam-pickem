require('dotenv/config');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { Pool } = require('pg');
const config = require('../src/config/config.json').database;

test('lifetime statistics follow entries, scores, ties, completion and deletion', async () => {
  const pool = new Pool({
    user: config.username, password: process.env.DB_PASSWORD, host: config.host,
    port: config.port, database: config.database, ssl: config.options?.ssl || false,
  });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('CREATE SCHEMA lifetime_stats_test');
    await client.query('SET LOCAL search_path TO lifetime_stats_test');
    await client.query(`
      CREATE TABLE swimswam_user (public_user_id int PRIMARY KEY);
      CREATE TABLE competitions (comp_id int PRIMARY KEY, status text NOT NULL);
      CREATE TABLE usercompetitions (
        public_user_id int REFERENCES swimswam_user ON DELETE CASCADE,
        comp_id int REFERENCES competitions ON DELETE CASCADE,
        total_score int,
        UNIQUE (public_user_id, comp_id)
      );
      INSERT INTO swimswam_user VALUES (1), (2), (3), (4);
      INSERT INTO competitions VALUES (1, 'current'), (2, 'completed');
      INSERT INTO usercompetitions VALUES (1, 1, 4), (2, 1, 10), (1, 2, 5), (2, 2, 5), (3, 2, 9);
    `);
    const migration = fs.readFileSync(path.resolve(__dirname, '../../pickemDB/tableManagment/addLifetimeStats.sql'), 'utf8');
    await client.query(migration.replace(/^BEGIN;\s*/, '').replace(/\s*COMMIT;\s*$/, ''));
    const stats = async () => (await client.query(`
      SELECT public_user_id, total_points_scored::int AS points,
             competitions_entered::int AS entries, highest_rank::int AS rank
      FROM swimswam_user ORDER BY public_user_id
    `)).rows;
    assert.deepEqual(await stats(), [
      { public_user_id: 1, points: 9, entries: 2, rank: 2 },
      { public_user_id: 2, points: 15, entries: 2, rank: 2 },
      { public_user_id: 3, points: 9, entries: 1, rank: 1 },
      { public_user_id: 4, points: 0, entries: 0, rank: null },
    ]);
    await client.query("UPDATE competitions SET status = 'completed' WHERE comp_id = 1");
    await client.query('UPDATE usercompetitions SET total_score = 11 WHERE comp_id = 2 AND public_user_id = 1');
    assert.deepEqual((await stats()).map((row) => row.rank), [1, 1, 2, null]);
    await client.query('DELETE FROM usercompetitions WHERE public_user_id = 1');
    const afterDelete = await stats();
    assert.deepEqual(afterDelete[0], { public_user_id: 1, points: 0, entries: 0, rank: null });
    assert.equal(afterDelete[2].rank, 1);
    await client.query('INSERT INTO usercompetitions VALUES (4, 2, 20)');
    assert.deepEqual((await stats()).map((row) => row.rank), [null, 1, 2, 1]);
    await client.query('INSERT INTO usercompetitions VALUES (4, 2, 1) ON CONFLICT (public_user_id, comp_id) DO UPDATE SET total_score = EXCLUDED.total_score');
    assert.deepEqual((await stats()).map((row) => row.rank), [null, 1, 1, 3]);
    await client.query('DELETE FROM swimswam_user WHERE public_user_id = 4');
    assert.equal((await stats())[2].rank, 1);
    await client.query('DELETE FROM competitions WHERE comp_id = 2');
    assert.deepEqual(await stats(), [
      { public_user_id: 1, points: 0, entries: 0, rank: null },
      { public_user_id: 2, points: 10, entries: 1, rank: 1 },
      { public_user_id: 3, points: 0, entries: 0, rank: null },
    ]);
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});
