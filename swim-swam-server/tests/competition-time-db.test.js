require('dotenv/config');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { Pool } = require('pg');
const config = require('../src/config/config.json').database;
const { competitionQueries } = require('../dist/sql/competition.queries');

test('migration and deadlines preserve Eastern instants independently of database timezone', async () => {
  const pool = new Pool({
    user: config.username, password: process.env.DB_PASSWORD, host: config.host,
    port: config.port, database: config.database, ssl: config.options?.ssl || false,
  });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL TIME ZONE 'Asia/Tokyo'");
    await client.query(`
      CREATE TEMP TABLE competitions (
        comp_id int PRIMARY KEY, title text, entries_open timestamp NOT NULL,
        status text, starts_on timestamp NOT NULL, gender text, meet_type text, picks_per_event int
      ) ON COMMIT DROP;
      SET LOCAL search_path TO pg_temp;
      INSERT INTO competitions VALUES
        (1, 'Winter', '2026-11-28 14:00', 'upcoming', '2026-11-29 14:00', 'M', 'LCM', 4),
        (2, 'Summer', '2026-07-28 14:00', 'incomplete', '2026-07-29 14:00', 'M', 'LCM', 4);
    `);
    const sql = fs.readFileSync(path.resolve(__dirname, '../../pickemDB/tableManagment/competitionEasternTime.sql'), 'utf8')
      .replace(/^BEGIN;\s*/, '').replace(/\s*COMMIT;\s*$/, '');
    await client.query(sql);
    await client.query(sql);
    const rows = (await client.query('SELECT entries_open, starts_on FROM competitions ORDER BY comp_id')).rows;
    assert.equal(rows[0].starts_on.toISOString(), '2026-11-29T19:00:00.000Z');
    assert.equal(rows[1].starts_on.toISOString(), '2026-07-29T18:00:00.000Z');
    const opening = rows[0].entries_open.toISOString();
    await client.query(competitionQueries.upsertCompetition,
      [1, 'Winter', new Date().toISOString(), 'upcoming', '2099-11-29T19:00:00Z', 'M', 'LCM', 4]);
    assert.equal((await client.query('SELECT entries_open FROM competitions WHERE comp_id = 1')).rows[0].entries_open.toISOString(), opening);
    await client.query(competitionQueries.upsertCompetition,
      [2, 'Summer', '2020-01-01T00:00:00Z', 'open', '2099-07-29T18:00:00Z', 'M', 'LCM', 4]);
    assert.equal((await client.query('SELECT entries_open = CURRENT_TIMESTAMP AS opened_now FROM competitions WHERE comp_id = 2')).rows[0].opened_now, true);

    await client.query("UPDATE competitions SET status = 'open', starts_on = clock_timestamp() + INTERVAL '1 second' WHERE comp_id = 1");
    assert.equal((await client.query(competitionQueries.lockCompetitionForPicks, [1])).rows[0].entries_not_closed, true);
    await client.query("UPDATE competitions SET starts_on = clock_timestamp() + INTERVAL '0.1 seconds' WHERE comp_id = 1");
    await client.query('SELECT pg_sleep(0.2)');
    assert.equal((await client.query(competitionQueries.lockCompetitionForPicks, [1])).rows[0].entries_not_closed, false);
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});
