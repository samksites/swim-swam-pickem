const assert = require('node:assert/strict');
const test = require('node:test');
const { parseEasternDateTime, formatEasternDateTime } = require('../dist/utils/easternTime');
const db = require('../dist/services/dbService');
const { CompetitionService, CompetitionValidationError } = require('../dist/services/competition.service');
const { competitionQueries, queryCompetitionInfoUsers } = require('../dist/sql/competition.queries');

test('Eastern date and time conversion handles seasons and DST transitions', () => {
  for (const [local, instant] of [
    ['2026-11-29T14:00', '2026-11-29T19:00:00.000Z'],
    ['2026-07-29T14:00', '2026-07-29T18:00:00.000Z'],
  ]) {
    assert.equal(parseEasternDateTime(local).toISOString(), instant);
    assert.equal(formatEasternDateTime(new Date(instant)), local);
  }
  assert.throws(() => parseEasternDateTime('2026-03-08T02:30'), /does not exist/);
  assert.throws(() => parseEasternDateTime('2026-11-01T01:30'), /occurs twice/);
  assert.throws(() => parseEasternDateTime('2026-02-30T14:00'), /valid/);
  assert.throws(() => parseEasternDateTime('2026-11-29'), /valid/);
});

test('saving stores the Eastern start instant and reading restores the editor value', async () => {
  const original = { getClient: db.getClient, query: db.query };
  const calls = [];
  let releases = 0;
  const client = {
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (sql === competitionQueries.upsertCompetition) return { rows: [{ comp_id: 1 }] };
      return { rows: [{ max_id: 1 }] };
    },
    release: () => { releases += 1; },
  };
  db.getClient = async () => client;
  const service = new CompetitionService();
  const input = {
    title: 'Meet', status: 'incomplete', startDate: '2099-11-29T14:00',
    gender: 'm', type: 'lcm', picksPerEvent: 4, days: [],
  };
  try {
    await assert.rejects(service.updateCompetition(1, { ...input, startDate: '2026-03-08T02:30' }, '1'), CompetitionValidationError);
    assert.equal(releases, 0);
    assert.equal(await service.updateCompetition(1, input, '1'), 1);
    const saved = calls.find(({ sql }) => sql === competitionQueries.upsertCompetition);
    assert.equal(saved.params[4], parseEasternDateTime(input.startDate).toISOString());
    assert.equal(releases, 1);

    db.query = async (sql) => {
      assert.equal(sql, queryCompetitionInfoUsers.getCompetitionFullById);
      return { rows: [{
        comp_id: 1, title: 'Meet', status: 'incomplete',
        entries_open: new Date('2026-08-25T16:00:00Z'),
        starts_on: new Date(saved.params[4]), gender: 'M', meet_type: 'LCM', picks_per_event: 4,
        day_id: null, event_id: null, swimmer_id: null,
      }] };
    };
    const loaded = await service.getCompetitionEditorDataById('1');
    assert.equal(loaded.startDate, input.startDate);
    assert.equal(loaded.entries_open, '2026-08-25T16:00:00.000Z');
  } finally {
    db.getClient = original.getClient;
    db.query = original.query;
  }
});
