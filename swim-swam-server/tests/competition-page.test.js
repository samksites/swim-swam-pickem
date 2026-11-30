require('dotenv/config');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { Pool } = require('pg');
const config = require('../src/config/config.json').database;
const { competitionPageQueries } = require('../dist/sql/competitionPage.queries');
const { competitionQueries } = require('../dist/sql/competition.queries');

test('entry snapshots, competition-scoped rankings, ties, and personal picks', async () => {
  const pool = new Pool({
    user: config.username, password: process.env.DB_PASSWORD, host: config.host,
    port: config.port, database: config.database, ssl: config.options?.ssl || false,
  });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('CREATE SCHEMA competition_page_test');
    await client.query('SET LOCAL search_path TO competition_page_test');
    await client.query(`
      CREATE TABLE competitions (comp_id int PRIMARY KEY, title text, status text, picks_per_event int);
      CREATE TABLE swimswam_user (public_user_id int PRIMARY KEY, username text);
      CREATE TABLE usercompetitions (user_competition_id int, public_user_id int, comp_id int, total_score int, picks_status int);
      CREATE TABLE competitiondays (day_id int, day_title text, day_order int, comp_id int);
      CREATE TABLE competitionevent (event_id int, event_title text, event_order int, day_id int);
      CREATE TABLE swimmers (swimmer_id int, swimmer_name text);
      CREATE TABLE results (competition_id int, event_id int,
        swimmer_id_1 int, result_1 int, swimmer_id_2 int, result_2 int,
        swimmer_id_3 int, result_3 int, swimmer_id_4 int, result_4 int);
      CREATE TABLE picks (pick_id int, user_competition_id int, event_id int,
        predicted_winner_id int, predicted_second_id int, predicted_third_id int, predicted_fourth_id int);
      INSERT INTO competitions VALUES (1, 'Meet', 'open', 2), (2, 'Other', 'current', 2), (3, 'Empty', 'open', 2);
      INSERT INTO swimswam_user VALUES (1, 'Amy'), (2, 'Bob'), (3, 'Cat');
      INSERT INTO usercompetitions VALUES (11, 1, 1, 8, 1), (12, 2, 1, 8, 1),
        (13, 3, 1, 2, -1), (14, 3, 2, 100, 1);
      INSERT INTO competitiondays VALUES (1, 'Day 1', 1, 1);
      INSERT INTO competitionevent VALUES (1, 'Event 1', 1, 1);
      INSERT INTO swimmers VALUES (1, 'First'), (2, 'Second');
      INSERT INTO picks VALUES (1, 11, 1, 1, 2, NULL, NULL), (2, 12, 1, 2, 1, NULL, NULL);
    `);
    const migration = fs.readFileSync(path.resolve(__dirname, '../../pickemDB/tableManagment/addSubmittedEntries.sql'), 'utf8');
    await client.query(migration.replace(/^BEGIN;\s*/, '').replace(/\s*COMMIT;\s*$/, ''));
    assert.equal((await client.query(competitionPageQueries.competition, [1])).rowCount, 0);
    assert.equal((await client.query(competitionPageQueries.publicEntry, [1, 11])).rowCount, 0);
    await client.query("UPDATE competitions SET status = 'current' WHERE comp_id IN (1, 3)");
    assert.equal((await client.query(competitionPageQueries.competition, [1])).rows[0].submitted_entries, 2);
    assert.equal((await client.query(competitionPageQueries.competition, [3])).rows[0].submitted_entries, 0);
    await client.query('UPDATE usercompetitions SET picks_status = 1 WHERE user_competition_id = 13');
    await client.query("UPDATE competitions SET status = 'completed' WHERE comp_id = 1");
    assert.equal((await client.query(competitionPageQueries.competition, [1])).rows[0].submitted_entries, 2);
    assert.deepEqual((await client.query(competitionPageQueries.leaderboard, [1])).rows.map(({ username, rank, total_score }) => [username, rank, total_score]), [
      ['Amy', 1, 8], ['Bob', 1, 8], ['Cat', 3, 2],
    ]);
    assert.equal((await client.query(competitionPageQueries.publicEntry, [1, 12])).rows[0].username, 'Bob');
    assert.equal((await client.query(competitionPageQueries.publicEntry, [1, 14])).rowCount, 0);
    assert.equal((await client.query(competitionPageQueries.publicEntry, [2, 11])).rowCount, 0);
    const picks = (await client.query(competitionPageQueries.picks, [1, 11])).rows;
    assert.equal(picks[0].first_pick, 'First');
    assert.equal(picks[0].second_pick, 'Second');
    assert.deepEqual(picks[0].pick_points, [null, null, null, null]);
    assert.equal((await client.query(competitionPageQueries.picks, [1, 12])).rows[0].first_pick, 'Second');
    assert.equal((await client.query(competitionPageQueries.picks, [1, 13])).rows[0].pick_id, null);
    assert.equal((await client.query(competitionPageQueries.picks, [1, 14])).rowCount, 0);
    await client.query('INSERT INTO results VALUES (1, 1, 1, 1, 2, 1, NULL, NULL, NULL, NULL)');
    const tiedPicks = (await client.query(competitionPageQueries.picks, [1, 11])).rows[0];
    assert.deepEqual(tiedPicks.pick_points, [3, 1, null, null]);
    assert.deepEqual((await client.query(competitionPageQueries.picks, [1, 12])).rows[0].pick_points, [3, 1, null, null]);
    assert.deepEqual((await client.query(competitionPageQueries.picks, [1, 13])).rows[0].pick_points, [null, null, null, null]);
    await client.query(competitionQueries.recalculateCompetitionScores, [1]);
    const score = (await client.query('SELECT total_score FROM usercompetitions WHERE user_competition_id = 11')).rows[0].total_score;
    assert.equal(tiedPicks.pick_points.reduce((sum, points) => sum + (points ?? 0), 0), score);
    await client.query('UPDATE results SET swimmer_id_1 = 2, result_1 = 1, swimmer_id_2 = NULL, result_2 = NULL WHERE competition_id = 1');
    assert.deepEqual((await client.query(competitionPageQueries.picks, [1, 11])).rows[0].pick_points, [0, 1, null, null]);
    await client.query('UPDATE results SET swimmer_id_1 = 2, result_1 = 2, swimmer_id_2 = 1, result_2 = 1 WHERE competition_id = 1');
    assert.deepEqual((await client.query(competitionPageQueries.picks, [1, 11])).rows[0].pick_points, [3, 3, null, null]);
    await client.query('UPDATE results SET swimmer_id_1 = 1, result_1 = NULL, swimmer_id_2 = NULL, result_2 = NULL WHERE competition_id = 1');
    assert.deepEqual((await client.query(competitionPageQueries.picks, [1, 11])).rows[0].pick_points, [1, 0, null, null]);
    await client.query(competitionQueries.recalculateCompetitionScores, [1]);
    assert.equal((await client.query('SELECT total_score FROM usercompetitions WHERE user_competition_id = 11')).rows[0].total_score, 1);
    await client.query('INSERT INTO results VALUES (2, 1, 1, 1, NULL, NULL, NULL, NULL, NULL, NULL)');
    await client.query('UPDATE results SET swimmer_id_1 = NULL, result_1 = NULL WHERE competition_id = 1');
    assert.deepEqual((await client.query(competitionPageQueries.picks, [1, 11])).rows[0].pick_points, [null, null, null, null]);
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});
