require('dotenv/config');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { Pool } = require('pg');
const config = require('../src/config/config.json').database;
const { competitionQueries } = require('../dist/sql/competition.queries');

const readSql = (...parts) => fs.readFileSync(path.resolve(__dirname, '../../pickemDB', ...parts), 'utf8')
  .replace(/^BEGIN;\s*/m, '').replace(/\s*COMMIT;\s*$/, '');

test('Test 1 fixture creates varied, scored entries without overwriting existing data', async () => {
  const pool = new Pool({
    user: config.username, password: process.env.DB_PASSWORD, host: config.host,
    port: config.port, database: config.database, ssl: config.options?.ssl || false,
  });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('CREATE SCHEMA test1_fixture_test');
    await client.query('SET LOCAL search_path TO test1_fixture_test');
    await client.query(`
      CREATE TABLE competitions (comp_id int PRIMARY KEY, title text, status text, picks_per_event int);
      CREATE TABLE swimswam_user (public_user_id int PRIMARY KEY, username text UNIQUE, email text UNIQUE, admin boolean);
      CREATE TABLE usercompetitions (user_competition_id serial PRIMARY KEY, public_user_id int REFERENCES swimswam_user,
        comp_id int REFERENCES competitions, total_score int DEFAULT 0, picks_status int, UNIQUE(public_user_id, comp_id));
      CREATE TABLE competitiondays (day_id int PRIMARY KEY, comp_id int REFERENCES competitions, day_order int);
      CREATE TABLE competitionevent (event_id int PRIMARY KEY, day_id int REFERENCES competitiondays, event_order int);
      CREATE TABLE swimmers (swimmer_id int PRIMARY KEY, event_id int REFERENCES competitionevent);
      CREATE TABLE picks (pick_id serial PRIMARY KEY, user_competition_id int REFERENCES usercompetitions,
        event_id int REFERENCES competitionevent, predicted_winner_id int REFERENCES swimmers,
        predicted_second_id int REFERENCES swimmers, predicted_third_id int REFERENCES swimmers,
        predicted_fourth_id int REFERENCES swimmers, UNIQUE(user_competition_id, event_id));
      CREATE TABLE results (competition_id int, event_id int, swimmer_id_1 int, result_1 int,
        swimmer_id_2 int, result_2 int, swimmer_id_3 int, result_3 int, swimmer_id_4 int, result_4 int);
      INSERT INTO competitions VALUES (1, 'Test 1', 'open', 3), (2, 'Other', 'open', 2);
      INSERT INTO swimswam_user VALUES (1001, 'existing', 'existing@example.com', false);
      INSERT INTO usercompetitions (public_user_id, comp_id, total_score, picks_status) VALUES (1001, 1, 8, 1);
      INSERT INTO competitiondays VALUES (1, 1, 1), (2, 2, 1);
      INSERT INTO competitionevent VALUES (1, 1, 1), (2, 1, 2), (3, 2, 1);
      INSERT INTO swimmers VALUES (1, 1), (2, 1), (3, 1), (4, 1), (5, 2), (6, 2), (7, 3);
      INSERT INTO results VALUES (1, 1, 2, 1, 1, 2, 3, 2, NULL, NULL);
    `);
    await client.query(readSql('tableManagment', 'addLifetimeStats.sql'));
    await client.query(readSql('tableManagment', 'addSubmittedEntries.sql'));
    await client.query("UPDATE competitions SET status = 'current' WHERE comp_id = 1");
    const fixture = readSql('templateData', 'test1Entries.sql');
    await client.query('SAVEPOINT before_fixture');
    await client.query(fixture);

    const entries = (await client.query(`
      SELECT u.username, uc.total_score, uc.picks_status, u.total_points_scored, u.competitions_entered
      FROM swimswam_user u JOIN usercompetitions uc USING (public_user_id)
      WHERE u.username LIKE 'test1_fan_%' ORDER BY u.username
    `)).rows;
    assert.equal(entries.length, 5);
    assert.ok(entries.every((entry) => entry.picks_status === 1 && Number(entry.total_points_scored) === entry.total_score && Number(entry.competitions_entered) === 1));
    assert.ok(new Set(entries.map((entry) => entry.total_score)).size > 1);
    const picks = (await client.query(`
      SELECT p.*, u.username FROM picks p
      JOIN usercompetitions uc USING (user_competition_id) JOIN swimswam_user u USING (public_user_id)
      ORDER BY u.username, p.event_id
    `)).rows;
    assert.equal(picks.length, 10);
    assert.ok(picks.every((pick) => pick.predicted_winner_id && pick.predicted_second_id &&
      (pick.event_id === 1 ? pick.predicted_third_id && !pick.predicted_fourth_id :
        !pick.predicted_third_id && !pick.predicted_fourth_id)));
    assert.equal((await client.query('SELECT submitted_entries FROM competitions WHERE comp_id = 1')).rows[0].submitted_entries, 6);
    assert.equal((await client.query("SELECT total_score FROM usercompetitions WHERE public_user_id = 1001")).rows[0].total_score, 8);

    await client.query('SAVEPOINT before_rerun');
    await assert.rejects(client.query(fixture), /fixture usernames or emails already exist/);
    await client.query('ROLLBACK TO SAVEPOINT before_rerun');
    assert.equal((await client.query('SELECT COUNT(*)::int AS count FROM usercompetitions')).rows[0].count, 6);
    const before = entries.map((entry) => entry.total_score);
    await client.query(competitionQueries.recalculateCompetitionScores, [1]);
    const after = (await client.query(`
      SELECT uc.total_score FROM usercompetitions uc JOIN swimswam_user u USING (public_user_id)
      WHERE u.username LIKE 'test1_fan_%' ORDER BY u.username
    `)).rows.map((entry) => entry.total_score);
    assert.deepEqual(after, before);

    await client.query('ROLLBACK TO SAVEPOINT before_fixture');
    await client.query("UPDATE competitions SET status = 'open', entries_counted_at = NULL, submitted_entries = 0 WHERE comp_id = 1");
    await client.query('SAVEPOINT before_open_fixture');
    await client.query(fixture);
    assert.equal((await client.query('SELECT submitted_entries FROM competitions WHERE comp_id = 1')).rows[0].submitted_entries, 0);
    await client.query("UPDATE competitions SET status = 'current' WHERE comp_id = 1");
    assert.equal((await client.query('SELECT submitted_entries FROM competitions WHERE comp_id = 1')).rows[0].submitted_entries, 6);

    await client.query('ROLLBACK TO SAVEPOINT before_open_fixture');
    await client.query('DELETE FROM swimmers WHERE event_id = 2');
    await client.query('SAVEPOINT before_missing_swimmers');
    await assert.rejects(client.query(fixture), /each with at least one swimmer/);
    await client.query('ROLLBACK TO SAVEPOINT before_missing_swimmers');
    assert.equal((await client.query('SELECT COUNT(*)::int AS count FROM usercompetitions')).rows[0].count, 1);
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});
